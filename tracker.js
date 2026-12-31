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
    const median = (list) => [...list].sort((a, b) => a - b)[list.length >> 1];
    let make = null;
    let makeSegmenter = null;
    let segmenter = null; // null, 'loading' or the segmenter; only made when a mode asks for the person
    let small = null;
    let used = null; // { delegate, landmarker, times }
    let rival = null;
    let tried = false;
    let frames = 0;
    let seen = false;
    let clock = 0;

    // MediaPipe reads the name of the browser to see if it can draw in a worker, and gets that wrong for Firefox on an iPhone.
    // With a canvas of our own it does not look.
    const canvas = () => (typeof document === 'undefined' ? { canvas: new OffscreenCanvas(1, 1) } : {});

    async function load() {
      const { FilesetResolver, HandLandmarker, ImageSegmenter } = await import(`${TASKS}/vision_bundle.mjs`);
      const files = await FilesetResolver.forVisionTasks(`${TASKS}/wasm`);
      make = async (delegate) => ({
        delegate,
        times: [],
        found: 0,
        landmarker: await HandLandmarker.createFromOptions(files, {
          ...canvas(),
          baseOptions: { modelAssetPath: HANDS, delegate },
          runningMode: 'VIDEO',
          numHands: 2,
          // Low: a blurred hand in a fast flick is still the hand of the frame before.
          minHandPresenceConfidence: 0.3,
          minTrackingConfidence: 0.3,
        }),
      });
      makeSegmenter = (delegate) => ImageSegmenter.createFromOptions(files, {
        ...canvas(),
        baseOptions: { modelAssetPath: PERSON, delegate },
        runningMode: 'VIDEO',
        outputConfidenceMasks: true,
        outputCategoryMask: false,
      });
      if (only) tried = true;
      used = only ? await make(only) : await make('GPU').catch(() => { tried = true; return make('CPU'); });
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
      const { landmarks, worldLandmarks, handedness } = look(used, picture);
      frames++;
      seen ||= landmarks.length > 0;
      const ms = used.times.at(-1);
      compare(picture);
      return {
        hands: landmarks.map((points, i) => ({
          points: points.map(({ x, y }) => ({ x, y })),
          world: worldLandmarks[i].map(({ x, y, z }) => ({ x, y, z })),
          side: handedness[i][0].categoryName,
        })),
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

  // Resolves to { place, detect(ImageBitmap, wantPerson) }. One picture at a time. `only`, 'GPU' or 'CPU', is for speed.html.
  async function createTracker(only) {
    try {
      return await inWorker(only);
    } catch (error) {
      console.warn('Hand tracking runs on the page, not in a worker:', error.message);
      return onPage(only, error.message);
    }
  }

  root.AirTracker = { createTracker };
})(globalThis);
