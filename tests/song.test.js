const test = require('node:test');
const assert = require('node:assert/strict');
const { RATE, engine, fill, createSong } = require('../song.js');
const { picture, plainBeats, netBeats } = engine(RATE);

const steps = (from, gap, n) => Array.from({ length: n }, (_, i) => from + i * gap);

test('finds the beat of a drum at 96 and at 132 a minute', () => {
  for (const bpm of [96, 132]) {
    const gap = 60 / bpm;
    const samples = new Float32Array(RATE * 20);
    for (const t of steps(0.3, gap, Math.floor(19 / gap))) for (let i = 0; i < 2000; i++) samples[Math.round(t * RATE) + i] += Math.sin(i * 0.4) * Math.exp(-i / 300);
    const beats = plainBeats(picture(samples)).filter((t) => t > 2 && t < 18);
    const off = beats.map((t) => Math.abs(((t - 0.3) / gap + 0.5) % 1 - 0.5) * gap);
    assert.ok(Math.max(...off) < 0.04, `${bpm}: off by ${Math.max(...off)}`);
    assert.ok(Math.abs(beats.length - 16 / gap) <= 2);
  }
});

test('the network hears a long song in pieces that join up', async () => {
  const frames = 4000;
  const data = new Float32Array(frames * 128);
  for (let f = 10; f < frames; f += 25) data[f * 128] = 1;
  const run = async (part) => Float32Array.from({ length: 3000 }, (_, i) => (part[(i >> 1) * 128] && i % 2 === 0 ? 5 : -5));
  const { beats, bars } = await netBeats({ data, frames }, run);
  assert.deepEqual(beats, steps(10, 25, 160).map((f) => f / 50));
  assert.deepEqual(bars, []);
});

test('beats go on where none were found', () => {
  const beats = fill([2, 2.5, 3, 5, 5.5], 8);
  assert.deepEqual(beats, steps(0, 0.5, 16));
  assert.ok(fill([], 10).length >= 19);
});

// Plays flicks at these times and returns when the song sounds, as [from, to] in the song and on the clock.
function play(flicks, seconds = 60) {
  const song = createSong(seconds);
  song.setBeats(steps(0, 0.5, seconds * 2), []);
  const pieces = [];
  for (const t of flicks) {
    const piece = song.flick(t);
    if (!piece) continue;
    if (piece.goOn) pieces.at(-1).end = piece.end;
    else { if (pieces.length) pieces.at(-1).end = Math.min(pieces.at(-1).end, t); pieces.push({ from: piece.from, at: t, end: piece.end }); }
  }
  return { song, pieces };
}

test('in time, the song runs on without a hole; stop and it stops', () => {
  const human = [0, 0.04, -0.05, 0.06, -0.03, 0.05, 0, -0.06, 0.03, 0.04];
  const { pieces } = play(human.map((off, i) => 10 + i * 0.5 + off));
  const last = pieces.at(-1);
  assert.ok(pieces.length <= 2, `${pieces.length} pieces`);
  assert.ok(last.end > 14.9 && last.end < 15.3, `ends at ${last.end}`);
});

test('a strum over many strings is one beat', () => {
  const { song, pieces } = play([10, 10.02, 10.04, 10.09, 11.5, 11.53]);
  assert.equal(pieces.length, 2);
  assert.ok(Math.abs(pieces[1].from - 0.5) < 0.02);
  assert.ok(Math.abs(song.share * 60 - 1) < 1e-9);
});

test('faster or slower than the song, every flick still plays the next beat', () => {
  for (const gap of [0.3, 0.9]) {
    const { pieces } = play(steps(10, gap, 8));
    assert.equal(pieces.length, 8);
    pieces.forEach((p, i) => assert.ok(Math.abs(p.from - i * 0.5) < 0.02));
  }
});

test('the song starts over at the end, and strings keep their own beats', () => {
  const { song } = play(steps(1, 2, 4), 2);
  assert.equal(song.share, 0);
  const own = createSong(60);
  own.setBeats(steps(0, 0.5, 120), steps(0, 2, 30));
  assert.deepEqual([0, 1, 5].map((i) => Math.round(own.own(i).from * 2)), [0, 1, 5]);
  assert.equal(own.movePart(4), 4);
  assert.equal(Math.round(own.own(1).from * 2), 5);
  assert.equal(own.own(1).from, own.own(1).from);
});
