// A very small network that looks at the shape and the movement of a hand and says how likely it is that it pinches.
// Its weights are in pinch-net.js, made by scripts/train-pinch.js.
(function (root) {
  'use strict';
  const NET = typeof module !== 'undefined' ? require('./pinch-net.js') : root.AirPinchNet;

  const LAGS = [90, 180, 270]; // ms back. In time and not in pictures, so 12 and 60 pictures a second look the same.
  const PAST_MS = 360;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // What was true `lag` ms ago, between the two pictures around it.
  function back(past, lag, value) {
    const t = past.at(-1).t - lag;
    let i = past.length - 1;
    while (i > 0 && past[i].t > t) i--;
    const [a, b] = [past[i], past[Math.min(i + 1, past.length - 1)]];
    const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
    return value(a) + (value(b) - value(a)) * k;
  }

  // past: [{ t, points, palm, gap }], newest last. 23 numbers that do not depend on where the hand is, how big it looks,
  // how it is turned in the picture, or whether it is a left or a right one.
  function describe(past, fit) {
    const { points: p, palm, gap } = past.at(-1);
    const apart = (a, b) => dist(p[a], p[b]) / palm;
    const pace = (k, lag) => {
      const from = { x: back(past, lag, (h) => h.points[k].x), y: back(past, lag, (h) => h.points[k].y) };
      return Math.min(3, dist(p[k], from) / palm / (lag / 90));
    };
    return [
      // How far thumb and index are apart now, for this person, and a moment ago.
      Math.min(2, gap), Math.min(3, (gap - fit.on) / (fit.off - fit.on + 0.2)), ...LAGS.map((lag) => Math.min(2, back(past, lag, (h) => h.gap))),
      // The shape of the fingers.
      apart(3, 8), apart(4, 7), apart(4, 6), apart(4, 12), apart(8, 12), apart(5, 8), apart(9, 12), apart(13, 16), apart(17, 20), apart(2, 4), apart(4, 5), apart(0, 4), apart(0, 8),
      // Turned towards the camera or away from it.
      clamp(Math.log((dist(p[0], p[9]) + 1e-3) / (1.2 * dist(p[5], p[17]) + 1e-3)), -1, 1),
      // How fast the hand, the wrist and both fingertips move.
      pace(5, 90), pace(0, 180), pace(8, 90), pace(4, 90),
    ];
  }

  // Returns 0 to 1. net: { mean, scale, layers: [{ w: rows of weights, b }] }.
  function run(x, net = NET) {
    let v = x.map((n, i) => (n - net.mean[i]) / net.scale[i]);
    net.layers.forEach(({ w, b }, l) => {
      v = w.map((row, j) => row.reduce((sum, n, i) => sum + n * v[i], b[j]));
      if (l < net.layers.length - 1) v = v.map(Math.tanh);
    });
    return 1 / (1 + Math.exp(-v[0]));
  }

  const api = { PAST_MS, describe, run };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirPinch = api;
})(globalThis);
