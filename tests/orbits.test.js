// Planets: orbits stay orbits, thrown planets come back, and a crash keeps mass and momentum.
const test = require('node:test');
const assert = require('node:assert/strict');
const { BODIES, EDGE, createSystem, impactOf } = require('../orbits.js');
const { seeded } = require('./hand.js');

const run = (system, seconds, each = () => {}) => {
  for (let t = 0; t < seconds; t += 1 / 60) {
    const hit = system.step(1 / 60);
    if (hit) return hit;
    each(t);
  }
  return null;
};
const named = (system, id) => system.bodies.find((b) => b.id === id);

test('left alone, no planet hits another and every orbit stays round', () => {
  const system = createSystem();
  assert.equal(run(system, 300, () => {
    for (const b of system.bodies) assert.ok(Math.abs(Math.hypot(b.x, b.z) - b.orbit) < 0.06, `${b.id} leaves its orbit`);
  }), null);
  assert.equal(system.bodies.length, BODIES.length);
});

test('a planet that you let go gently goes round from there, a thrown one comes back', () => {
  const system = createSystem();
  const mars = named(system, 'mars');
  system.take(mars);
  for (let t = 0; t <= 500; t += 16) system.move(mars, 4.5, 0.2, t);
  system.drop(mars, 510);
  const far = Math.hypot(mars.x, mars.z);
  assert.ok(Math.abs(mars.vx * mars.x + mars.vz * mars.z) < 1e-9);
  system.load(system.save().filter((b) => ['sun', 'mars'].includes(b.id)));
  run(system, 30, () => assert.ok(Math.abs(Math.hypot(named(system, 'mars').x, named(system, 'mars').z) - far) < 0.06));

  const random = seeded(3);
  for (let i = 0; i < 40; i++) {
    const alone = createSystem();
    alone.load(alone.save().filter((b) => ['sun', 'earth'].includes(b.id)));
    const earth = named(alone, 'earth');
    alone.take(earth);
    const [dx, dz] = [random() - 0.5, random() - 0.5].map((v) => v * 1.5);
    for (let k = 0; k < 8; k++) alone.move(earth, 3 + dx * k, 3 + dz * k, k * 16);
    alone.drop(earth, 120);
    run(alone, 60, () => assert.ok(Math.hypot(earth.x, earth.z) < EDGE * 1.6, 'it is gone'));
  }
});

test('two planets that touch are found, the largest first, also when you hold both', () => {
  const system = createSystem();
  const [earth, jupiter] = ['earth', 'jupiter'].map((id) => named(system, id));
  for (const b of [earth, jupiter]) system.take(b);
  let hit = null;
  for (let t = 0; t < 1500 && !hit; t += 16) {
    system.move(earth, -9 + t / 1000 * 3, 8.5, t);
    system.move(jupiter, -4 - t / 1000, 8.5, t);
    hit = system.step(0.016);
  }
  assert.deepEqual(hit?.map((b) => b.id), ['jupiter', 'earth']);
});

test('a merger keeps mass and momentum, and only the Sun stays what it was', () => {
  const system = createSystem();
  const [earth, venus, sun] = ['earth', 'venus', 'sun'].map((id) => named(system, id));
  const sum = (k) => [earth, venus].reduce((all, b) => all + b.r ** 3 * (k ? b[k] : 1), 0);
  const before = [null, 'vx', 'vz'].map(sum);
  const left = system.merge(earth, venus);
  [1, left.vx, left.vz].forEach((v, i) => assert.ok(Math.abs(left.r ** 3 * v - before[i]) < 1e-9));
  assert.equal(left.name, 'What is left of Earth and Venus');
  assert.ok(left.molten);
  assert.equal(system.merge(left, named(system, 'mars')).name, 'What is left of Earth, Venus and Mars');
  assert.equal(system.merge(sun, left).name, 'the Sun');
  assert.equal(sun.r, 1);
  assert.equal(system.bodies.length, BODIES.length - 3);
  assert.equal(system.merge(named(system, 'saturn'), named(system, 'mercury')).ring, true);
  assert.equal(system.merge(named(system, 'saturn'), named(system, 'uranus')).ring, false);
});

test('every meeting gives a crash that goes together and not past each other', () => {
  const random = seeded(9);
  for (let i = 0; i < 500; i++) {
    const at = random() * 7;
    const some = () => (random() - 0.5) * 8;
    const [big, small] = [{ r: 0.3 + random() * 0.5, x: 1, z: 2, vx: some(), vz: some() }, { r: 0.24, vx: i % 9 ? some() : 0, vz: some() }];
    Object.assign(small, { x: 1 + 0.9 * Math.cos(at), z: 2 + 0.9 * Math.sin(at) });
    const { n, way, slant, speed, velocity } = impactOf(big, small);
    assert.ok(Math.abs(Math.hypot(...way) - 1) < 1e-9);
    assert.ok(way[0] * n[0] + way[1] * n[1] < -0.8, 'it goes away from the other');
    assert.ok(Math.abs(slant) <= 0.55 && speed >= 1.05 && speed <= 1.55 && velocity > 1);
  }
});
