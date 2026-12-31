// Grills: titanium over your teeth when you show them. MediaPipe finds the face in a worker. It knows lips but no teeth, so a
// shader finds those in the live picture: between the lips, much less red than them and not dark.
(function (root) {
  'use strict';

  const LIPS = [78, 191, 80, 81, 82, 13, 312, 311, 310, 415, 308, 324, 318, 402, 317, 14, 87, 178, 88, 95]; // the inner edge, all round
  const [EYE_A, EYE_B, FOREHEAD, PHILTRUM, CHIN, CHEEK_A, CHEEK_B] = [33, 263, 10, 164, 152, 50, 280];
  const USED = [...LIPS, EYE_A, EYE_B, FOREHEAD, PHILTRUM, CHIN, CHEEK_A, CHEEK_B];
  // An average mouth in mm. Where one tooth ends and the next begins, from the middle: how far aside and how far back.
  const EYES = 90; // from one outer corner to the other
  const UPPER = [[0, 0], [8.5, 1], [14.8, 3.5], [21, 9], [25.5, 16], [28.5, 23]];
  const LOWER = [[0, 0], [5.3, 0.6], [11.2, 2.4], [18, 7.5], [23.5, 14.5], [27, 21.5]];
  const EDGE = 16; // from the groove under the nose to the edge of the upper teeth
  const JAW = 40; // from the bottom of the chin to the edge of the lower teeth
  const GONE_MS = 250; // a face that is lost stays this long
  const SHARP = 384; // pixels: with 720 the points lie less than a pixel elsewhere, and it takes longer

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine(TASKS, FACE, USED, CHEEKS) {
    let face = null;
    let clock = 0;
    const small = new OffscreenCanvas(8, 8).getContext('2d', { willReadFrequently: true });

    async function load() {
      const { FilesetResolver, FaceLandmarker } = await import(`${TASKS}/vision_bundle.mjs`);
      // On the processor: 3 to 10 ms on a Mac, and the graphics chip stays free for the hands.
      face = await FaceLandmarker.createFromOptions(await FilesetResolver.forVisionTasks(`${TASKS}/wasm`), {
        canvas: new OffscreenCanvas(1, 1), baseOptions: { modelAssetPath: FACE, delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 1,
      });
    }

    function look(picture) {
      clock = Math.max(clock + 1, performance.now());
      const began = performance.now();
      const all = face.detectForVideo(picture, clock).faceLandmarks[0];
      if (!all) return { points: null, ms: performance.now() - began };
      // The colour of your cheeks says what light you are in.
      const wide = Math.abs(all[CHEEKS[0]].x - all[CHEEKS[1]].x) * picture.width / 5;
      CHEEKS.forEach((i, k) => small.drawImage(picture, all[i].x * picture.width - wide / 2, all[i].y * picture.height - wide / 2, wide, wide, k * 4, 0, 4, 8));
      const { data } = small.getImageData(0, 0, 8, 8);
      const skin = [0, 0, 0];
      data.forEach((v, i) => { if (i % 4 < 3) skin[i % 4] += v / 255 / 64; });
      return { points: Object.fromEntries(USED.map((i) => [i, { x: all[i].x, y: all[i].y, z: all[i].z }])), skin, ms: performance.now() - began };
    }
    return { load, look };
  }

  // The part of the picture to look at. In a whole wide picture MediaPipe misses a face at two metres, in a square it does not.
  // `face` is { x, y } in the picture or null, `misses` counts the pictures without a face.
  function square(w, h, before, face, misses) {
    const size = Math.min(w, h);
    const at = (x, y) => ({ x: Math.round(Math.max(0, Math.min(w - size, x))), y: Math.round(Math.max(0, Math.min(h - size, y))), size });
    if (face) {
      const off = Math.max(Math.abs(face.x - before.x - size / 2), Math.abs(face.y - before.y - size / 2));
      // It stays where it is while it can: MediaPipe follows a face from its place in the last square.
      return off < size * 0.3 ? before : at(face.x - size / 2, face.y - size / 2);
    }
    if (before && misses % 4) return before;
    const share = [0.5, 0, 1][Math.floor(misses / 4) % 3];
    return at((w - size) * share, (h - size) * (w > h ? share : [0.35, 0, 1][Math.floor(misses / 4) % 3]));
  }

  // Where the teeth are, from points in the frame with z in the same unit. Upper teeth hang on the skull and lower ones on the
  // jaw, so neither moves with the lips. Gives a middle, a direction, and per row how far along and across every seam lies.
  function seams(p) {
    const minus = (a, b) => [a.x - b.x, a.y - b.y, a.z - b.z];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
    let aside = minus(p[EYE_B], p[EYE_A]);
    const mm = Math.hypot(...aside) / EYES;
    aside = unit(aside);
    if (aside[0] < 0) aside = aside.map((v) => -v); // the picture is a mirror
    let down = minus(p[PHILTRUM], p[FOREHEAD]);
    const slant = dot(down, aside);
    down = unit(down.map((v, i) => v - slant * aside[i]));
    const back = [aside[1] * down[2] - aside[2] * down[1], aside[2] * down[0] - aside[0] * down[2], aside[0] * down[1] - aside[1] * down[0]];
    const flat = Math.hypot(aside[0], aside[1]) || 1;
    const along = [aside[0] / flat, aside[1] / flat];
    const middle = { x: p[PHILTRUM].x + down[0] * EDGE * mm, y: p[PHILTRUM].y + down[1] * EDGE * mm };
    const row = (teeth, from) => {
      const list = [...teeth.slice(1).reverse().map(([x, z]) => [-x, z]), ...teeth].map(([x, z]) => {
        const dx = from.x + (aside[0] * x + back[0] * z) * mm - middle.x;
        const dy = from.y + (aside[1] * x + back[1] * z) * mm - middle.y;
        return [dx * along[0] + dy * along[1], dy * along[0] - dx * along[1]];
      });
      // On the far side of a turned head teeth hide behind each other.
      for (let i = 6; i < 11; i++) list[i][0] = Math.max(list[i][0], list[i - 1][0] + 0.01 * mm);
      for (let i = 4; i >= 0; i--) list[i][0] = Math.min(list[i][0], list[i + 1][0] - 0.01 * mm);
      return list;
    };
    const jaw = { x: p[CHIN].x - down[0] * JAW * mm, y: p[CHIN].y - down[1] * JAW * mm };
    return { middle, along, mm, upper: row(UPPER, middle), lower: row(LOWER, jaw) };
  }

  // Your head moves on while MediaPipe thinks. `last` and `now` are { t, points }; gives how far every point is at time `t`.
  // One shift for all, because the mean of many points does not tremble. That halves how far the metal is off.
  function ahead(last, now, t) {
    const gap = last ? now.t - last.t : 0;
    if (gap <= 0 || gap > 200) return { x: 0, y: 0 };
    const keys = Object.keys(now.points);
    const k = Math.max(0, Math.min(120, t - now.t)) / gap / keys.length;
    const far = (c) => keys.reduce((sum, i) => sum + now.points[i][c] - last.points[i][c], 0) * k;
    return { x: far('x'), y: far('y') };
  }

  const SHADER = `
    uniform sampler2D room;
    uniform vec2 lips[20], upper[11], lower[11], middle, along;
    uniform vec3 skin;
    uniform float mm, show;
    // How far inside the lips, in frame units; negative is outside.
    float inside(vec2 p) {
      float d = 1e9, s = -1.;
      for (int i = 0, j = 19; i < 20; j = i++) {
        vec2 e = lips[j] - lips[i], w = p - lips[i];
        d = min(d, length(w - e * clamp(dot(w, e) / max(dot(e, e), 1e-6), 0., 1.)));
        bvec3 c = bvec3(p.y >= lips[i].y, p.y < lips[j].y, e.x * w.y > e.y * w.x);
        if (all(c) || all(not(c))) s = -s;
      }
      return s * d;
    }
    float pale(vec3 c) { return log((skin.r + .02) / (skin.g + .02)) - log((c.r + .02) / (c.g + .02)); }
    // Whether lips or the dark of your mouth lie this way. Skin next to your mouth has the colour of teeth, but not this, on both sides.
    float bounded(vec2 p, vec2 way) {
      float most = 0.;
      for (float i = 1.; i < 6.; i++) {
        vec3 c = texture(camera, inPicture(p + way * i * 2.4 * mm)).rgb;
        most = max(most, max(smoothstep(-.09, -.17, pale(c)), smoothstep(.45, .3, light(c) / max(light(skin), .05))));
      }
      return most;
    }
    void main() {
      vec2 p = here();
      float deep = inside(p);
      if (deep < -2.5 * mm) discard;
      // A mean of five, because the colours of a camera are blocky.
      vec2 e = vec2(.6 * mm, 0);
      vec3 seen = (texture(camera, inPicture(p)).rgb * 2. + texture(camera, inPicture(p + e.xy)).rgb + texture(camera, inPicture(p - e.xy)).rgb
        + texture(camera, inPicture(p + e.yx)).rgb + texture(camera, inPicture(p - e.yx)).rgb) / 6.;
      // Red against green, compared with your cheeks: the colour of the lamp falls away. Teeth come out at -.1 to .1 and lips
      // at -.15 to -.3.
      float lit = light(seen) / max(light(skin), .05);
      float tooth = smoothstep(-.17, -.07, pale(seen)) * smoothstep(.4, .56, lit) * smoothstep(-2.5 * mm, -.5 * mm, deep) * show;
      if (tooth < .01) discard;
      vec2 across = vec2(-along.y, along.x);
      tooth *= bounded(p, across) * bounded(p, -across);
      if (tooth < .01) discard;

      vec2 q = p - middle;
      q = vec2(dot(q, along), q.y * along.x - q.x * along.y);
      float split = max(upper[5].y, (upper[5].y + lower[5].y) / 2.);
      bool top = q.y < split;
      vec2 from = top ? upper[0] : lower[0], to = from;
      for (int i = 1; i < 11; i++) {
        to = top ? upper[i] : lower[i];
        if (q.x < to.x || i == 10) break;
        from = to;
      }
      float wide = max(to.x - from.x, .01);
      float u = clamp((q.x - from.x) / wide * 2. - 1., -1., 1.);
      float edge = mix(from.y, to.y, u * .5 + .5);
      float v = clamp((top ? edge - q.y : q.y - edge) / (9. * mm), 0., 1.); // 0 at the edge, 1 at the gum
      float turn = clamp(q.x / (26. * mm), -1., 1.); // the row bends away from you

      vec3 n = normalize(vec3(u * u * u * .55 + turn * .6, (top ? 1. : -1.) * (.35 - v * .8), .9));
      // What the metal mirrors: the room, as your camera sees it, with a bright band as from a window.
      vec3 r = reflect(vec3(0, 0, -1), n);
      float around = light(texture(room, clamp(.5 + r.xy * vec2(.42, .42), 0., 1.)).rgb) / max(light(skin), .05);
      float metal = .5 + .34 * smoothstep(.1, 1.6, around) + .22 * smoothstep(-.25, .75, -r.y);
      metal += .6 * exp(-pow((n.y - .12 - n.x * .1) / .09, 2.)) * (1. - .5 * abs(turn));
      metal += .3 * exp(-pow((u + .3 + turn * .5) / .28, 2.)) * smoothstep(0., .25, v); // the shine down each tooth
      metal *= mix(1., clamp(lit / .8, .35, 1.25), .75); // the shadow of your lips stays
      float line = (1. - abs(u)) * wide / 2.; // from the nearest seam
      metal *= mix(.5, 1., smoothstep(0., .9 * mm, line));
      metal *= mix(.55, 1., smoothstep(0., .7 * mm, abs(q.y - split)));
      // Titanium is a grey that is a little warm, in the light of your room.
      vec3 lamp = mix(vec3(1), skin / max(light(skin), .05) / vec3(1.28, .92, .74), .5);
      vec3 colour = clamp(metal * vec3(.98, .97, .96) * lamp * light(skin) * 1.25, 0., 1.);
      result = vec4(likePage(colour) * tooth, tooth);
    }`;

  async function createWorker() {
    const { TASKS, MODELS } = root.AirTracker;
    const args = [TASKS, `${MODELS}/face_landmarker/face_landmarker/float16/1/face_landmarker.task`, USED, [CHEEK_A, CHEEK_B]];
    const code = `const { load, look } = (${engine})(${args.map((a) => JSON.stringify(a))});
      load().then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e) }));
      onmessage = ({ data }) => {
        try { postMessage(look(data)); } catch (e) { postMessage({ failed: String(e) }); }
        data.close();
      };`;
    // From a Blob, because browsers refuse worker files when index.html is opened by double-click.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const answer = () => new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.failed ? reject(new Error(data.failed)) : resolve(data));
      worker.onerror = (e) => reject(new Error(e.message));
    });
    const close = () => { worker.terminate(); URL.revokeObjectURL(url); };
    await answer().catch((e) => { close(); throw e; });
    return { look(picture) { const result = answer(); worker.postMessage(picture, [picture]); return result; }, close };
  }

  // Resolves to { draw(g, picture, now, t), showing, close() }. `kit` is the one that the modes get.
  async function createGrills(kit, onFail) {
    const gpu = root.AirGL.createGL();
    const paint = gpu.program(SHADER);
    const camera = gpu.texture();
    const room = gpu.texture();
    const tiny = Object.assign(document.createElement('canvas'), { width: 32, height: 18 }).getContext('2d');
    const worker = await createWorker();
    let busy = false;
    let closed = false;
    let nextAt = 0;
    let part = null;
    let misses = 0;
    let face = null; // { t, points } in the whole picture from 0 to 1, z in widths of it
    let last = null; // the one before it
    let skin = null;
    let show = 0;
    let drawnAt = 0;
    let ms = 0;
    let film = { time: -1, at: 0 }; // when the video last showed a new picture
    let looked = 0;

    async function look(picture, at) {
      busy = true;
      looked = at;
      try {
        const [w, h] = [kit.video.videoWidth, kit.video.videoHeight];
        const nose = face?.points[PHILTRUM];
        part = square(w, h, part, nose && { x: nose.x * w, y: nose.y * h }, misses);
        const { x, y, size } = part;
        const sharp = Math.min(size, SHARP);
        const found = await worker.look(await createImageBitmap(picture, x, y, size, size, { resizeWidth: sharp, resizeHeight: sharp }));
        if (closed) return;
        ms += (found.ms - ms) * 0.1;
        nextAt = performance.now() + Math.max(0, found.ms - 20); // a slow phone keeps some of its time for the hands
        if (!found.points) {
          misses++;
          if (at - (face?.t ?? 0) > GONE_MS) face = last = null;
          return;
        }
        misses = 0;
        const points = Object.fromEntries(Object.entries(found.points).map(([i, p]) => [i, { x: (x + p.x * size) / w, y: (y + p.y * size) / h, z: p.z * size / w }]));
        if (face && at - face.t < GONE_MS) {
          // Points tremble a little when you hold still, and seams would too.
          const wide = Math.abs(points[EYE_A].x - points[EYE_B].x) || 1;
          const by = ahead(last, face, at);
          for (const [i, p] of Object.entries(points)) {
            const old = { x: face.points[i].x + by.x, y: face.points[i].y + by.y, z: face.points[i].z };
            const k = Math.min(1, 0.3 + Math.hypot(p.x - old.x, p.y - old.y) / wide / 0.04);
            for (const c of ['x', 'y', 'z']) p[c] = old[c] + (p[c] - old[c]) * k;
          }
          last = face;
          skin = skin.map((v, i) => v + (found.skin[i] - v) * 0.1);
        } else {
          last = null;
          skin = found.skin;
        }
        face = { t: at, points };
      } catch (error) {
        if (!closed) { close(); onFail(error); }
      } finally {
        busy = false;
      }
    }

    // `t` is when the picture was made, if it is not the live one.
    function draw(g, picture, now, t) {
      const { videoWidth: w, currentTime: time } = kit.video;
      if (closed || !w) return;
      if (time !== film.time) film = { time, at: now };
      const at = t ?? film.at;
      if (!busy && at !== looked && now >= nextAt) look(picture, at);
      const dt = Math.min(100, now - drawnAt);
      drawnAt = now;
      if (!face) { show = 0; return; }
      const box = kit.cover();
      const by = ahead(last, face, at);
      const p = Object.fromEntries(Object.entries(face.points).map(([i, q]) => [i, { x: box.x + (1 - q.x - by.x) * box.w, y: box.y + (q.y + by.y) * box.h, z: q.z * box.w }]));
      const { middle, along, mm, upper, lower } = seams(p);
      const open = Math.hypot(p[13].x - p[14].x, p[13].y - p[14].y);
      const want = at - face.t < GONE_MS && open > (show > 0 ? 1 : 1.8) * mm ? 1 : 0;
      show = Math.max(0, Math.min(1, show + (want ? dt : -dt) / 90));
      if (!show) return;

      const xs = LIPS.map((i) => p[i].x);
      const ys = LIPS.map((i) => p[i].y);
      const x = Math.max(0, Math.min(...xs) - 3 * mm);
      const y = Math.max(0, Math.min(...ys) - 3 * mm);
      const limit = { x, y, w: Math.min(kit.width, Math.max(...xs) + 3 * mm) - x, h: Math.min(kit.height, Math.max(...ys) + 3 * mm) - y };
      if (limit.w <= 0 || limit.h <= 0) return;
      const { width, height } = kit.stage;
      gpu.wipe(width, height);
      gpu.fill(camera, picture);
      tiny.drawImage(picture, 0, 0, 32, 18);
      gpu.fill(room, tiny.canvas);
      gpu.run(paint, {
        ...root.AirGL.frameOf(kit), camera, room, lips: LIPS.flatMap((i) => [p[i].x, p[i].y]), upper: upper.flat(), lower: lower.flat(),
        middle: [middle.x, middle.y], along, skin, mm, show,
      }, { limit });
      const k = width / kit.width;
      const cut = [limit.x * k, limit.y * k, Math.min(limit.w * k, width - limit.x * k), Math.min(limit.h * k, height - limit.y * k)];
      g.drawImage(gpu.canvas, ...cut, ...cut.map((v) => v / k));
    }

    function close() {
      closed = true;
      worker.close();
      gpu.gl.getExtension('WEBGL_lose_context')?.loseContext();
    }
    return { draw, close, get showing() { return show > 0; }, get state() { return { face, show, ms, misses }; } };
  }

  if (typeof module !== 'undefined') module.exports = { square, seams, ahead, USED };
  else root.AirGrills = { createGrills };
})(globalThis);
