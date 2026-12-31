// Finds hands in camera pictures. Runs in a worker, so drawing never waits for it.
(function (root) {
  'use strict';

  const TASKS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
  const MODELS = 'https://storage.googleapis.com/mediapipe-models';
  const HANDS = `${MODELS}/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task`;
  const PERSON = `${MODELS}/image_segmenter/selfie_segmenter/float16/latest/selfie_segmenter.tflite`;

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine(TASKS, HANDS, PERSON, only) {
    const SLOW_MS = 40;
    const AGAIN_MS = 330; // how often to look for a second hand while there is one
    const SAME = 1; // two answers whose points are this close, in palms, are one hand; two real hands are 4 palms apart, or 2 when they touch
    const BOTH_MS = 700; // after two hands were seen, a blurred one gets this long to come back
    const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
    let make = null;
    let makeOne = null;
    let makeSegmenter = null;
    let segmenter = null; // null, 'loading' or the segmenter; only made when a mode asks for the person
    let small = null;
    let used = null; // { delegate, wide, one, times }: `wide` finds two hands, `one` a single hand
    let rival = null;
    let tried = false;
    let frames = 0;
    let seen = false;
    let clock = 0;
    let alone = false; // the last picture had one hand
    let wideAt = -Infinity;
    let bothAt = -Infinity;

    // MediaPipe reads the name of the browser to see if it can draw in a worker, and gets that wrong for Firefox on an iPhone.
    // With a canvas of our own it does not look.
    const canvas = () => (typeof document === 'undefined' ? { canvas: new OffscreenCanvas(1, 1) } : {});

    async function load() {
      const { FilesetResolver, HandLandmarker, ImageSegmenter } = await import(`${TASKS}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${TASKS}/wasm`);
      const landmarker = (delegate, numHands) => HandLandmarker.createFromOptions(files, {
        ...canvas(),
        baseOptions: { modelAssetPath: HANDS, delegate },
        runningMode: 'VIDEO',
        numHands,
        // Low: a blurred hand in a fast flick is still the hand of the frame before.
        minHandPresenceConfidence: 0.3,
        minTrackingConfidence: 0.3,
      });
      make = async (delegate) => ({ delegate, times: [], found: 0, wide: await landmarker(delegate, 2), one: null });
      // As long as MediaPipe has fewer hands than it may find, it searches the whole picture every time. With one hand in view
      // that takes more than twice as long as following it, so then a second landmarker does the work.
      makeOne = (with_) => landmarker(with_.delegate, 1).then((made) => { if (with_ === used) with_.one = made; else made.close(); }, (e) => console.warn('No tracker for one hand:', e));
      makeSegmenter = (delegate) => ImageSegmenter.createFromOptions(files, {
        ...canvas(),
        baseOptions: { modelAssetPath: PERSON, delegate },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      if (only) tried = true;
      used = only ? await make(only) : await make('GPU').catch(() => { tried = true; return make('CPU'); });
      makeOne(used);
    }

    // MediaPipe sometimes gives the same hand twice. The larger one stays: the other is mostly squeezed into a part of the hand.
    function once(hands, ratio) {
      if (hands.length < 2) return hands;
      const far = (a, b) => Math.hypot((a.x - b.x) * ratio, a.y - b.y);
      const [a, b] = hands.map((h) => h.points);
      const apart = a.reduce((sum, p, i) => sum + far(p, b[i]), 0) / a.length;
      const [palmA, palmB] = [a, b].map((h) => Math.max(far(h[0], h[9]), 1.2 * far(h[5], h[17])));
      return apart < SAME * Math.max(palmA, palmB) ? [palmA >= palmB ? hands[0] : hands[1]] : hands;
    }

    function look(with_, picture, which = 'wide') {
      const began = performance.now();
      const result = with_[which].detectForVideo(picture, clock);
      with_.times.push(performance.now() - began);
      if (with_.times.length > 30) with_.times.shift();
      if (result.landmarks.length) with_.found++;
      return result;
    }

    // Some phones run the GPU version slowly, or without an error and without ever finding a hand.
    // Then both versions get the same pictures and the better one stays.
    function compare(picture) {
      if (!tried && ((frames > 25 && median(used.times) > SLOW_MS) || (frames > 150 && !seen))) {
        tried = true;
        make('CPU').then((made) => { Object.assign(used, { found: 0, times: [] }); rival = made; }, () => {});
      }
      if (!rival) return;
      look(rival, picture);
      if (rival.times.length < 15) return;
      const better = rival.found > used.found + 5 || (rival.found >= used.found - 2 && median(rival.times) < median(used.times));
      const loser = better ? used : rival;
      if (better) used = rival;
      rival = null;
      loser.wide.close();
      loser.one?.close();
      if (better) makeOne(used);
    }

    // Where the person is: 256 x 256 values from 0 to 255 over the whole picture, or null while loading.
    function findPerson(picture) {
      if (!segmenter) {
        segmenter = 'loading';
        makeSegmenter('GPU').catch(() => makeSegmenter('CPU')).then((made) => { segmenter = made; }, (e) => { segmenter = 'failed'; console.error(e); });
      }
      if (segmenter === 'failed') throw new Error('The person model did not load');
      if (segmenter === 'loading') return null;
      small ??= new OffscreenCanvas(256, 256).getContext('2d', { willReadFrequently: false });
      small.drawImage(picture, 0, 0, 256, 256);
      let mask = null;
      segmenter.segmentForVideo(small.canvas, clock, (result) => {
        const found = result.confidenceMasks[0];
        mask = { width: found.width, height: found.height, data: Uint8Array.from(found.getAsFloat32Array(), (v) => v * 255) };
      });
      return mask;
    }

    function detect(picture, wantPerson) {
      clock = Math.max(clock + 1, performance.now());
      const began = performance.now();
      // While two versions compete, both get the same work.
      const single = alone && used.one && !rival && began - wideAt < AGAIN_MS && began - bothAt > BOTH_MS;
      let result = look(used, picture, single ? 'one' : 'wide');
      const wide = !single || !result.landmarks.length;
      if (single && wide) result = look(used, picture); // lost: search the same picture, so that no picture is without a hand
      const hands = once(result.landmarks.map((points, i) => ({
        points: points.map(({ x, y }) => ({ x, y })),
        world: result.worldLandmarks[i].map(({ x, y, z }) => ({ x, y, z })),
        side: result.handedness[i][0].categoryName,
      })), picture.width / picture.height);
      if (wide) wideAt = began;
      if (hands.length > 1) bothAt = began;
      alone = hands.length === 1;
      frames++;
      seen ||= hands.length > 0;
      const ms = performance.now() - began;
      compare(picture);
      return {
        hands,
        wide,
        person: wantPerson ? findPerson(picture) : null,
        ms,
        delegate: used.delegate,
      };
    }

    return { load, detect };
  }

  function inWorker(only = '') {
    const code = `const { load, detect } = (${engine})(${[TASKS, HANDS, PERSON, only].map((s) => JSON.stringify(s))});
      load().then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e) }));
      onmessage = ({ data }) => {
        try { postMessage(detect(data.picture, data.person)); } catch (e) { postMessage({ failed: String(e) }); }
        data.picture.close();
      };`;
    // From a Blob, because browsers refuse worker files when index.html is opened by double-click.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const answer = () => new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => (data.failed ? reject(new Error(data.failed)) : resolve(data));
      worker.onerror = (e) => reject(new Error(e.message));
    });
    let last = answer();
    return last.then(() => ({
      place: 'worker',
      // In turn, so that a camera switched off and on again cannot mix up the answers.
      detect(picture, person) {
        last = last.catch(() => {}).then(() => {
          const result = answer();
          worker.postMessage({ picture, person }, [picture]);
          return result;
        });
        return last;
      },
      close() { worker.terminate(); URL.revokeObjectURL(url); },
    }), (error) => { worker.terminate(); throw error; });
  }

  async function onPage(only, why) {
    const { load, detect } = engine(TASKS, HANDS, PERSON, only);
    await load();
    return {
      place: `page: ${why}`,
      async detect(picture, person) {
        try { return detect(picture, person); } finally { picture.close(); }
      },
    };
  }

  // Some graphics chips never answer and give no error either. If the first answer does not come, `spare()` takes over.
  function orElse(first, spare, patience = 10000) {
    let using = first;
    let sure = false;
    let change = null;
    return {
      get place() { return using.place; },
      async detect(picture, person) {
        if (sure) return using.detect(picture, person);
        let timer;
        const late = new Promise((done) => { timer = setTimeout(done, patience); });
        const result = await Promise.race([using.detect(picture, person), late]).finally(() => clearTimeout(timer));
        if (!result) {
          console.warn('No answer from the graphics chip, so hand tracking runs on the processor.');
          await (change ??= (first.close(), spare().then((made) => { using = made; })));
        }
        sure = true;
        return result ?? { hands: [], wide: true, person: null, ms: patience, delegate: 'CPU' };
      },
    };
  }

  // Resolves to { place, detect(ImageBitmap, wantPerson) }. One picture at a time. `only`, 'GPU' or 'CPU', is for speed.html.
  async function createTracker(only) {
    try {
      const tracker = await inWorker(only);
      return only ? tracker : orElse(tracker, () => inWorker('CPU'));
    } catch (error) {
      console.warn('Hand tracking runs on the page, not in a worker:', error.message);
      return onPage(only, error.message);
    }
  }

  if (typeof module !== 'undefined') module.exports = { engine, orElse };
  else root.AirTracker = { createTracker, TASKS, MODELS };
})(globalThis);
