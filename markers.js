// Reads the two small printed markers of the paper racket, also when a swing blurs them. No page needed.
//
// The strip, its sizes and the idea of comparing grey patterns come from https://github.com/AliAgabalayev/3d-pong
// (tracking/, MIT License, Copyright (c) 2026 Ali Agabalazade, see NOTICE). Finding sharp squares is done by js-aruco2.
(function (root) {
  'use strict';

  // The first four markers of the 4x4 dictionary: 0 and 1 side by side on one face, 2 and 3 on the other.
  const CODES = [[181, 50], [15, 154], [51, 45], [153, 70]];
  const HALF = 19; // mm, half a marker
  const APART = 30; // mm, from the middle of the strip to the middle of a marker
  const KEEP_MS = 220; // how long a lost marker is looked for near its last place
  const SOFT = 0.76; // how alike the grey pattern has to be, and how much more than any other marker
  const MARGIN = 0.1;
  const GRID = 12; // sample points across a marker

  const bits = CODES.map((bytes) => bytes.map((b) => b.toString(2).padStart(8, '0')).join(''));
  // Black or white at a place in the marker, u and v from 0 to 1. The outer sixth is the black border.
  const inkAt = (id, u, v) => {
    const [x, y] = [Math.floor(u * 6) - 1, Math.floor(v * 6) - 1];
    if (u < 0 || v < 0 || u > 1 || v > 1) return 1;
    return x < 0 || y < 0 || x > 3 || y > 3 ? 0 : Number(bits[id][y * 4 + x]);
  };

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const middle = (c) => ({ x: (c[0].x + c[1].x + c[2].x + c[3].x) / 4, y: (c[0].y + c[1].y + c[2].y + c[3].y) / 4 });

  function solve(rows) { // Gauss, rows of [coefficients…, value]
    const n = rows.length;
    for (let i = 0; i < n; i++) {
      let best = i;
      for (let k = i + 1; k < n; k++) if (Math.abs(rows[k][i]) > Math.abs(rows[best][i])) best = k;
      [rows[i], rows[best]] = [rows[best], rows[i]];
      if (Math.abs(rows[i][i]) < 1e-12) return null;
      for (let k = 0; k < n; k++) {
        if (k === i) continue;
        const f = rows[k][i] / rows[i][i];
        for (let j = i; j <= n; j++) rows[k][j] -= f * rows[i][j];
      }
    }
    return rows.map((r, i) => r[n] / r[i]);
  }

  // The perspective that takes flat points to picture points, by least squares.
  function perspective(from, to) {
    const sum = Array.from({ length: 8 }, () => new Array(9).fill(0));
    from.forEach((p, i) => {
      const { x, y } = to[i];
      for (const [row, value] of [[[p.x, p.y, 1, 0, 0, 0, -p.x * x, -p.y * x], x], [[0, 0, 0, p.x, p.y, 1, -p.x * y, -p.y * y], y]]) {
        for (let a = 0; a < 8; a++) { for (let b = 0; b < 8; b++) sum[a][b] += row[a] * row[b]; sum[a][8] += row[a] * value; }
      }
    });
    const h = solve(sum);
    return h && [...h, 1];
  }
  const through = (h, x, y) => { const w = h[6] * x + h[7] * y + h[8]; return { x: (h[0] * x + h[1] * y + h[2]) / w, y: (h[3] * x + h[4] * y + h[5]) / w }; };
  const UNIT = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

  // `AR` is js-aruco2.
  function createReader(AR) {
    AR.DICTIONARIES.RACKET = { nBits: 16, tau: 3, codeList: CODES };
    const detector = new AR.Detector({ dictionaryName: 'RACKET', maxHammingDistance: 2 });
    let last = new Map(); // id → { corners, vx, vy, t }

    const grey = (image, x, y) => {
      const [i, j] = [Math.floor(x), Math.floor(y)];
      if (i < 0 || j < 0 || i >= image.width - 1 || j >= image.height - 1) return -1;
      const [fx, fy, k] = [x - i, y - j, j * image.width + i];
      const d = image.data;
      return (d[k] * (1 - fx) + d[k + 1] * fx) * (1 - fy) + (d[k + image.width] * (1 - fx) + d[k + image.width + 1] * fx) * fy;
    };

    // The pattern of marker `id`, smeared by (sx, sy) marker sizes: what a moving marker leaves in the picture.
    const patterns = new Map();
    function pattern(id, sx, sy, n) {
      const [x, y] = [Math.round(sx * 20), Math.round(sy * 20)];
      const key = `${id} ${x} ${y} ${n}`;
      if (patterns.has(key)) return patterns.get(key);
      if (patterns.size > 4000) patterns.clear();
      const made = new Float32Array(n * n);
      for (let j = 0; j < n; j++) {
        for (let i = 0; i < n; i++) {
          for (let k = -3; k <= 3; k++) made[j * n + i] += inkAt(id, (i + 0.5) / n + x / 20 * k / 6, (j + 0.5) / n + y / 20 * k / 6);
        }
      }
      const mean = made.reduce((m, v) => m + v, 0) / made.length;
      const size = Math.hypot(...made.map((v) => v - mean)) || 1;
      made.forEach((v, i) => { made[i] = (v - mean) / size; });
      patterns.set(key, made);
      return made;
    }

    // How much a place in the picture looks like such a pattern, from -1 to 1.
    const seen = new Float32Array(GRID * GRID);
    function sample(image, h, n) {
      let sum = 0;
      for (let k = 0; k < n * n; k++) {
        const p = through(h, (k % n + 0.5) / n, (Math.floor(k / n) + 0.5) / n);
        const v = grey(image, p.x, p.y);
        if (v < 0) return false;
        seen[k] = v;
        sum += v;
      }
      let size = 0;
      for (let k = 0; k < n * n; k++) { seen[k] -= sum / n / n; size += seen[k] ** 2; }
      if (size < n * n * 9) return false; // nothing there but noise
      size = Math.sqrt(size);
      for (let k = 0; k < n * n; k++) seen[k] /= size;
      return true;
    }
    const alike = (made) => { let sum = 0; for (let k = 0; k < made.length; k++) sum += made[k] * seen[k]; return sum; };

    // Looks for a marker near `from`, its expected corners. `reach` is how far around, in marker sizes, (vx, vy) its speed.
    function search(image, id, from, reach, { vx, vy }) {
      const side = dist(from[0], from[2]) / Math.SQRT2;
      const c = middle(from);
      const speed = Math.hypot(vx, vy);
      const [e, f] = [{ x: (from[1].x - from[0].x) / side, y: (from[1].y - from[0].y) / side }, { x: (from[3].x - from[0].x) / side, y: (from[3].y - from[0].y) / side }];
      const det = e.x * f.y - e.y * f.x || 1;
      // The movement in the marker's own directions.
      const smearOf = (s) => (speed ? [(vx * f.y - vy * f.x) / det / speed * s, (vy * e.x - vx * e.y) / det / speed * s] : [0, 0]);
      const at = ([dx, dy, k]) => from.map((p) => ({ x: c.x + (p.x - c.x) * k + dx * side, y: c.y + (p.y - c.y) * k + dy * side }));
      const look = (place, smears, n) => {
        const h = perspective(UNIT, at(place));
        if (!h || !sample(image, h, n)) return { like: -1 };
        return smears.map((s) => ({ like: alike(pattern(id, ...smearOf(s), n)), place, s })).reduce((x, y) => (y.like > x.like ? y : x));
      };
      // First everywhere with one point per square of the pattern, then the best few places more precisely.
      const rough = [];
      const blurs = speed ? [0, 0.3, 0.6] : [0];
      for (let y = -reach; y <= reach; y += 0.1) for (let x = -reach; x <= reach; x += 0.1) rough.push(look([x, y, 1], blurs, 6));
      rough.sort((x, y) => y.like - x.like);
      let best = { like: -1 };
      for (let found of rough.slice(0, 4)) {
        if (found.like < 0.45) break;
        found = look(found.place, [found.s], GRID);
        for (const step of [0.06, 0.03, 0.015]) {
          if (!found.place) break;
          const [x, y, k] = found.place;
          const { s } = found;
          for (const place of [[x + step, y, k], [x - step, y, k], [x, y + step, k], [x, y - step, k], [x, y, k * (1 + step)], [x, y, k * (1 - step)]]) {
            const next = look(place, [Math.max(0, s - 2 * step), s, s + 2 * step], GRID);
            if (next.like > found.like) found = next;
          }
        }
        if (found.like > best.like) best = found;
      }
      if (best.like < SOFT || !look(best.place, [best.s], GRID).place) return null;
      const others = [0, 1, 2, 3].filter((o) => o !== id).map((o) => alike(pattern(o, ...smearOf(best.s), GRID)));
      return best.like - Math.max(...others) >= MARGIN ? { id, corners: at(best.place), soft: true } : null;
    }

    // Both markers of a face lie on the same strip, so one tells where the other is.
    function neighbour({ id, corners }) {
      const h = perspective(UNIT, corners);
      const shift = (id % 2 ? -1 : 1) * APART / HALF;
      return h && UNIT.map((p) => through(h, p.x + shift, p.y));
    }

    // image is { width, height, data } as from getImageData, (x0, y0) where it was cut out of the whole picture, t in ms.
    function read(image, t, x0 = 0, y0 = 0) {
      const found = detector.detect(image).filter((m) => m.id < 4).map(({ id, corners }) => ({ id, corners: corners.map((c) => ({ x: c.x, y: c.y })), soft: false }));
      const out = [];
      for (const m of found) if (!out.some((o) => o.id === m.id)) out.push(m);
      const image8 = detector.grey;
      for (const [id, was] of last) if (t - was.t > KEEP_MS) last.delete(id);
      // First where a marker should be by now, then beside the one that was found.
      if (!out.length) {
        for (const [id, was] of last) {
          const dt = t - was.t;
          const side = dist(was.corners[0], was.corners[2]) / Math.SQRT2;
          const from = was.corners.map((c) => ({ x: c.x - x0 + was.vx * dt, y: c.y - y0 + was.vy * dt }));
          const soft = search(image8, id, from, Math.min(1.4, 0.35 + 0.012 * dt * (1 + Math.hypot(was.vx, was.vy) * 40 / side)), was);
          if (soft) { out.push(soft); break; }
        }
      }
      if (out.length === 1 && last.size) {
        const [one] = out;
        const from = neighbour(one);
        const was = last.get(one.id) ?? last.get(one.id ^ 1);
        const soft = from && was && search(image8, one.id ^ 1, from, 0.2, was);
        if (soft) out.push(soft);
      }
      for (const m of out) {
        m.corners = m.corners.map((c) => ({ x: c.x + x0, y: c.y + y0 }));
        const was = last.get(m.id);
        const [now, before] = [middle(m.corners), was && middle(was.corners)];
        const dt = was ? t - was.t : 0;
        last.set(m.id, { corners: m.corners, t, vx: dt > 0 ? (now.x - before.x) / dt : 0, vy: dt > 0 ? (now.y - before.y) / dt : 0 });
      }
      return out;
    }
    return { read };
  }

  // Place and tilt of the strip in the picture: its middle, how many px a mm is there, and which way it faces.
  // The normal points at the camera: x to the right in the picture, y down, z away from the camera.
  function poseOf(markers, width, height) {
    const front = markers.filter((m) => m.id < 2);
    const face = front.length ? front : markers.filter((m) => m.id > 1);
    if (!face.length) return null;
    const f = 0.9 * Math.max(width, height); // a usual webcam sees about 58 degrees
    const [from, to] = [[], []];
    for (const { id, corners } of face) {
      const x = id % 2 ? APART : -APART;
      [[-HALF, -HALF], [HALF, -HALF], [HALF, HALF], [-HALF, HALF]].forEach(([a, b], i) => {
        from.push({ x: x + a, y: b });
        to.push({ x: (corners[i].x - width / 2) / f, y: (corners[i].y - height / 2) / f });
      });
    }
    const h = perspective(from, to);
    if (!h) return null;
    const [a, b] = [[h[0], h[3], h[6]], [h[1], h[4], h[7]]];
    const n = [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const long = Math.hypot(...n) || 1;
    const scale = (Math.hypot(...a) + Math.hypot(...b)) / 2;
    const c = through(h, 0, 0);
    return {
      x: c.x * f + width / 2, y: c.y * f + height / 2, scale: scale * f, away: 1 / scale / 1000,
      normal: { x: -n[0] / long, y: -n[1] / long, z: -n[2] / long }, front: front.length > 0, sure: face.length === 2 ? 1 : 0.6,
    };
  }

  // The tilt of a small flat thing jumps now and then: this takes the middle of the last three looks.
  function createSteady() {
    let last = [];
    const mid = (k) => last.map((n) => n[k]).sort((a, b) => a - b)[last.length >> 1];
    return (normal, t) => {
      last = [...last.filter((n) => t - n.t < 150), { ...normal, t }].slice(-3);
      const n = { x: mid('x'), y: mid('y'), z: mid('z') };
      const long = Math.hypot(n.x, n.y, n.z) || 1;
      return { x: n.x / long, y: n.y / long, z: n.z / long };
    };
  }

  const api = { CODES, HALF, APART, inkAt, perspective, through, createReader, createSteady, poseOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirMarkers = api;
})(globalThis);
