// Finds hands in camera pictures. Runs in a worker, so drawing never waits for it.
(function (root) {
  'use strict';

  const TASKS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine(TASKS, MODEL) {
    const SLOW_MS = 40;
    const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
    let make = null;
    let used = null; // { delegate, landmarker, times }
    let rival = null;
    let tried = false;
    let frames = 0;
    let seen = false;
    let clock = 0;

    async function load() {
      const { FilesetResolver, HandLandmarker } = await import(`${TASKS}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${TASKS}/wasm`);
      make = async (delegate) => ({
        delegate,
        times: [],
        found: 0,
        landmarker: await HandLandmarker.createFromOptions(files, {
          baseOptions: { modelAssetPath: MODEL, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          // Low: a blurred hand in a fast flick is still the hand of the frame before.
          minHandPresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
        }),
      });
      used = await make('GPU').catch(() => { tried = true; return make('CPU'); });
    }

    function look(with_, picture) {
      const began = performance.now();
      const result = with_.landmarker.detectForVideo(picture, clock);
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
        used.found = 0;
        make('CPU').then((made) => { rival = made; }, () => {});
      }
      if (!rival) return;
      look(rival, picture);
      if (rival.times.length < 15) return;
      const better = rival.found > used.found + 5 || (rival.found >= used.found - 2 && median(rival.times) < median(used.times));
      const loser = better ? used : rival;
      if (better) used = rival;
      rival = null;
      loser.landmarker.close();
    }

    function detect(picture) {
      clock = Math.max(clock + 1, performance.now());
      const { landmarks, handedness } = look(used, picture);
      frames++;
      seen ||= landmarks.length > 0;
      const ms = used.times.at(-1);
      compare(picture);
      return {
        hands: landmarks.map((points, i) => ({ points: points.map(({ x, y }) => ({ x, y })), side: handedness[i][0].categoryName })),
        ms,
        delegate: used.delegate,
      };
    }

    return { load, detect };
  }

  function inWorker() {
    const code = `const { load, detect } = (${engine})(${JSON.stringify(TASKS)}, ${JSON.stringify(MODEL)});
      load().then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e) }));
      onmessage = ({ data }) => {
        try { postMessage(detect(data)); } catch (e) { postMessage({ failed: String(e) }); }
        data.close();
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
      detect(picture) {
        last = last.catch(() => {}).then(() => {
          const result = answer();
          worker.postMessage(picture, [picture]);
          return result;
        });
        return last;
      },
    }), (error) => { worker.terminate(); throw error; });
  }

  async function onPage() {
    const { load, detect } = engine(TASKS, MODEL);
    await load();
    return {
      place: 'page',
      async detect(picture) {
        try { return detect(picture); } finally { picture.close(); }
      },
    };
  }

  // Resolves to { place, detect(ImageBitmap) }. One picture at a time.
  async function createTracker() {
    try {
      return await inWorker();
    } catch (error) {
      console.warn('Hand tracking runs on the page, not in a worker:', error.message);
      return onPage();
    }
  }

  root.AirTracker = { createTracker };
})(globalThis);
