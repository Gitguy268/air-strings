// How near everything in the camera picture is, from Depth Anything V2 Small on the graphics chip. Loads only for Rain.
(function (root) {
  'use strict';

  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';
  const MODEL = 'https://huggingface.co/onnx-community/depth-anything-v2-small/resolve/4472b7362082ad9968fee890ca0f1e5aca36b93d/onnx/model_q4f16.onnx';
  const LONG = 392; // points across; the network looks at pieces of 14

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine() {
    // The network says what is nearer than what, in numbers without a unit. This makes 0 far and 255 near, steady over time.
    function createLevels() {
      let [low, high] = [null, null];
      let last = null;
      return (depth) => {
        const some = Float32Array.from({ length: 1024 }, (_, i) => depth[Math.floor(i * depth.length / 1024)]).sort();
        const [a, b] = [some[20], some[1003]];
        const k = low === null || last?.length !== depth.length ? 1 : 0.1;
        low = k === 1 ? a : low + (a - low) * k;
        high = k === 1 ? b : high + (b - high) * k;
        const span = Math.max(high - low, 1e-3);
        const out = new Uint8Array(depth.length);
        for (let i = 0; i < out.length; i++) {
          // The root pulls far things apart, or one wall close by would press the rest of the room flat.
          const now = Math.sqrt(Math.min(1, Math.max(0, (depth[i] - low) / span))) * 255;
          // Small changes are flicker and get smoothed; a large one is something that moved.
          const by = k === 1 ? now : now - last[i];
          out[i] = k === 1 ? now : last[i] + by * Math.min(1, 0.3 + Math.abs(by) / 40);
        }
        return (last = out);
      };
    }
    return { createLevels };
  }

  // Resolves to { free, picture(ImageBitmap), close() }. The picture has the size from sizeOf(). `onDepth({ width, height, data, ms })`
  // gets one byte for every point. After `onFail(error)` it is of no use any more.
  function createDepth({ onDepth, onFail, onProgress }) {
    const code = `const { createLevels } = (${engine})();
      let ort, net, pen, levels = createLevels();
      async function load() {
        const adapter = await navigator.gpu?.requestAdapter();
        if (!adapter?.features.has('shader-f16')) throw new Error('No WebGPU with small numbers here');
        const got = await fetch(${JSON.stringify(MODEL)});
        if (!got.ok) throw new Error('The depth model did not load: ' + got.status);
        const all = Number(got.headers.get('content-length')) || 19126267;
        const parts = [];
        let have = 0;
        const reader = got.body.getReader();
        for (let told = 0; ;) {
          const { done, value } = await reader.read();
          if (done) break;
          parts.push(value);
          have += value.length;
          if (have - told > all / 50) { told = have; postMessage({ progress: Math.min(1, have / all) }); }
        }
        ort = await import(${JSON.stringify(`${ORT}ort.webgpu.bundle.min.mjs`)});
        Object.assign(ort.env.wasm, { wasmPaths: ${JSON.stringify(ORT)}, numThreads: 1 });
        ort.env.logLevel = 'error';
        net = await ort.InferenceSession.create(new Uint8Array(await new Blob(parts).arrayBuffer()), { executionProviders: ['webgpu'] });
        pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      }
      async function work({ picture }) {
        const began = performance.now();
        const { width, height } = picture;
        if (pen.canvas.width !== width || pen.canvas.height !== height) Object.assign(pen.canvas, { width, height });
        pen.drawImage(picture, 0, 0);
        picture.close();
        const { data } = pen.getImageData(0, 0, width, height);
        const n = width * height;
        const input = new Float32Array(n * 3);
        for (let i = 0; i < n; i++) {
          input[i] = (data[i * 4] / 255 - .485) / .229;
          input[i + n] = (data[i * 4 + 1] / 255 - .456) / .224;
          input[i + n * 2] = (data[i * 4 + 2] / 255 - .406) / .225;
        }
        const out = (await net.run({ [net.inputNames[0]]: new ort.Tensor('float32', input, [1, 3, height, width]) }))[net.outputNames[0]];
        const [h, w] = out.dims.slice(-2);
        postMessage({ width: w, height: h, data: levels(await out.getData()), ms: performance.now() - began });
        out.dispose();
      }
      load().then(() => postMessage({ ready: true }), (e) => postMessage({ failed: String(e) }));
      onmessage = ({ data }) => work(data).catch((e) => postMessage({ failed: String(e) }));`;
    // From a Blob, because browsers refuse worker files when index.html is opened by double-click.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    let free = true;
    const close = () => { worker.terminate(); URL.revokeObjectURL(url); };
    return new Promise((resolve, reject) => {
      let ready = false;
      const fail = (message) => { close(); (ready ? onFail : reject)(new Error(message)); };
      worker.onerror = (e) => fail(e.message);
      worker.onmessage = ({ data }) => {
        if (data.failed) return fail(data.failed);
        if (data.progress) return onProgress(data.progress);
        if (!data.ready) { free = true; return onDepth(data); }
        ready = true;
        return resolve({
          get free() { return free; },
          picture(picture) { free = false; worker.postMessage({ picture }, [picture]); },
          close,
        });
      };
    });
  }

  // The size of the picture that the network wants, close to the shape of the camera picture.
  function sizeOf(width, height) {
    const k = LONG / Math.max(width, height);
    return { width: Math.round(width * k / 14) * 14, height: Math.round(height * k / 14) * 14 };
  }

  const api = { engine, createDepth, sizeOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirDepth = api;
})(globalThis);
