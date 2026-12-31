const test = require('node:test');
const assert = require('node:assert/strict');
const { noteFor, lengthFor, createAir, bendRatio, pluck, SCALES } = require('../strings.js');

// A 21-point hand with an 80 px palm. Fingertips other than thumb and index sit far above.
function hand(x, y, gap) {
  const p = Array.from({ length: 21 }, () => ({ x, y: y + 60 }));
  p[0] = { x, y: y + 100 };
  p[9] = { x, y: y + 20 };
  p[4] = { x: x - gap * 40, y };
  p[8] = { x: x + gap * 40, y };
  for (const tip of [12, 16, 20]) p[tip] = { x, y: y - 2000 };
  return { points: p };
}

function setup() {
  const log = [];
  const air = createAir((e) => log.push(e));
  return { air, log, types: () => log.map((e) => e.type) };
}

test('lengths from the original video give its notes', () => {
  assert.deepEqual([228, 386, 517, 563].map((l) => noteFor(l).name), ['Ab5', 'Ab4', 'Ab3', 'G3']);
});

test('24 notes from C2 to G6, clamped at both ends', () => {
  assert.equal(noteFor(5000).name, 'C2');
  assert.equal(noteFor(1).name, 'G6');
  for (const scale of Object.keys(SCALES)) {
    const names = Array.from({ length: 24 }, (_, i) => noteFor(lengthFor(i), scale).name);
    assert.equal(new Set(names).size, 24, scale);
  }
  assert.ok(Math.abs(noteFor(lengthFor(10)).freq - 261.63) < 0.01);
});

test('dragging an end retunes, squeezing removes', () => {
  const { air, types } = setup();
  const s = air.add({ x: 300, y: 300 }, { x: 686, y: 300 });
  assert.equal(air.targetAt({ x: 690, y: 310 }).key, `${s.id} b`);
  air.down('mouse', { x: 690, y: 310 });
  air.move('mouse', { x: 821, y: 310 });
  assert.equal(s.note.name, 'Ab3');
  assert.equal(s.b.y, 300, 'the end does not jump to the pointer');
  air.up('mouse', { x: 324, y: 310 }, { t: 0 });
  assert.equal(air.strings.length, 0);
  assert.equal(types().at(-1), 'remove');
});

test('pulling the middle raises the pitch and letting go plays', () => {
  const { air, log } = setup();
  const s = air.add({ x: 300, y: 300 }, { x: 686, y: 300 });
  assert.equal(air.targetAt({ x: 493, y: 305 }).key, `${s.id} bend`);
  air.down('mouse', { x: 493, y: 305 });
  air.move('mouse', { x: 493, y: 380 });
  assert.ok(bendRatio(s) > 1.05 && s.note.name === 'Ab4');
  air.up('mouse', { x: 493, y: 380 }, { t: 100 });
  assert.equal(log.at(-1).type, 'play');
  assert.ok(Math.abs(log.at(-1).along - 0.5) < 0.01);
  assert.equal(bendRatio(s), 1);
});

test('a mouse pulls a string by dragging, two fingers by going down, one finger only plays', () => {
  const { air } = setup();
  air.down('mouse', { x: 100, y: 100 }, { pull: 12 });
  air.move('mouse', { x: 105, y: 100 });
  assert.equal(air.strings.length, 0);
  air.up('mouse', { x: 400, y: 100 }, { t: 0 });
  assert.equal(air.strings.length, 0, 'a click makes nothing');
  air.down('one', { x: 100, y: 300 });
  air.move('one', { x: 500, y: 300 });
  assert.equal(air.strings.length, 0);
  air.down('two', { x: 500, y: 600 });
  assert.equal(air.strings.length, 1);
});

test('what was there comes back after undo', () => {
  const { air } = setup();
  air.harp(1280, 720);
  const before = air.save();
  air.clear();
  air.load(before);
  assert.deepEqual(air.save(), before);
});

test('a crossing plays once; a miss, a slow drift and a new hand do not', () => {
  const { air, log } = setup();
  air.add({ x: 500, y: 100 }, { x: 500, y: 500 });
  const plays = () => log.filter((e) => e.type === 'play').length;
  air.path({ x: 480, y: 600 }, { x: 520, y: 600 }, 33, 0);
  air.path({ x: 498, y: 300 }, { x: 502, y: 300 }, 33, 100);
  assert.equal(plays(), 0);
  air.path({ x: 480, y: 200 }, { x: 500, y: 200 }, 33, 200);
  air.path({ x: 500, y: 200 }, { x: 540, y: 200 }, 33, 233);
  assert.equal(plays(), 1);
  assert.ok(Math.abs(log.at(-1).along - 0.25) < 0.01);
  air.track([hand(300, 300, 1)], 1000);
  air.track([hand(700, 300, 1)], 1033); // 400 px in one frame: another hand
  assert.equal(plays(), 1);
});

test('a strum sounds its strings in order', () => {
  const { air, log } = setup();
  for (const x of [540, 500, 520]) air.add({ x, y: 100 }, { x, y: 500 });
  air.path({ x: 490, y: 300 }, { x: 550, y: 300 }, 30, 0);
  assert.deepEqual(log.map((e) => e.string.a.x), [500, 520, 540]);
  assert.ok(log[0].delay === 0 && Math.abs(log[2].delay - 0.02) < 1e-6);
});

test('the harp fits any window shape', () => {
  for (const [w, h] of [[1280, 720], [1280, 500], [590, 1280]]) {
    const { air } = setup();
    air.harp(w, h);
    assert.ok(air.strings.length >= 10);
    for (const s of air.strings) assert.ok(s.b.y < h * 0.9 && s.a.x > 0 && s.a.x < w);
  }
});

// Repeatable noise, so a failing run can be repeated.
function seeded(seed) {
  return () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32;
}

function strength(samples, freq, sr) {
  let re = 0, im = 0;
  for (let i = 0; i < samples.length; i++) {
    const w = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / samples.length);
    re += w * samples[i] * Math.cos(2 * Math.PI * freq * i / sr);
    im += w * samples[i] * Math.sin(2 * Math.PI * freq * i / sr);
  }
  return Math.hypot(re, im);
}

test('plucks are in tune within 3 cents at C2, C4 and G6', () => {
  for (const sr of [44100, 48000]) {
    for (const index of [0, 10, 23]) {
      const { freq } = noteFor(lengthFor(index));
      const { samples, rate } = pluck(freq, 0.7, 0.3, sr, seeded(7));
      const part = samples.subarray(0, sr);
      let best = { cents: 0, s: 0 };
      for (let cents = -40; cents <= 40; cents++) {
        const s = strength(part, freq * 2 ** (cents / 1200) / rate, sr);
        if (s > best.s) best = { cents, s };
      }
      assert.ok(Math.abs(best.cents) <= 3, `${freq.toFixed(1)} Hz at ${sr}: ${best.cents} cents`);
    }
  }
});

test('a harder pluck is brighter, every pluck fades and stays in range', () => {
  const { freq } = noteFor(lengthFor(10));
  const bright = (force) => {
    const { samples } = pluck(freq, force, 0.3, 48000, seeded(3));
    let hf = 0, all = 0;
    for (let i = 1; i < 9600; i++) { hf += (samples[i] - samples[i - 1]) ** 2; all += samples[i] ** 2; }
    assert.ok(samples.every((v) => Math.abs(v) <= 1.0001));
    assert.ok(Math.abs(samples.at(-1)) < 0.01);
    return hf / all;
  };
  assert.ok(bright(1) > bright(0) * 1.5);
});

test('fingers of one hand that follow each other play a string once, the way back plays again', () => {
  const { air, log } = setup();
  air.add({ x: 500, y: 100 }, { x: 500, y: 500 });
  const strokes = new WeakMap();
  const fingers = Array.from({ length: 4 }, () => new WeakMap());
  const pass = (finger, from, to, t) => air.path({ x: from, y: 300 }, { x: to, y: 300 }, 33, t, { marks: fingers[finger], strokes });
  const plays = () => log.filter((e) => e.type === 'play').length;
  fingers.forEach((_, i) => pass(i, 460, 540, 1000 + i * 120));
  assert.equal(plays(), 1);
  fingers.forEach((_, i) => { pass(i, 545, 540, 1600 + i * 120); pass(i, 540, 460, 1633 + i * 120); });
  assert.equal(plays(), 2);
});

test('a hand that pinches by accident leaves no tiny string', () => {
  const { air, types } = setup();
  const more = { hand: { palm: 100 }, t: 0 };
  air.mine.down('hand', { x: 300, y: 300 }, more);
  air.mine.move('hand', { x: 420, y: 300 }, { t: 60 });
  assert.equal(air.strings.length, 0, 'not at once');
  air.mine.move('hand', { x: 370, y: 300 }, { t: 200 });
  assert.equal(air.strings.length, 1);
  air.mine.up('hand', { x: 370, y: 300 }, { t: 300 });
  assert.equal(air.strings.length, 0);
  air.mine.down('hand', { x: 300, y: 300 }, { ...more, t: 1000 });
  air.mine.move('hand', { x: 420, y: 300 }, { t: 1300 });
  air.mine.up('hand', { x: 420, y: 300 }, { t: 1400 });
  assert.equal(air.strings.length, 1);
  assert.equal(types().at(-1), 'let-go');
});
