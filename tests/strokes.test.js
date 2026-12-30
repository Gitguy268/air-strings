// Windows drawn in the air: shaky, with round corners, and never ending exactly where they began.
const test = require('node:test');
const assert = require('node:assert/strict');
const { fitWindow } = require('../strokes.js');
const { seeded } = require('./hand.js');

// Walks along corners with a trembling hand. `round` cuts the corners, `over` runs past the start or stops short of it.
function draw(corners, { random, shake = 3, round = 18, over = 0.03, speed = 14 }) {
  const loop = [];
  corners.forEach((c, i) => {
    const [p, q] = [corners[(i + corners.length - 1) % corners.length], corners[(i + 1) % corners.length]];
    const toward = (o) => { const d = Math.hypot(o.x - c.x, o.y - c.y); return { x: c.x + (o.x - c.x) * round / d, y: c.y + (o.y - c.y) * round / d }; };
    const [a, b] = [toward(p), toward(q)];
    for (let k = 0; k <= 4; k++) { const u = k / 4; loop.push({ x: (1 - u) ** 2 * a.x + 2 * u * (1 - u) * c.x + u * u * b.x, y: (1 - u) ** 2 * a.y + 2 * u * (1 - u) * c.y + u * u * b.y }); }
  });
  loop.push(loop[0]);
  const total = loop.reduce((s, p, i) => s + (i ? Math.hypot(p.x - loop[i - 1].x, p.y - loop[i - 1].y) : 0), 0);
  const at = (d) => {
    let left = ((d % total) + total) % total;
    for (let i = 1; i < loop.length; i++) {
      const long = Math.hypot(loop[i].x - loop[i - 1].x, loop[i].y - loop[i - 1].y);
      if (left <= long && long) return { x: loop[i - 1].x + (loop[i].x - loop[i - 1].x) * left / long, y: loop[i - 1].y + (loop[i].y - loop[i - 1].y) * left / long };
      left -= long;
    }
    return loop[0];
  };
  const begin = total * random();
  const out = [];
  let [wx, wy] = [0, 0];
  for (let d = 0; d < total * (1 + over); d += speed) {
    wx = wx * 0.7 + (random() - 0.5) * 2 * shake;
    wy = wy * 0.7 + (random() - 0.5) * 2 * shake;
    const p = at(begin + d);
    out.push({ x: p.x + wx, y: p.y + wy });
  }
  return out;
}

const RECTANGLES = [
  [{ x: 300, y: 200 }, { x: 800, y: 210 }, { x: 790, y: 520 }, { x: 310, y: 500 }],
  [{ x: 500, y: 120 }, { x: 720, y: 140 }, { x: 700, y: 560 }, { x: 480, y: 540 }],
  [{ x: 400, y: 300 }, { x: 620, y: 220 }, { x: 700, y: 430 }, { x: 480, y: 510 }],
];

test('shaky rectangles become four corners close to the ones that were meant', (c) => {
  const random = seeded(11);
  let worst = 0;
  let sum = 0;
  let count = 0;
  let missed = 0;
  for (const corners of RECTANGLES) {
    for (let i = 0; i < 40; i++) {
      const found = fitWindow(draw(corners, { random, over: -0.06 + 0.16 * random() }));
      if (!found?.straight) { missed++; continue; }
      for (const want of corners) {
        const off = Math.min(...found.corners.map((p) => Math.hypot(p.x - want.x, p.y - want.y)));
        worst = Math.max(worst, off);
        sum += off;
        count++;
      }
    }
  }
  c.diagnostic(`corners off by ${(sum / count).toFixed(1)} px on average, ${worst.toFixed(1)} at most; ${missed} of 120 not seen as rectangles`);
  assert.ok(missed <= 3);
  assert.ok(sum / count < 7);
  assert.ok(worst < 30);
});

test('circles, ovals and triangles stay as they were drawn', () => {
  const random = seeded(12);
  const round = (rx, ry) => Array.from({ length: 40 }, (_, i) => ({ x: 600 + rx * Math.cos(i * Math.PI / 20), y: 350 + ry * Math.sin(i * Math.PI / 20) }));
  const triangle = [{ x: 400, y: 500 }, { x: 600, y: 150 }, { x: 800, y: 500 }];
  for (const shape of [round(180, 180), round(260, 150), triangle]) {
    let straight = 0;
    for (let i = 0; i < 40; i++) {
      const found = fitWindow(draw(shape, { random, round: shape.length > 10 ? 1 : 15 }));
      assert.ok(found);
      if (found.straight) straight++;
    }
    assert.ok(straight <= 2, `${straight} of 40 turned into rectangles`);
  }
});

test('a short stroke or a straight line is no window', () => {
  assert.equal(fitWindow([{ x: 0, y: 0 }, { x: 5, y: 5 }]), null);
  assert.equal(fitWindow(Array.from({ length: 50 }, (_, i) => ({ x: 100 + i * 12, y: 300 + (i % 2) }))), null);
});
