// The gestures of the modes, on the same trembling hands as hands.test.js.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAir } = require('../strings.js');
const { isFist, isPointing, isOpen, isHeart, createHold, createTurning, createClap, createBeat } = require('../gestures.js');
const { hand, seeded } = require('./hand.js');

const share = (options, is) => {
  const random = seeded(7);
  let yes = 0;
  for (let i = 0; i < 300; i++) if (is(hand(random, { x: 500, y: 300, ...options }).points)) yes++;
  return yes / 300;
};

test('fist, pointing and open hand are told apart', () => {
  const fist = { curl: [8, 12, 16, 20, 4] };
  const point = { curl: [12, 16, 20], gap: 0.6 };
  const open = { gap: 1 };
  assert.ok(share(fist, isFist) > 0.98);
  assert.ok(share(point, isPointing) > 0.98);
  assert.ok(share(open, isOpen) > 0.98);
  for (const [shape, wrong] of [[fist, isPointing], [fist, isOpen], [point, isFist], [point, isOpen], [open, isFist], [open, isPointing]]) {
    assert.ok(share(shape, wrong) < 0.01);
  }
  assert.equal(share({ gap: 0.1 }, isOpen), 0, 'a pinch is not an open hand');
});

test('a heart needs both pairs of fingertips', () => {
  const random = seeded(3);
  const left = hand(random, { x: 480, y: 300 }).points;
  const right = hand(random, { x: 520, y: 300, side: 'Left' }).points;
  left[4] = { x: 490, y: 380 };
  right[4] = { x: 515, y: 380 };
  left[0] = { x: 380, y: 420 };
  right[0] = { x: 620, y: 420 };
  assert.ok(isHeart(left, right));
  right[4] = { x: 640, y: 380 };
  assert.ok(!isHeart(left, right));
});

test('a held pose survives one bad frame', () => {
  const hold = createHold(500);
  let level = 0;
  for (let i = 0; i <= 20; i++) level = hold(i !== 9, i * 33);
  assert.equal(level, 1);
});

test('circles count as turns, waving does not', () => {
  const turned = (path) => {
    const random = seeded(5);
    const turning = createTurning();
    let sum = 0;
    for (let i = 0; i < 120; i++) {
      const p = path(i / 30);
      sum += turning({ x: p.x + (random() - 0.5) * 3, y: p.y + (random() - 0.5) * 3 }, i * 33, 100);
    }
    return Math.abs(sum);
  };
  // Four seconds, one circle per second, rising.
  const circles = turned((s) => ({ x: 500 + 90 * Math.cos(2 * Math.PI * s), y: 500 + 40 * Math.sin(2 * Math.PI * s) - 60 * s }));
  assert.ok(circles > 3.2 && circles < 4.4, `${circles} turns`);
  const waving = turned((s) => ({ x: 500 + 150 * Math.sin(2 * Math.PI * s), y: 500 + 10 * s }));
  assert.ok(waving < 0.6, `${waving} turns`);
});

test('a clap counts once, also when the tracker loses a hand, and moving apart does not', () => {
  const run = (gapAt, lose = Infinity) => {
    const random = seeded(9);
    const air = createAir();
    const clap = createClap();
    let claps = 0;
    for (let i = 0; i < 30; i++) {
      const t = i * 33;
      const half = gapAt(i) / 2;
      const found = [hand(random, { x: 640 - half, y: 400 })];
      if (i < lose) found.push(hand(random, { x: 640 + half, y: 400, side: 'Left' }));
      air.track(found, t);
      if (clap(air.hands, t)) claps++;
    }
    return claps;
  };
  const closing = (i) => Math.max(60, 700 - 90 * Math.max(0, i - 8));
  assert.equal(run(closing), 1);
  assert.equal(run(closing, 14), 1);
  assert.equal(run((i) => 200 + 40 * i), 0);
  assert.equal(run((i) => 500 - 8 * i), 0, 'slowly closing is not a clap');
});

test('every downstroke is one beat, at the right tempo, and a still hand gives none', () => {
  const random = seeded(21);
  const beat = createBeat();
  const found = [];
  for (let i = 0; i < 240; i++) {
    const t = i * 1000 / 30;
    const y = 300 + 55 * Math.sin(2 * Math.PI * t / 600) + (random() - 0.5) * 4; // 100 beats per minute
    const seconds = beat(y, t, 100);
    if (seconds) found.push(seconds);
  }
  assert.ok(Math.abs(found.length - 13) <= 1, `${found.length} beats`);
  const gaps = found.slice(1);
  assert.ok(gaps.every((s) => s > 0.5 && s < 0.7), gaps.join(' '));
  const still = createBeat();
  for (let i = 0; i < 300; i++) assert.equal(still(300 + (random() - 0.5) * 5, i * 33, 100), 0);
});
