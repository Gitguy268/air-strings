// "Hand tracking: Fast". Between two answers of MediaPipe, which come late, a small network follows the hands from the
// picture of the last answer to the newest one. Trained by scripts/train-fast.py; the default, and it loads once the camera is on.
// A second one sees in that newest picture whether thumb and index finger touch. Trained by scripts/train-touch.py.
(function (root) {
  'use strict';

  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  const LONG = 640; // pixels across the grey pictures; hands are followed in one of half that size

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine() {
    const SIZE = 64; // a crop, as in scripts/train-fast.py
    const SPAN = 3.2;
    const KEEP_MS = 500; // of pictures, for answers that come late
    const OLD_MS = 450; // without a newer answer the network has nothing to hold on to
    const UNSURE = 0.35; // palms; it says itself how far off it may be
    const FINGERS = 40; // pixels to a palm in a cut of thumb and index finger, as in scripts/prepare-touch.py
    const LAGS = [60, 120]; // ms back that the touch network also sees
    const HOLD = 0.15; // the same when MediaPipe has lost the hand and nothing else tells where it is

    const dist = (p, a, b) => Math.hypot(p[a * 2] - p[b * 2], p[a * 2 + 1] - p[b * 2 + 1]);
    const palmOf = (p) => Math.max(dist(p, 0, 9), 1.2 * dist(p, 5, 17), 4);

    // The square around a hand, fingers up: its middle, and the way to its right edge. The lower edge is a quarter turn on.
    function squareOf(p) {
      let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0; i < 42; i += 2) {
        left = Math.min(left, p[i]); right = Math.max(right, p[i]);
        top = Math.min(top, p[i + 1]); bottom = Math.max(bottom, p[i + 1]);
      }
      const k = palmOf(p) * SPAN / 2 / Math.max(dist(p, 0, 9), 1e-3);
      const [upX, upY] = [(p[18] - p[0]) * k, (p[19] - p[1]) * k];
      return { x: (left + right) / 2, y: (top + bottom) / 2, rx: -upY, ry: upX, dx: -upX, dy: -upY };
    }

    function into(p, s) {
      const size = s.rx * s.rx + s.ry * s.ry;
      const out = new Float32Array(42);
      for (let i = 0; i < 42; i += 2) {
        const [x, y] = [p[i] - s.x, p[i + 1] - s.y];
        out[i] = (x * s.rx + y * s.ry) / size;
        out[i + 1] = (x * s.dx + y * s.dy) / size;
      }
      return out;
    }

    function outOf(q, s) {
      const out = new Float32Array(42);
      for (let i = 0; i < 42; i += 2) {
        out[i] = s.x + q[i] * s.rx + q[i + 1] * s.dx;
        out[i + 1] = s.y + q[i] * s.ry + q[i + 1] * s.dy;
      }
      return out;
    }

    // 64 x 64 values from 0 to 1. Outside the picture is black.
    function crop({ grey, width, height }, s) {
      const out = new Float32Array(SIZE * SIZE);
      const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : grey[y * width + x]);
      for (let j = 0, n = 0; j < SIZE; j++) {
        const v = (j + 0.5) / SIZE * 2 - 1;
        for (let i = 0; i < SIZE; i++, n++) {
          const u = (i + 0.5) / SIZE * 2 - 1;
          const x = s.x + u * s.rx + v * s.dx - 0.5;
          const y = s.y + u * s.ry + v * s.dy - 0.5;
          const [x0, y0] = [Math.floor(x), Math.floor(y)];
          const [fx, fy] = [x - x0, y - y0];
          const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
          const low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
          out[n] = (top * (1 - fy) + low * fy) / 255;
        }
      }
      return out;
    }

    // Thumb and index finger, fingers up: 64 x 64 values from 0 to 1, each the middle of four points. p in pixels of the picture.
    function cutOf({ grey, width, height }, p) {
      const out = new Float32Array(SIZE * SIZE);
      const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? 0 : grey[y * width + x]);
      const k = palmOf(p) / FINGERS / 2 / Math.max(dist(p, 0, 9), 1e-3); // half a pixel of the cut
      const [upX, upY] = [(p[18] - p[0]) * k, (p[19] - p[1]) * k];
      const [midX, midY] = [(p[8] + p[16]) / 2 - 0.5, (p[9] + p[17]) / 2 - 0.5];
      for (let j = 0; j < 2 * SIZE; j++) {
        const v = j - SIZE + 0.5;
        for (let i = 0; i < 2 * SIZE; i++) {
          const u = i - SIZE + 0.5;
          const [x, y] = [midX - upY * u - upX * v, midY + upX * u - upY * v];
          const [x0, y0] = [Math.floor(x), Math.floor(y)];
          const [fx, fy] = [x - x0, y - y0];
          const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
          const low = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
          out[(j >> 1) * SIZE + (i >> 1)] += (top * (1 - fy) + low * fy) / 1020;
        }
      }
      return out;
    }

    // feel(cuts, n) gives for n hands how likely it is that thumb and index touch, from three cuts of each. Without it no hand has `touch`.
    // run(crops, points, n) gives n times 63 numbers: 42 movements in half squares and 21 logs of the doubt in palms.
    function createFollower(run, feel = null) {
      let pictures = []; // { t, grey, width, height }, oldest first. The newest also has `fine`, the same twice as large
      let hands = []; // { side, world, shape, then, home, points, cuts, touch }: the last answer, and where the hand is now
      let base = -Infinity; // when the picture of that answer was made
      let lost = false; // MediaPipe found nothing after that

      async function step(list, picture) {
        if (!list.length) return [];
        const crops = new Float32Array(list.length * 2 * SIZE * SIZE);
        const points = new Float32Array(list.length * 84);
        const squares = list.map((hand, i) => {
          const s = squareOf(hand.points);
          crops.set(hand.then, i * 2 * SIZE * SIZE);
          crops.set(crop(picture, s), (i * 2 + 1) * SIZE * SIZE);
          points.set(hand.home, i * 84);
          points.set(hand.guess = into(hand.points, s), i * 84 + 42);
          return s;
        });
        const out = await run(crops, points, list.length);
        return list.filter((hand, i) => {
          const now = out.subarray(i * 63, i * 63 + 63);
          hand.points = outOf(hand.guess.map((v, k) => v + now[k]), squares[i]);
          const doubt = Math.exp([...now.subarray(42)].sort((a, b) => a - b)[10]);
          return doubt < (lost ? HOLD : UNSURE);
        });
      }

      async function touch() {
        const { t, fine, width } = pictures.at(-1);
        const list = hands.filter(({ cuts }) => cuts.at(-1)?.t !== t);
        if (!feel || !fine || !list.length) return;
        const all = new Float32Array(list.length * 3 * SIZE * SIZE);
        list.forEach(({ points, cuts }, i) => {
          cuts.push({ t, cut: cutOf(fine, points.map((v) => v * fine.width / width)) });
          while (t - cuts[0].t > KEEP_MS) cuts.shift();
          let last = cuts.at(-1).cut;
          all.set(last, i * 3 * SIZE * SIZE);
          LAGS.forEach((lag, k) => {
            last = cuts.findLast((c) => c.t <= t - lag && c.t > t - lag - 80)?.cut ?? last;
            all.set(last, (i * 3 + k + 1) * SIZE * SIZE);
          });
        });
        const sure = await feel(all, list.length);
        list.forEach((hand, i) => { hand.touch = sure[i]; });
      }

      // The places of the hands in the newest picture, as shares of it, or null when only MediaPipe can tell.
      const places = () => {
        const last = pictures.at(-1);
        if (!hands.length) return null;
        return {
          t: last.t,
          hands: hands.map(({ side, world, shape, touch, points }) => ({ side, world, shape, touch, points: Array.from({ length: 21 }, (_, k) => ({ x: points[k * 2] / last.width, y: points[k * 2 + 1] / last.height })) })),
        };
      };

      return {
        // A new camera picture.
        async picture(picture) {
          if (pictures.length && picture.t <= pictures.at(-1).t) return null;
          delete pictures.at(-1)?.fine;
          pictures.push(picture);
          while (picture.t - pictures[0].t > KEEP_MS) pictures.shift();
          if (picture.t - base > OLD_MS) hands = [];
          hands = await step(hands, picture);
          await touch();
          return places();
        },
        // MediaPipe's answer about the picture of time t. From there it catches up with the newest picture.
        async answer(found, t) {
          const from = pictures.findIndex((p) => p.t === t);
          if (from < 0 || t <= base) return null;
          // A swing smears a hand for a moment. While the network is sure, it holds on to it, for OLD_MS at most.
          lost = !found.length && hands.length > 0;
          if (lost) return places();
          base = t;
          const { width, height } = pictures[from];
          const before = hands.map(({ points, cuts, touch }) => ({ points, cuts, touch }));
          hands = found.map(({ points, world, side }) => {
            const p = Float32Array.from(points.flatMap(({ x, y }) => [x * width, y * height]));
            const s = squareOf(p);
            return { side, world, shape: { t, points }, points: p, then: crop(pictures[from], s), home: into(p, s), cuts: [] };
          });
          const all = hands.length;
          for (const picture of pictures.slice(from + 1)) hands = await step(hands, picture);
          // The same hand as before keeps what its fingers looked like.
          for (const hand of hands) {
            const near = ({ points: q }) => Math.hypot(q[18] - hand.points[18], q[19] - hand.points[19]);
            const same = before.sort((a, b) => near(a) - near(b))[0];
            if (same && near(same) < palmOf(hand.points)) { Object.assign(hand, { cuts: same.cuts, touch: same.touch }); before.shift(); }
          }
          await touch();
          return all ? places() : { t: pictures.at(-1).t, hands: [] };
        },
        forget() { pictures = []; hands = []; base = -Infinity; lost = false; },
      };
    }
    // A grey picture of half the size, each pixel the middle of four.
    function half({ grey, width, height }) {
      const [w, h] = [width >> 1, height >> 1];
      const out = new Uint8Array(w * h);
      for (let y = 0, n = 0; y < h; y++) for (let x = 0; x < w; x++, n++) { const i = 2 * (y * width + x); out[n] = (grey[i] + grey[i + 1] + grey[i + width] + grey[i + width + 1] + 2) >> 2; }
      return { grey: out, width: w, height: h };
    }

    return { createFollower, squareOf, into, outOf, crop, cutOf, half };
  }

  // Resolves to { picture(ImageBitmap, t), answer(hands, t), forget(), close() }. `onHands({ t, hands, ms })` gets the hands in
  // the picture of time t; `hands` is null when only MediaPipe can tell. After `onFail(error)` it is of no use any more.
  function createFast(model, touch, { onHands, onFail }) {
    const code = `const { createFollower, half } = (${engine})();
      let follower, pen, last = Promise.resolve();
      async function load() {
        const ort = await import(${JSON.stringify(`${ORT}ort.wasm.bundle.min.mjs`)});
        Object.assign(ort.env.wasm, { wasmPaths: ${JSON.stringify(ORT)}, numThreads: 1 });
        const open = async (file) => {
          const got = await fetch(file);
          if (!got.ok) throw new Error('The model for fast tracking did not load: ' + got.status);
          return ort.InferenceSession.create(new Uint8Array(await got.arrayBuffer()), { executionProviders: ['wasm'] });
        };
        const [net, eye] = await Promise.all([open(${JSON.stringify(model)}), open(${JSON.stringify(touch)})]);
        const run = async (crops, points, n) => (await net.run({ crops: new ort.Tensor('float32', crops, [n, 2, 64, 64]), points: new ort.Tensor('float32', points, [n, 84]) })).moves.data;
        await run(new Float32Array(2 * 64 * 64), new Float32Array(84), 1);
        const feel = async (cuts, n) => (await eye.run({ cuts: new ort.Tensor('float32', cuts, [n, 3, 64, 64]) })).touch.data;
        await feel(new Float32Array(3 * 64 * 64), 1);
        follower = createFollower(run, feel);
        pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      }
      function grey(picture, t) {
        const { width, height } = picture;
        if (pen.canvas.width !== width || pen.canvas.height !== height) Object.assign(pen.canvas, { width, height });
        pen.drawImage(picture, 0, 0);
        picture.close();
        const { data } = pen.getImageData(0, 0, width, height);
        const out = new Uint8Array(width * height);
        for (let i = 0, k = 0; i < out.length; i++, k += 4) out[i] = (data[k] * 77 + data[k + 1] * 150 + data[k + 2] * 29) >> 8;
        const fine = { grey: out, width, height };
        return { t, ...half(fine), fine };
      }
      async function work({ picture, found, t }) {
        if (!picture && !found) return follower.forget();
        const began = performance.now();
        const places = await (picture ? follower.picture(grey(picture, t)) : follower.answer(found, t));
        postMessage({ t: places?.t ?? t, hands: places?.hands ?? null, answered: !picture, ms: performance.now() - began });
      }
      load().then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e) }));
      // In turn: an answer and a picture may not change the hands at the same time.
      onmessage = ({ data }) => { last = last.then(() => work(data)).catch((e) => postMessage({ failed: String(e) })); };`;
    // From a Blob, because browsers refuse worker files when index.html is opened by double-click.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    let busy = 0;
    return new Promise((resolve, reject) => {
      let ready = false;
      const fail = (message) => { worker.terminate(); URL.revokeObjectURL(url); (ready ? onFail : reject)(new Error(message)); };
      worker.onerror = (e) => fail(e.message);
      worker.onmessage = ({ data }) => {
        if (data.failed) return fail(data.failed);
        if (!data.ready) { if (!data.answered) busy--; return onHands(data); }
        ready = true;
        return resolve({
          // A slow device skips pictures, so that it does not fall further and further behind.
          get free() { return busy < 2; },
          picture(picture, t) { busy++; worker.postMessage({ picture, t }, [picture]); },
          answer(found, t) { worker.postMessage({ found, t }); },
          forget() { worker.postMessage({}); },
          close() { worker.terminate(); URL.revokeObjectURL(url); },
        });
      };
    });
  }

  const api = { LONG, engine, createFast };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirFast = api;
})(globalThis);
