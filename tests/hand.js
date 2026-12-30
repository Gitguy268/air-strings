// A scripted hand for the tests: 21 points that tremble like a real tracker's.
'use strict';

function seeded(seed) {
  return () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32;
}

// An upright hand. x, y is the index fingertip, or with `mid` the point between thumb and index. Trembling is what MediaPipe shows on a real clip, 1.5% of the palm.
function hand(random, { x, y, palm = 100, gap = 1, curl = [], side = 'Right', noise = 0.015, narrow = 1, mid = false }) {
  const flat = {
    0: [0, 0], 1: [-0.35, -0.2], 2: [-0.55, -0.45], 3: [-0.6, -0.7],
    5: [-0.28, -0.95], 9: [0, -1], 13: [0.22, -0.93], 17: [0.42, -0.8],
  };
  [[5, 0.92], [9, 1], [13, 0.92], [17, 0.75]].forEach(([base, long], f) => {
    const [bx, by] = flat[base];
    const bent = curl.includes(base + 3);
    [0.45, 0.7, 0.9].forEach((u, k) => { flat[base + 1 + k] = [bx, by + (bent ? [-0.3, 0.05, 0.35][k] : -u * long)]; });
  });
  if (curl.includes(4)) flat[4] = [-0.1, -0.75];
  else {
    // Thumb and index meet halfway: the index bends and the thumb comes up. Its base stays where a real one can reach.
    const shut = Math.min(1, Math.max(0, 1 - gap));
    const at = (from, to) => from.map((v, k) => v + (to[k] - v) * shut);
    if (!curl.includes(8)) [flat[6], flat[7], flat[8]] = [at(flat[6], [-0.42, -1.32]), at(flat[7], [-0.58, -1.38]), at(flat[8], [-0.66, -1.24])];
    flat[2] = at(flat[2], [-0.5, -0.6]);
    flat[4] = [flat[8][0] - gap * 0.6, flat[8][1] + gap * 0.8];
    flat[3] = [(flat[2][0] + flat[4][0]) / 2 - 0.08, (flat[2][1] + flat[4][1]) / 2];
  }
  const shake = () => (random() + random() + random() - 1.5) * 2 * noise * palm;
  const [ox, oy] = mid ? [(flat[4][0] + flat[8][0]) / 2, (flat[4][1] + flat[8][1]) / 2] : flat[8];
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: x + (flat[i][0] - ox) * palm * narrow + shake(), y: y + (flat[i][1] - oy) * palm + shake(),
  }));
  return { points, side };
}

module.exports = { hand, seeded };
