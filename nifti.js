// Opens MRI scans in the NIfTI format, in a worker. A scan comes out upright (x to the person's right, y to the front, z up),
// at most `long` points along each side and with values from 0 to 255.
(function (root) {
  'use strict';

  const BRAIN = 'https://cdn.jsdelivr.net/npm/@brainchop/core@1.2.3/dist/mindmap-fast.js';

  // Copied into the worker as text, so it can use nothing from outside itself.
  function engine() {
    const TYPES = { 2: Uint8Array, 4: Int16Array, 8: Int32Array, 16: Float32Array, 64: Float64Array, 256: Int8Array, 512: Uint16Array, 768: Uint32Array };

    function header(bytes) {
      const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
      const little = view.getInt32(0, true) === 348;
      if (!little && view.getInt32(0) !== 348) throw new Error('This is not a NIfTI-1 scan');
      const short = (at) => view.getInt16(at, little);
      const real = (at) => view.getFloat32(at, little);
      const size = [42, 44, 46].map((at) => Math.max(1, short(at)));
      const Type = TYPES[short(70)];
      if (!Type) throw new Error(`This scan has numbers of a kind that the page cannot read (${short(70)})`);
      const step = [80, 84, 88].map((at) => Math.abs(real(at)) || 1);
      // Three columns: which way in the person every axis of the file goes.
      let axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
      if (short(254) > 0) axes = [0, 1, 2].map((c) => [280, 296, 312].map((row) => real(row + 4 * c) / step[c]));
      else if (short(252) > 0) {
        const [b, c, d] = [256, 260, 264].map(real);
        const a = Math.sqrt(Math.max(0, 1 - b * b - c * c - d * d));
        const z = real(76) < 0 ? -1 : 1;
        axes = [
          [a * a + b * b - c * c - d * d, 2 * (b * c + a * d), 2 * (b * d - a * c)],
          [2 * (b * c - a * d), a * a + c * c - b * b - d * d, 2 * (c * d + a * b)],
          [2 * (b * d + a * c) * z, 2 * (c * d - a * b) * z, (a * a + d * d - b * b - c * c) * z],
        ];
      }
      return { little, size, step, axes, Type, start: Math.max(348, Math.round(real(108))), upsideDown: real(112) < 0 };
    }

    // For every axis of the file the axis of the person that it follows most, and whether it runs backwards.
    // shortcut: a scan made at an angle stays at that angle; turn the values themselves if that ever looks wrong.
    function upright(axes) {
      const all = axes.flatMap((column, from) => column.map((v, to) => ({ from, to, v }))).sort((a, b) => Math.abs(b.v) - Math.abs(a.v));
      const found = [];
      for (const one of all) if (!found.some((f) => f.from === one.from || f.to === one.to)) found.push(one);
      return found.sort((a, b) => a.from - b.from).map(({ to, v }) => ({ to, back: v < 0 }));
    }

    // Reads the first picture of a scan from a stream of unpacked bytes and shrinks it while it comes in, so that a large scan
    // is never in memory as a whole. With `exact` the values stay as they are, for the names of parts.
    async function read(stream, { long = 256, exact = false } = {}) {
      const reader = stream.getReader();
      let head = new Uint8Array(0);
      let rest = null;
      while (!rest) {
        const { value, done } = await reader.read();
        if (done) throw new Error('This scan is incomplete');
        const joined = new Uint8Array(head.length + value.length);
        joined.set(head);
        joined.set(value, head.length);
        head = joined;
        if (head.length >= 352 && head.length >= header(head).start) rest = head.subarray(header(head).start);
      }
      const { little, size, step, axes, Type, upsideDown } = header(head);
      const way = upright(axes);
      // A long, thin scan such as a spine gets more points along its length, in the same memory.
      let most = Math.round(long * 1.6);
      while (most > long && size.reduce((all, n) => all * Math.min(n, most), 1) > long ** 3) most -= 4;
      const out = { size: [0, 0, 0], step: [0, 0, 0] };
      way.forEach(({ to }, from) => {
        out.size[to] = Math.min(Math.max(most, long), size[from]);
        out.step[to] = step[from] * size[from] / out.size[to];
      });
      const [w, h, d] = out.size;
      const strides = [1, w, w * h];
      const counts = [];
      // Where every row, column and layer of the file lands.
      const place = way.map(({ to, back }, from) => {
        const n = out.size[to];
        const count = new Float32Array(n);
        const at = Int32Array.from({ length: size[from] }, (_, i) => {
          const bin = Math.floor((back ? size[from] - 1 - i : i) * n / size[from]);
          count[bin]++;
          return bin * strides[to];
        });
        counts[to] = count;
        return at;
      });
      const sums = new Float32Array(w * h * d);
      const row = new Uint8Array(size[0] * Type.BYTES_PER_ELEMENT);
      const values = new Type(row.buffer);
      const wide = Type.BYTES_PER_ELEMENT;
      const native = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;
      let [have, j, k] = [0, 0, 0];
      for (let piece = rest; k < size[2];) {
        for (let at = 0; at < piece.length && k < size[2];) {
          const take = Math.min(row.length - have, piece.length - at);
          row.set(piece.subarray(at, at + take), have);
          have += take;
          at += take;
          if (have < row.length) break;
          have = 0;
          if (little !== native && wide > 1) for (let i = 0; i < row.length; i += wide) row.subarray(i, i + wide).reverse();
          const base = place[1][j] + place[2][k];
          const along = place[0];
          if (exact) for (let i = 0; i < values.length; i++) sums[base + along[i]] = values[i];
          else for (let i = 0; i < values.length; i++) { const v = values[i]; if (v - v === 0) sums[base + along[i]] += v; } // not NaN or infinite
          if (++j === size[1]) { j = 0; k++; }
        }
        if (k === size[2]) break;
        const { value, done } = await reader.read();
        if (done) throw new Error('This scan is incomplete');
        piece = value;
      }
      reader.cancel().catch(() => {});
      if (exact) return { ...out, data: Uint8Array.from(sums) };
      for (let z = 0, i = 0; z < d; z++) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++, i++) sums[i] /= counts[0][x] * counts[1][y] * counts[2][z];
      // One very bright point must not make the rest dark.
      const every = Math.max(1, Math.floor(sums.length / 60000)) | 1;
      const some = Float32Array.from({ length: Math.ceil(sums.length / every) }, (_, i) => sums[i * every]).sort();
      let [low, high] = [some[Math.floor(some.length * 0.01)], some[Math.floor(some.length * 0.998)]];
      if (!(high > low)) [low, high] = [some[0], some.at(-1)];
      if (!(high > low)) throw new Error('This scan is empty');
      const data = new Uint8Array(sums.length);
      const scale = 255 / (high - low);
      for (let i = 0; i < data.length; i++) data[i] = Math.max(0, Math.min(255, (upsideDown ? high - sums[i] : sums[i] - low) * scale + 0.5));
      return { ...out, data };
    }

    // The value between air and the scan: the split that keeps both sides most alike (Otsu, 1979), and then lower,
    // because it falls between dark and bright tissue otherwise.
    function levelOf(data) {
      const bars = new Float64Array(256);
      for (let i = 0; i < data.length; i += 7) bars[data[i]]++;
      let [all, sum] = [0, 0];
      bars.forEach((n, v) => { all += n; sum += n * v; });
      let [best, level, below, part] = [-1, 0, 0, 0];
      bars.forEach((n, v) => {
        below += n;
        part += n * v;
        if (!below || below === all) return;
        const between = below * (all - below) * (part / below - (sum - part) / (all - below)) ** 2;
        if (between > best) [best, level] = [between, v];
      });
      return Math.max(12, level * 0.55);
    }

    // Two bytes per point: the value, and where the scan is solid. Dark bone and fluid inside a head are solid too, so a cut has no
    // holes. 255 is solid; from 127 down it is the distance to something solid, 2 per two points, so that a ray can jump over air.
    function solid({ data, size: [w, h, d] }, level) {
      const half = [w, h, d].map((n) => Math.ceil(n / 2));
      const [hw, hh, hd] = half;
      const full = new Uint8Array(hw * hh * hd);
      for (let z = 0; z < d; z++) for (let y = 0; y < h; y++) {
        const to = (z >> 1) * hw * hh + (y >> 1) * hw;
        for (let x = 0, i = (z * h + y) * w; x < w; x++, i++) if (data[i] > level) full[to + (x >> 1)]++;
      }
      // Air is what you can reach from the edge of the picture.
      const far = new Uint8Array(full.length).fill(255);
      const queue = new Int32Array(full.length);
      let [first, last] = [0, 0];
      const spread = (enter) => {
        while (first < last) {
          const i = queue[first++];
          const [x, y, z] = [i % hw, Math.floor(i / hw) % hh, Math.floor(i / hw / hh)];
          if (x) enter(i - 1);
          if (x < hw - 1) enter(i + 1);
          if (y) enter(i - hw);
          if (y < hh - 1) enter(i + hw);
          if (z) enter(i - hw * hh);
          if (z < hd - 1) enter(i + hw * hh);
        }
      };
      const air = (i) => { if (far[i] === 255 && full[i] < 2) { far[i] = 0; queue[last++] = i; } };
      for (let z = 0; z < hd; z++) for (let y = 0; y < hh; y++) for (let x = 0; x < hw; x++) if (!x || !y || !z || x === hw - 1 || y === hh - 1 || z === hd - 1) air((z * hh + y) * hw + x);
      spread(air);
      // Crumbs that hang loose around it are noise. Every piece gets counted, and small ones turn into air.
      const least = (far.length - last) * 0.004;
      const piece = (i) => { if (far[i] === 255) { far[i] = 254; queue[last++] = i; } };
      for (let i = 0; i < far.length; i++) {
        if (far[i] !== 255) continue;
        first = last = 0;
        piece(i);
        spread(piece);
        if (last < least) for (let k = 0; k < last; k++) far[queue[k]] = 0;
      }
      // `far` is 0 for air. Now the steps from air to the nearest solid point, counted along the axes and never too many.
      const steps = new Uint8Array(far.length);
      for (let i = 0; i < far.length; i++) steps[i] = far[i] ? 0 : 60;
      for (const back of [false, true]) {
        for (let n = 0; n < steps.length; n++) {
          const i = back ? steps.length - 1 - n : n;
          if (!steps[i]) continue;
          const [x, y, z] = [i % hw, Math.floor(i / hw) % hh, Math.floor(i / hw / hh)];
          const s = back ? 1 : -1;
          if (back ? x < hw - 1 : x) steps[i] = Math.min(steps[i], steps[i + s] + 1);
          if (back ? y < hh - 1 : y) steps[i] = Math.min(steps[i], steps[i + s * hw] + 1);
          if (back ? z < hd - 1 : z) steps[i] = Math.min(steps[i], steps[i + s * hw * hh] + 1);
        }
      }
      const pairs = new Uint8Array(data.length * 2);
      for (let z = 0, i = 0; z < d; z++) for (let y = 0; y < h; y++) {
        const from = (z >> 1) * hw * hh + (y >> 1) * hw;
        for (let x = 0; x < w; x++, i++) {
          const n = steps[from + (x >> 1)];
          pairs[i * 2] = data[i];
          pairs[i * 2 + 1] = n ? 127 - 2 * n : 255;
        }
      }
      return pairs;
    }

    async function unpack(response) {
      if (!response.ok) throw new Error(`The scan did not load (${response.status})`);
      const [one, two] = response.body.tee();
      const reader = one.getReader();
      const { value } = await reader.read();
      reader.cancel().catch(() => {});
      const packed = value?.[0] === 0x1f && value[1] === 0x8b; // some servers unpack it on the way
      return packed ? two.pipeThrough(new DecompressionStream('gzip')) : two;
    }

    return { header, upright, read, levelOf, solid, unpack };
  }

  // Resolves to { size, step, level, data } with two bytes per point, see `solid`. `parts()` finds the parts of a brain and
  // resolves to { labels, names, colours }; `bare(yes)` resolves to data without what is no brain. close() stops everything.
  function open(url, { long, onProgress = () => {} }) {
    const code = `const { read, levelOf, solid, unpack } = (${engine})();
      let scan, level, labels;
      const jobs = {
        async open({ url, long }) {
          const response = await fetch(url);
          const total = Number(response.headers.get('content-length'));
          let got = 0, told = 0;
          const counted = response.ok && response.body ? new Response(response.body.pipeThrough(new TransformStream({ transform(piece, out) {
            got += piece.length;
            if (total && got - told > total / 50) { told = got; postMessage({ progress: Math.min(1, got / total) }); }
            out.enqueue(piece);
          } }))) : response;
          scan = await read(await unpack(counted), { long });
          level = levelOf(scan.data);
          return { size: scan.size, step: scan.step, level, data: solid(scan, level) };
        },
        async parts({ url, long }) {
          const { segment, MODELS } = await import(${JSON.stringify(BRAIN)});
          const file = await (await fetch(url, { cache: 'force-cache' })).arrayBuffer();
          const { image } = await segment(file, { model: 'mindmap-fast', worker: false, onProgress: ({ progress }) => postMessage({ progress }) });
          labels = (await read(await unpack(new Response(image)), { long, exact: true })).data;
          if (labels.length !== scan.data.length) throw new Error('The parts do not fit the scan');
          const { R, G, B, labels: names } = MODELS['mindmap-fast'].colormap;
          return { labels: labels.slice(), names: Array.from(names), colours: Array.from(R, (r, i) => [r, G[i], B[i]]) };
        },
        bare({ yes }) {
          return solid(yes ? { ...scan, data: scan.data.map((v, i) => (labels[i] ? Math.max(v, level + 1) : 0)) } : scan, level);
        },
      };
      onmessage = async ({ data }) => {
        try { postMessage({ done: await jobs[data.job](data) }); } catch (e) { postMessage({ failed: String(e?.message ?? e) }); }
      };`;
    const file = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
    const worker = new Worker(file);
    const ask = (job, more) => new Promise((resolve, reject) => {
      worker.onmessage = ({ data }) => {
        if ('progress' in data) onProgress(data.progress);
        else if ('failed' in data) reject(new Error(data.failed)); else resolve(data.done);
      };
      worker.onerror = (e) => reject(new Error(e.message));
      worker.postMessage({ job, ...more });
    });
    return {
      ready: ask('open', { url, long }),
      parts: () => ask('parts', { url, long }),
      bare: (yes) => ask('bare', { yes }),
      close() { worker.terminate(); URL.revokeObjectURL(file); },
    };
  }

  if (typeof module !== 'undefined') module.exports = { engine };
  else root.AirScan = { open };
})(globalThis);
