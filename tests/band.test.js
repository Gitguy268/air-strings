const test = require('node:test');
const assert = require('node:assert/strict');
const { AROUND, STYLES, BAR, chordOn, tempoOf, createClock, createLoop, band, bassNote } = require('../band.js');
const { SCALES, noteAt } = require('../strings.js');
const { seeded } = require('./hand.js');

test('every chord on every string stays in its scale and has no sour fifth', () => {
  for (const [scale, steps] of Object.entries(SCALES)) {
    assert.ok(steps.every((s) => AROUND[scale].includes(s)), scale);
    for (let i = 0; i < 24; i++) {
      const { midi } = noteAt(i, scale);
      const notes = chordOn(midi, scale);
      assert.equal(notes.length, 4);
      assert.equal(notes[0] % 12, midi % 12);
      for (const [k, n] of notes.entries()) {
        assert.ok(AROUND[scale].includes(n % 12), `${scale} ${midi}: ${notes}`);
        assert.ok(!k || n > notes[k - 1], `${notes} goes up`);
        for (const m of notes) assert.notEqual(Math.abs(n - m) % 12, 6, `${scale} ${midi}: ${notes} has a tritone`);
      }
    }
  }
});

test('finds the tempo of somebody who plays a little unevenly, and says when there is none', () => {
  const random = seeded(4);
  for (const bpm of [72, 96, 120, 144]) {
    const times = Array.from({ length: 10 }, (_, i) => 3 + i * 60 / bpm + (random() - 0.5) * 0.06);
    const found = tempoOf(times);
    assert.ok(found.sure > 0.8, `${bpm}: ${found.sure}`);
    assert.ok([0.5, 1, 2].some((k) => Math.abs(found.bpm / bpm - k) < 0.02 * k), `${bpm}: ${found.bpm}`);
  }
  let t = 0;
  assert.ok(tempoOf(Array.from({ length: 12 }, () => (t += 0.15 + random() * 1.3))).sure < 0.75);
  assert.equal(tempoOf([1, 2]).sure, 0);
});

test('a new tempo goes on from the same beat', () => {
  const clock = createClock(120);
  clock.start(10);
  assert.equal(clock.beat(12), 4);
  clock.setTempo(60, 12);
  assert.equal(clock.beat(12), 4);
  assert.equal(clock.beat(14), 6);
  assert.equal(clock.time(6), 14);
});

const beats = (loop, from, to) => loop.due(from, to).map((e) => [Number(e.at.toFixed(2)), e.n]).sort((a, b) => a[0] - b[0]);

test('a loop is whole bars, starts on the bar of its first note and pulls notes to the beat', () => {
  const loop = createLoop();
  loop.hear({ at: 1, n: 'too early' });
  assert.equal(loop.press(2.9), 'first');
  // Just before the bar at 4, on 5.1 and on 6; pressed a little after the end of the bar.
  loop.hear({ at: 3.95, n: 'a' }); loop.hear({ at: 5.1, n: 'b' }); loop.hear({ at: 6, n: 'c' });
  assert.deepEqual(loop.due(0, 100), []);
  assert.equal(loop.press(8.4), 'play');
  assert.equal(loop.length, BAR);
  const [a, b, c] = beats(loop, 7.9, 11.9);
  assert.ok(Math.abs(a[0] - 8) < 0.02 && a[1] === 'a', String(a));
  assert.ok(Math.abs(b[0] - 9) < 0.02 && b[1] === 'b', String(b));
  assert.deepEqual(c, [10, 'c']);
  // However the time is cut up, every note comes once.
  let count = 0;
  for (let t = 20; t < 60; t += 0.13) count += loop.due(t, Math.min(60, t + 0.13)).length;
  assert.equal(count, 30);
});

test('layers go on top, undo takes off the last one and then the loop', () => {
  const loop = createLoop();
  loop.press(0); loop.hear({ at: 0, n: 'a' }); loop.press(8);
  assert.equal(loop.length, 8);
  loop.press(9); loop.hear({ at: 18, n: 'b' }); assert.equal(loop.press(20), 'play');
  assert.deepEqual(beats(loop, 24, 32), [[24, 'a'], [26, 'b']]);
  loop.press(24); loop.press(30); // nothing played
  assert.equal(loop.layers, 2);
  loop.undo();
  assert.deepEqual(beats(loop, 24, 32), [[24, 'a']]);
  loop.undo();
  assert.equal(loop.state, 'empty');
  assert.deepEqual(loop.due(0, 100), []);
});

test('the band plays every step once, with sounds that exist', () => {
  const fs = require('node:fs');
  for (const [name, style] of Object.entries(STYLES)) {
    for (const line of [...Object.values(style.drums), ...Object.values(style.fill), style.bass]) assert.equal(line.length, 16, name);
    const whole = band(name, 0, 32);
    const pieces = [];
    for (let i = 0; i < 320; i++) pieces.push(...band(name, i / 10, (i + 1) / 10));
    assert.equal(pieces.length, whole.length, name);
    for (const e of whole) if (e.drum) assert.ok(fs.existsSync(`${__dirname}/../drums/${e.drum}.m4a`), e.drum);
    assert.ok(whole.some((e) => e.bass !== undefined));
  }
});

test('the bass keeps the root in its own octave', () => {
  for (let midi = 24; midi < 100; midi++) {
    for (const tone of [0, 7, 12]) {
      const n = bassNote(midi, tone);
      assert.ok(n >= 33 && n <= 56 && (n - midi - tone) % 12 === 0, `${midi} + ${tone}: ${n}`);
    }
  }
});
