// Grills: where it looks for your face, where the seams between the teeth lie, and how it keeps up with a moving head.
const test = require('node:test');
const assert = require('node:assert/strict');
const { square, seams, ahead, USED } = require('../grills.js');

// A face in frame units, 1 per mm, turned to the side by `yaw`. x to the right, y down, z away from the camera.
function face(yaw = 0) {
  const flat = { 33: [45, 0, 0], 263: [-45, 0, 0], 10: [0, -60, 0], 164: [0, 50, 0], 152: [0, 106, 0] };
  return Object.fromEntries(Object.entries(flat).map(([i, [x, y, z]]) => [i, { x: 500 + x * Math.cos(yaw) + z * Math.sin(yaw), y: 300 + y, z: z * Math.cos(yaw) - x * Math.sin(yaw) }]));
}
const near = (a, b, by = 0.01) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('it looks at a square, stays on a face in it and moves along when the face leaves the middle', () => {
  const first = square(1280, 720, null, null, 0);
  assert.deepEqual(first, { x: 280, y: 0, size: 720 });
  assert.equal(square(1280, 720, first, { x: 700, y: 300 }, 0), first);
  const moved = square(1280, 720, first, { x: 1000, y: 300 }, 0);
  assert.equal(moved.x, 560); // as far as the picture goes
});

test('without a face it searches the whole picture, wide or upright', () => {
  for (const [w, h] of [[1280, 720], [720, 1280], [640, 640]]) {
    const covered = new Set();
    let at = null;
    for (let misses = 0; misses < 12; misses++) {
      at = square(w, h, at, null, misses);
      assert.ok(at.x >= 0 && at.y >= 0 && at.x + at.size <= w && at.y + at.size <= h);
      for (let i = 0; i < at.size; i += 40) covered.add(w > h ? at.x + i : at.y + i);
    }
    assert.ok(Math.min(...covered) === 0 && Math.max(...covered) >= Math.max(w, h) - 80);
  }
});

test('seams run from left to right, the same on both sides of a face that looks at you', () => {
  const { middle, along, mm, upper, lower } = seams(face());
  near(mm, 1); near(middle.x, 500); near(middle.y, 366); near(along[0], 1);
  for (const row of [upper, lower]) {
    assert.equal(row.length, 11);
    row.forEach(([x], i) => { if (i) assert.ok(x > row[i - 1][0]); near(x, -row[10 - i][0]); });
  }
  near(upper[6][0], 8.5); near(lower[6][0], 5.3);
  near(lower[5][1], 0); // teeth closed: the rows meet
});

test('the rows part when the jaw opens, and the upper one stays', () => {
  const p = face();
  p[152].y += 20;
  near(seams(p).upper[5][1], 0);
  near(seams(p).lower[5][1], 20);
});

test('on a turned head the far teeth get narrow and stay in order', () => {
  for (const yaw of [-0.9, -0.4, 0.4, 0.9]) {
    const { upper } = seams(face(yaw));
    upper.forEach(([x], i) => { if (i) assert.ok(x > upper[i - 1][0]); });
    const [left, right] = [upper[5][0] - upper[2][0], upper[8][0] - upper[5][0]];
    assert.ok(Math.abs(left - right) > 5);
  }
  assert.ok(seams(face(0.4)).upper[8][0] * seams(face(-0.4)).upper[2][0] < 0);
});

test('it goes on where your head was going, but not for long and not from an old answer', () => {
  const at = (t, x) => ({ t, points: Object.fromEntries(USED.map((i) => [i, { x, y: 0.5, z: 0 }])) });
  near(ahead(at(0, 0.4), at(50, 0.5), 75).x, 0.05, 1e-9);
  near(ahead(at(0, 0.4), at(50, 0.5), 5000).x, 0.24, 1e-9);
  assert.deepEqual(ahead(at(0, 0.4), at(900, 0.5), 950), { x: 0, y: 0 });
  assert.deepEqual(ahead(null, at(50, 0.5), 75), { x: 0, y: 0 });
});
