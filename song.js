// Your own song on the strings: finds the beats and says which piece of the song a flick plays. Loads when you pick a song.
(function (root) {
  'use strict';
  const RATE = 22050; // samples a second that the beats are found in
  const ORT = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

  // Copied into a worker as text, so it can use nothing from outside itself.
  function engine(RATE) {
    const SIZE = 1024;
    const HOP = 441; // 50 moments a second
    const MELS = 128;

    // --- What the song looks like: how loud each of 128 pitches is, 50 times a second. The same picture that Beat This! uses.

    function fft(re, im) {
      const n = re.length;
      for (let i = 1, j = 0; i < n; i++) {
        let bit = n >> 1;
        for (; j & bit; bit >>= 1) j ^= bit;
        j ^= bit;
        if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
      }
      for (let len = 2; len <= n; len *= 2) {
        const step = -2 * Math.PI / len;
        for (let k = 0; k < len / 2; k++) {
          const [c, s] = [Math.cos(step * k), Math.sin(step * k)];
          for (let i = k; i < n; i += len) {
            const j = i + len / 2;
            const [x, y] = [re[j] * c - im[j] * s, re[j] * s + im[j] * c];
            re[j] = re[i] - x; im[j] = im[i] - y;
            re[i] += x; im[i] += y;
          }
        }
      }
    }

    // Slaney's scale: even steps up to 1000 Hz, equal ratios above.
    const toMel = (hz) => (hz < 1000 ? hz * 3 / 200 : 15 + Math.log(hz / 1000) * 27 / Math.log(6.4));
    const toHz = (mel) => (mel < 15 ? mel * 200 / 3 : 1000 * Math.exp((mel - 15) * Math.log(6.4) / 27));

    function picture(samples) {
      const [lo, hi] = [toMel(30), toMel(11000)];
      const edges = Array.from({ length: MELS + 2 }, (_, i) => toHz(lo + (hi - lo) * i / (MELS + 1)));
      const bands = Array.from({ length: MELS }, (_, m) => {
        const [a, b, c] = edges.slice(m, m + 3);
        const band = [];
        for (let k = 0; k <= SIZE / 2; k++) {
          const hz = k * RATE / SIZE;
          const w = Math.max(0, Math.min((hz - a) / (b - a), (c - hz) / (c - b)));
          if (w > 0) band.push([k, w]);
        }
        return band;
      });
      const hann = Float64Array.from({ length: SIZE }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / SIZE));
      const frames = 1 + Math.floor(samples.length / HOP);
      const out = new Float32Array(frames * MELS);
      const [re, im] = [new Float64Array(SIZE), new Float64Array(SIZE)];
      const at = (i) => samples[i < 0 ? -i : i >= samples.length ? Math.max(0, 2 * samples.length - 2 - i) : i] ?? 0;
      for (let f = 0; f < frames; f++) {
        const from = f * HOP - SIZE / 2;
        for (let i = 0; i < SIZE; i++) { re[i] = at(from + i) * hann[i]; im[i] = 0; }
        fft(re, im);
        for (let m = 0; m < MELS; m++) {
          let sum = 0;
          for (const [k, w] of bands[m]) sum += w * Math.hypot(re[k], im[k]);
          out[f * MELS + m] = Math.log1p(1000 * sum / Math.sqrt(SIZE));
        }
      }
      return { data: out, frames };
    }

    // --- Beats without a network, after Ellis, "Beat tracking by dynamic programming" (2007)

    function plainBeats({ data, frames }) {
      const flux = new Float64Array(frames);
      for (let f = 1; f < frames; f++) for (let m = 0; m < MELS; m++) flux[f] += Math.max(0, data[f * MELS + m] - data[(f - 1) * MELS + m]);
      // What stands out from its surroundings, half a second each way.
      const rise = flux.map((v, f) => {
        let [sum, n] = [0, 0];
        for (let i = Math.max(0, f - 25); i <= Math.min(frames - 1, f + 25); i++) { sum += flux[i]; n++; }
        return Math.max(0, v - sum / n);
      });
      const size = Math.sqrt(rise.reduce((s, v) => s + v * v, 0) / frames) || 1;
      for (let f = 0; f < frames; f++) rise[f] /= size;
      // The distance between beats: where the song looks most like itself a little later, around 120 a minute if in doubt.
      let best = [-Infinity, 25];
      for (let lag = 15; lag <= 60; lag += 0.25) {
        let sum = 0;
        for (const times of [1, 2, 4]) {
          const d = lag * times;
          const [i, k] = [Math.floor(d), d % 1];
          let s = 0;
          for (let f = 0; f + i + 1 < frames; f++) s += rise[f] * (rise[f + i] * (1 - k) + rise[f + i + 1] * k);
          sum += s / frames / times;
        }
        sum *= Math.exp(-0.5 * (Math.log2(lag / 25) / 0.7) ** 2);
        if (sum > best[0]) best = [sum, lag];
      }
      const gap = best[1];
      const score = new Float64Array(frames);
      const from = new Int32Array(frames).fill(-1);
      for (let f = 0; f < frames; f++) {
        let top = 0;
        for (let b = Math.max(0, Math.round(f - 2 * gap)); b <= f - gap / 2; b++) {
          const s = score[b] - 100 * Math.log((f - b) / gap) ** 2;
          if (s > top) { top = s; from[f] = b; }
        }
        score[f] = rise[f] + top;
      }
      let f = frames - 1;
      for (let i = Math.max(0, Math.round(frames - 1 - gap)); i < frames; i++) if (score[i] > score[f]) f = i;
      const beats = [];
      for (; f >= 0; f = from[f]) beats.unshift(f / 50);
      return beats;
    }

    // --- Beats with Beat This! (Foscarin, Schlüter and Widmer, 2024), the small network of 8 MB

    const LONG = 1500; // moments it sees at a time
    const EDGE = 6; // the first and last of them it is bad at
    // run(1500 x 128 numbers) gives 1500 x 2: how sure it is of a beat, and of the first beat of a bar.
    async function netBeats({ data, frames }, run) {
      const sure = [new Float32Array(frames).fill(-1000), new Float32Array(frames).fill(-1000)];
      for (let from = -EDGE; from < frames - EDGE; from += LONG - 2 * EDGE) {
        const start = Math.max(-EDGE, Math.min(from, frames + EDGE - LONG));
        const part = new Float32Array(LONG * MELS);
        const [a, b] = [Math.max(0, start), Math.min(frames, start + LONG)];
        part.set(data.subarray(a * MELS, b * MELS), (a - start) * MELS);
        const out = await run(part);
        for (let i = EDGE; i < LONG - EDGE && start + i < frames; i++) if (start + i >= 0) for (const k of [0, 1]) sure[k][start + i] = out[i * 2 + k];
      }
      const [beats, bars] = sure.map((v) => {
        const peaks = [];
        for (let f = 0; f < frames; f++) {
          if (v[f] <= 0 || v.subarray(Math.max(0, f - 3), f + 4).some((o) => o > v[f])) continue;
          if (peaks.length && f - peaks.at(-1) < 4) continue;
          peaks.push(f);
        }
        return peaks.map((f) => f / 50);
      });
      return { beats, bars: bars.map((t) => beats.reduce((best, b) => (Math.abs(b - t) < Math.abs(best - t) ? b : best), t)) };
    }

    return { picture, plainBeats, netBeats };
  }

  // Beats all through the song: also in the intro, the end and quiet parts, where none were found.
  function fill(beats, seconds) {
    const gaps = beats.slice(1).map((t, i) => t - beats[i]).sort((a, b) => a - b);
    const usual = gaps[gaps.length >> 1] ?? 0.5;
    const all = beats.length ? [...beats] : [0];
    while (all[0] - usual > -0.02) all.unshift(Math.max(0, all[0] - usual));
    while (all.at(-1) + usual < seconds) all.push(all.at(-1) + usual);
    return all.flatMap((t, i) => {
      const long = (all[i + 1] ?? t) - t;
      const n = long > 1.7 * usual ? Math.round(long / usual) : 1;
      return Array.from({ length: n }, (_, k) => t + long * k / n);
    });
  }

  // Finds the beats of a song, away from the page. `onBeats(beats, bars)` is called twice: soon with a first guess, and
  // again when the network has heard the song. If the network does not load, the first guess stays.
  function findBeats(samples, model, { onBeats, onFail }) {
    const code = `const { picture, plainBeats, netBeats } = (${engine})(${RATE});
      onmessage = async ({ data }) => {
        try {
          const look = picture(data);
          postMessage({ beats: plainBeats(look), bars: [] });
          const ort = await import(${JSON.stringify(`${ORT}ort.wasm.bundle.min.mjs`)});
          Object.assign(ort.env.wasm, { wasmPaths: ${JSON.stringify(ORT)}, numThreads: 1 });
          const got = await fetch(${JSON.stringify(model)});
          if (!got.ok) throw new Error('The model for beats did not load: ' + got.status);
          const net = await ort.InferenceSession.create(new Uint8Array(await got.arrayBuffer()), { executionProviders: ['wasm'] });
          const found = await netBeats(look, async (part) => (await net.run({ picture: new ort.Tensor('float32', part, [1, 1500, 128]) })).beats.data);
          postMessage({ ...found, done: true });
        } catch (e) { postMessage({ failed: String(e) }); }
      };`;
    // From a Blob, because browsers refuse worker files when index.html is opened by double-click.
    const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(url);
    const close = () => { worker.terminate(); URL.revokeObjectURL(url); };
    const fail = (message) => { close(); onFail(new Error(message)); };
    worker.onerror = (e) => fail(e.message);
    worker.onmessage = ({ data }) => {
      if (data.failed) return fail(data.failed);
      if (data.done) close();
      // A song without a clear beat: what the first guess made of it is steadier.
      if (!data.done || data.beats.length > 8) onBeats(data.beats, data.bars, Boolean(data.done));
    };
    worker.postMessage(samples, [samples.buffer]);
    return { close };
  }

  // Which piece of the song a flick plays. All times in seconds; `now` is the clock of the sound.
  function createSong(seconds) {
    const TOGETHER = 0.12; // strings touched this close to each other are one strum, so one beat
    const LEAD = 0.015; // start this much before the beat, or its first sharp moment is lost
    let beats = fill([], seconds);
    let bars = [];
    let next = 0; // the beat that the next flick plays
    let on = null; // the piece that sounds: { index, from, at, end }: from this second of the song, heard at this moment, until then
    let touched = -Infinity;
    let inTime = false;
    let part = 0;

    const lengthOf = (i) => (beats[i + 1] ?? seconds) - beats[i];
    const near = (list, t) => list.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(list[best] - t) ? i : best), 0);
    // How far from the beat a flick may be and still be in time.
    const slack = (i) => Math.min(0.15, 0.3 * lengthOf(i));
    // Someone who plays in time and is a little late should not hear a hole, so the song runs on a moment.
    const until = (i, at) => at + lengthOf(i) + (inTime ? slack(i) : 0);

    return {
      setBeats(found, firsts) {
        const time = beats[next];
        const place = beats[part];
        beats = fill(found, seconds);
        bars = firsts;
        next = next && near(beats, time);
        part = part && near(beats, place);
        on = null;
      },
      get beats() { return beats; },
      get share() { return beats[next] / seconds; },
      restart() { next = 0; on = null; inTime = false; touched = -Infinity; },
      // The pitch was bent, so the song is no longer where the clock says.
      lose() { on = null; },
      // Every flick plays the next beat. Returns null when it belongs to the strum before it, else { from, end, goOn }: play the
      // song from this second on until the moment `end`. With `goOn` it already sounds, and only has to go on until then.
      flick(now) {
        if (now - touched < TOGETHER) return null;
        touched = now;
        const index = next;
        next = (next + 1) % beats.length;
        const early = on && on.index + 1 === index ? on.at + lengthOf(on.index) - now : Infinity;
        const goOn = Math.abs(early) < slack(on?.index ?? 0) && now < on.end;
        inTime = Math.abs(early) < slack(on?.index ?? 0);
        const lead = Math.min(LEAD, beats[index]);
        const at = goOn ? on.at + lengthOf(on.index) : now + lead;
        on = { index, at, end: until(index, at) };
        return { from: beats[index] - lead, end: on.end, goOn };
      },
      // Every string has its own beat: the first string the first beat of this part of the song.
      own(place) {
        const i = (part + place) % beats.length;
        const lead = Math.min(LEAD, beats[i]);
        return { from: beats[i] - lead, length: lengthOf(i) + lead };
      },
      // The part starts on the first beat of a bar.
      movePart(by) {
        const want = by < 0 ? 0 : (part + by) % beats.length;
        part = bars.length && want ? near(beats, bars[near(bars, beats[want])]) : want;
        return part;
      },
    };
  }

  const api = { RATE, engine, fill, findBeats, createSong };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirSong = api;
})(globalThis);
