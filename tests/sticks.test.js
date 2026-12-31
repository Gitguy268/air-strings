// Hits on made-up strokes, seen late and with trembling, the way a camera sees them.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createSticks } = require('../sticks.js');
const { seeded } = require('./hand.js');

const PALM = 100;
const PADS = [{ name: 'a', x: 300, y: 500, rx: 120 }, { name: 'b', x: 700, y: 500, rx: 120 }];
// Up and down between 180 above the skin and 40 below it, `every` ms. The stick passes the skin going down at known moments.
const height = (t, every) => 430 + 110 * Math.sin(t / every * 2 * Math.PI - Math.PI / 2);
const crossings = (every, to) => { const at = []; for (let t = 1; t < to; t++) if (height(t - 1, every) < 500 && height(t, every) >= 500) at.push(t); return at; };

function play({ fps, late, every = 600, x = 300, shake = 1.5, to = 12000 }) {
  const random = seeded(5);
  const sticks = createSticks();
  const hits = [];
  for (let t = 0; t < to; t += 1000 / fps) {
    const p = { x: x + (random() - 0.5) * 2 * shake, y: height(t, every) + (random() - 0.5) * 2 * shake };
    const hit = sticks.move(1, p, t, PALM, PADS, t + late);
    if (hit) hits.push({ ...hit, at: t + late + hit.delay });
  }
  return hits;
}

for (const [name, fps, late, most] of [['a Mac', 30, 45, 25], ['Fast on a phone', 60, 70, 40]]) {
  test(`every stroke sounds once and on time on ${name}`, () => {
    const hits = play({ fps, late });
    const want = crossings(600, 12000 - 200);
    assert.ok(Math.abs(hits.length - want.length) <= 1, `${hits.length} hits for ${want.length} strokes`);
    const off = want.map((t) => Math.min(...hits.map((h) => Math.abs(h.at - t)))).sort((a, b) => a - b);
    assert.ok(off[Math.floor(off.length * 0.9)] < most, `90% within ${off[Math.floor(off.length * 0.9)].toFixed(0)} ms`);
    assert.ok(hits.every((h) => h.pad.name === 'a' && h.force > 0.35 && h.force <= 1));
  });
}

test('a stroke beside the drums, a slow hand and a still hand are silent', () => {
  assert.equal(play({ fps: 30, late: 45, x: 500 }).length, 0);
  assert.equal(play({ fps: 30, late: 45, every: 9000 }).length, 0);
  const sticks = createSticks();
  const random = seeded(2);
  for (let t = 0; t < 9000; t += 33) assert.equal(sticks.move(1, { x: 300 + random() * 4, y: 498 + random() * 4 }, t, PALM, PADS, t + 45), null);
});

test('a harder stroke is louder, and a hand that comes back starts again', () => {
  const sum = (hits) => hits.reduce((n, h) => n + h.force, 0) / hits.length;
  assert.ok(sum(play({ fps: 30, late: 45, every: 350 })) > sum(play({ fps: 30, late: 45, every: 900 })) + 0.1);
  const sticks = createSticks();
  sticks.move(1, { x: 300, y: 200 }, 0, PALM, PADS);
  assert.equal(sticks.move(1, { x: 300, y: 600 }, 1000, PALM, PADS), null, 'no path between two looks a second apart');
});
