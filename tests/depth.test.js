const test = require('node:test');
const assert = require('node:assert/strict');
const { engine, sizeOf } = require('../depth.js');

test('depth becomes 0 for far and 255 for near, with room for what is far, whatever the network calls it', () => {
  const levels = engine().createLevels();
  const out = levels(Float32Array.from({ length: 4000 }, (_, i) => 3 + i / 1000));
  assert.ok(out[0] < 5 && out[3999] > 250 && Math.abs(out[1000] - 128) < 6);
});

test('flicker is smoothed and a real movement comes through at once', () => {
  const levels = engine().createLevels();
  const room = Float32Array.from({ length: 4000 }, (_, i) => i / 4000);
  const before = levels(room).slice();
  const next = room.slice();
  next[1000] += 0.02;
  next[1001] += 0.7;
  const after = levels(next);
  assert.ok(after[1000] - before[1000] < 5, 'flicker');
  assert.ok(after[1001] - before[1001] > 115, 'movement');
});

test('the picture for the network is made of whole pieces of 14 points', () => {
  for (const [w, h] of [[1280, 720], [640, 480], [720, 1280]]) {
    const { width, height } = sizeOf(w, h);
    assert.ok(width % 14 === 0 && height % 14 === 0 && Math.abs(width / height - w / h) < 0.06);
  }
});
