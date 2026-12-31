// A lump of clay on a wheel. It is round, so its form is only how far the outside and the hollow are from the middle at each
// height. Pressing does not make clay disappear: what you push in goes up. One unit is 6 cm in the printed file.
(function (root) {
  'use strict';

  const ROWS = 64;
  const WALL = 0.075; // 4.5 mm: thick enough to print and to hold
  const [THIN, WIDE] = [0.17, 1.15]; // how narrow and how wide the outside can get
  const [LOW, HIGH] = [0.45, 2.35];
  const FLOOR = 0.12; // the bottom stays this thick
  const MM = 60;
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
  const row = (v) => clamp(Math.round(v * (ROWS - 1)), 0, ROWS - 1);

  function createClay() {
    const outer = new Float64Array(ROWS);
    const inner = new Float64Array(ROWS);
    const colour = new Array(ROWS);
    let height, floor, volume;

    function reset() {
      height = 0.95;
      for (let i = 0; i < ROWS; i++) {
        const v = i / (ROWS - 1);
        outer[i] = 0.74 * Math.sqrt(1 - 0.72 * v ** 4) * (1 - 0.08 * v);
        inner[i] = 0.06;
        colour[i] = 0;
      }
      floor = 0.9; // a small dent, so that it is always a pot
      volume = measure();
    }

    function measure() {
      let area = 0;
      for (let i = 0; i < ROWS; i++) area += outer[i] ** 2 - (i / (ROWS - 1) > floor ? inner[i] ** 2 : 0);
      return Math.PI * height * area / ROWS;
    }

    const near = (i, v, wide) => Math.exp(-(((i / (ROWS - 1) - v) * height / wide) ** 2));

    // Keeps the wall whole and the surface smooth, and gives the clay that was pushed away back as height.
    function settle() {
      for (const side of [outer, inner]) {
        let before = side[0];
        for (let i = 1; i < ROWS - 1; i++) { const here = side[i]; side[i] += (before + side[i + 1] - 2 * here) * 0.12; before = here; }
      }
      for (let i = 0; i < ROWS; i++) {
        outer[i] = clamp(outer[i], THIN, WIDE);
        inner[i] = clamp(inner[i], 0.05, outer[i] - WALL);
      }
      const want = clamp(height * volume / measure(), LOW, HIGH);
      height += (want - height) * 0.35;
    }

    // `v` is the height as a share of the pot, `r` how far from the middle your hand is, `wide` how much of the wall it
    // touches and `share` how far the clay gives way now (0 to 1).
    function press(v, r, wide, share) {
      for (let i = 0; i < ROWS; i++) {
        const give = near(i, v, wide) * share;
        if (outer[i] > r) outer[i] += (Math.max(r, THIN) - outer[i]) * give;
      }
      settle();
    }
    function open(v, r, wide, share) {
      const deep = Math.max(v, FLOOR / height);
      if (deep < floor) floor += (deep - floor) * share;
      for (let i = 0; i < ROWS; i++) {
        const give = (i / (ROWS - 1) > v ? 1 : near(i, v, wide)) * share; // above your hand there is your arm
        if (inner[i] < r) inner[i] += (Math.min(r, WIDE - WALL) - inner[i]) * give;
        outer[i] = Math.max(outer[i], inner[i] + WALL);
      }
      settle();
    }
    // Up makes it taller and thinner, down the other way round.
    function pull(by) {
      const next = clamp(height * by, LOW, HIGH);
      const thinner = Math.sqrt(height / next);
      for (let i = 0; i < ROWS; i++) { outer[i] *= thinner; inner[i] *= thinner; }
      height = next;
      settle();
    }
    const paint = (v, wide, which) => { for (let i = 0; i < ROWS; i++) if (Math.abs(i / (ROWS - 1) - v) * height < wide) colour[i] = which; };

    const hollow = (y) => {
      const at = clamp(y / height, 0, 1) * (ROWS - 1);
      const i = Math.min(ROWS - 2, Math.floor(at));
      return inner[i] + (inner[i + 1] - inner[i]) * (at - i);
    };

    // The line that makes the pot when it turns round: from the middle of the bottom, up the outside, over the rim and down
    // the inside to the middle again. Each point is [from the middle, height, colour].
    function outline() {
      const line = [[0, 0, 0]];
      for (let i = 0; i < ROWS; i++) line.push([outer[i], height * i / (ROWS - 1), colour[i]]);
      const last = ROWS - 1;
      line.push([(outer[last] + inner[last]) / 2, height + (outer[last] - inner[last]) * 0.22, colour[last]]);
      const bottom = clamp(floor * height, FLOOR, height - 0.03);
      const round = Math.min(0.22, height - bottom);
      for (let k = 0; k < ROWS; k++) {
        const y = height - (height - bottom) * k / ROWS;
        const up = Math.min(1, (y - bottom) / round);
        line.push([hollow(y) * Math.sqrt(1 - (1 - up) ** 2), y, 0]);
      }
      line.push([0, bottom, 0]);
      return line;
    }

    reset();
    return {
      reset, press, open, pull, paint, outline,
      radius: (v) => outer[row(v)],
      get height() { return height; },
      get volume() { return measure(); },
      save: () => ({ outer: [...outer], inner: [...inner], colour: [...colour], height, floor }),
      load(s) { outer.set(s.outer); inner.set(s.inner); s.colour.forEach((c, i) => { colour[i] = c; }); ({ height, floor } = s); },
    };
  }

  // Where a hand is, and what it does there: null, 'out' (against the side) or 'in' (it came from above, into the hollow).
  function createTouch() {
    let where = null;
    let above = false;
    let beside = false;
    let grab = 0;
    let side = 1;
    return (x, y, clay) => {
      const r = Math.abs(x);
      const v = clamp(y / clay.height, 0, 1);
      const edge = clay.radius(v);
      if (where === 'in' && (y > clay.height + 0.05 || r > edge + 0.35)) where = null;
      if (where === 'out' && (x * side > edge + 0.3 || y < -0.25 || y > clay.height + 0.2)) where = null;
      if (!where) {
        if (y > clay.height) above = r < edge;
        else if (above) { where = 'in'; above = false; }
        else if (r < edge + 0.02 && y > -0.1) {
          // A hand that was not beside the clay first takes hold where it is, or the pot would be cut in two.
          where = 'out';
          side = x < 0 ? -1 : 1;
          grab = beside ? 0 : Math.max(0, edge - r);
        }
        beside = !where && r > edge && y <= clay.height;
      }
      return where && { where, v, r: where === 'in' ? Math.max(0.2, r) : Math.max(0, x * side + grab) };
    };
  }

  // A file for a 3D printer: millimetres, standing on its bottom, and closed.
  function stl(line, around = 96) {
    const spin = Array.from({ length: around }, (_, a) => [Math.cos(a / around * 2 * Math.PI), Math.sin(a / around * 2 * Math.PI)]);
    const at = (k, a) => { const [r, y] = line[k]; const [c, s] = spin[a % around]; return [r * c * MM, r * s * MM, y * MM]; };
    const faces = [];
    for (let k = 0; k < line.length - 1; k++) {
      for (let a = 0; a < around; a++) {
        const [p, q, r, s] = [at(k, a), at(k, a + 1), at(k + 1, a + 1), at(k + 1, a)];
        if (line[k][0] > 0) faces.push([p, q, r]);
        if (line[k + 1][0] > 0) faces.push([p, r, s]);
      }
    }
    const data = new DataView(new ArrayBuffer(84 + faces.length * 50));
    new TextEncoder().encode('Pot made with Midair, in mm').forEach((c, i) => data.setUint8(i, c));
    data.setUint32(80, faces.length, true);
    faces.forEach(([p, q, r], i) => {
      const [u, w] = [q.map((c, j) => c - p[j]), r.map((c, j) => c - p[j])];
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
      const size = Math.hypot(...n) || 1;
      [...n.map((c) => c / size), ...p, ...q, ...r].forEach((c, j) => data.setFloat32(84 + i * 50 + j * 4, c, true));
    });
    return data.buffer;
  }

  // Wide is low and narrow is high: 15 steps of the scale.
  const stepOf = (r) => Math.round((1 - clamp((r - 0.2) / 0.85, 0, 1)) * 14);

  const api = { ROWS, WALL, WIDE, HIGH, createClay, createTouch, stl, stepOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirClay = api;
})(globalThis);
