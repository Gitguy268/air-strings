// The clay of Pottery: it keeps its volume, its wall holds, and the file for the printer is closed.
const test = require('node:test');
const assert = require('node:assert/strict');
const { WALL, WIDE, HIGH, createClay, createTouch, stl, stepOf } = require('../clay.js');
const { seeded } = require('./hand.js');

const wild = (seed, steps = 400) => {
  const random = seeded(seed);
  const clay = createClay();
  for (let i = 0; i < steps; i++) {
    const what = random();
    if (what < 0.4) clay.press(random(), random(), 0.1 + random() * 0.4, random() * 0.4);
    else if (what < 0.8) clay.open(random(), random() * 1.3, 0.1 + random() * 0.4, random() * 0.4);
    else clay.pull(0.94 + random() * 0.12);
  }
  return clay;
};

// Every edge of a closed skin is used once in each direction. Returns the volume in ml.
function closed(buffer) {
  const data = new DataView(buffer);
  const count = data.getUint32(80, true);
  assert.equal(buffer.byteLength, 84 + count * 50);
  const edges = new Map();
  let volume = 0;
  for (let i = 0; i < count; i++) {
    const p = [0, 1, 2].map((k) => [0, 1, 2].map((j) => data.getFloat32(84 + i * 50 + 12 + k * 12 + j * 4, true)));
    const names = p.map((c) => c.map((n) => (Math.round(n * 1e4) / 1e4 + 0).toFixed(4)).join());
    assert.equal(new Set(names).size, 3, 'no flat triangles');
    for (let k = 0; k < 3; k++) { const e = `${names[k]}|${names[(k + 1) % 3]}`; assert.ok(!edges.has(e), 'an edge is used twice'); edges.set(e, 1); }
    const [a, b, c] = p;
    volume += (a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0])) / 6000;
  }
  for (const e of edges.keys()) assert.ok(edges.has(e.split('|').reverse().join('|')), 'a hole');
  return volume;
}

test('the file for the printer is closed, for a fresh lump and for wild pots', () => {
  for (const clay of [createClay(), wild(1), wild(2), wild(3)]) assert.ok(closed(stl(clay.outline())) > 20);
});

test('the wall never breaks and the pot stays on the wheel', () => {
  for (const seed of [4, 5, 6]) {
    const clay = wild(seed);
    const { outer, inner } = clay.save();
    outer.forEach((r, i) => assert.ok(r - inner[i] >= WALL - 1e-9 && r <= WIDE && inner[i] > 0));
    assert.ok(clay.height <= HIGH);
  }
});

test('pressing the side makes it taller, a hand from above makes a hollow', () => {
  const clay = createClay();
  const [height, volume] = [clay.height, clay.volume];
  for (let i = 0; i < 60; i++) clay.press(0.5, 0.45, 0.6, 0.15);
  assert.ok(clay.height > height * 1.3);
  assert.ok(Math.abs(clay.volume / volume - 1) < 0.05, 'no clay is lost');
  const deep = () => clay.outline().at(-1)[1];
  const before = deep();
  for (let i = 0; i < 60; i++) clay.open(0.3, 0.2, 0.3, 0.15);
  assert.ok(deep() < before / 2);
  assert.ok(clay.save().inner.at(-1) > 0.18, 'there is room for your arm');
});

test('a hand knows whether it is inside or against the side', () => {
  const clay = createClay();
  const side = createTouch();
  assert.equal(side(1.2, 0.4, clay), null);
  assert.equal(side(0.6, 0.4, clay).where, 'out');
  assert.ok(side(0.4, 0.4, clay).r < 0.45);
  assert.equal(side(1.2, 0.4, clay), null);
  const top = createTouch();
  assert.equal(top(0.1, 1.3, clay), null);
  assert.equal(top(0.1, 0.6, clay).where, 'in');
  assert.equal(top(0.5, 0.6, clay).where, 'in', 'also when it pushes outwards');
  assert.equal(top(2, 0.6, clay), null, 'a hand cannot leave through the wall');
  assert.equal(top(0.1, 1.3, clay), null);
  const front = createTouch();
  assert.ok(front(0.05, 0.4, clay).r > 0.6, 'a hand in front does not cut it in two');
});

test('undo brings back the same pot, and narrow is higher than wide', () => {
  const clay = wild(7, 50);
  const then = clay.save();
  clay.paint(0.5, 0.1, 3);
  clay.press(0.5, 0.2, 0.3, 1);
  clay.load(JSON.parse(JSON.stringify(then)));
  assert.deepEqual(clay.save(), then);
  assert.ok(stepOf(0.2) > stepOf(0.6) && stepOf(0.6) > stepOf(1.1));
});
