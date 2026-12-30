// Reads the recordings made with record.html, for the replay test and for training.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createFit, palmOf } = require('../pointer.js');

const folder = process.env.RECORDINGS ?? path.join(__dirname, '../recordings');
// Not flick: people pluck by closing thumb and finger on the string, so that part is judged by what the string does.
const QUIET = ['rest', 'talk', 'wave', 'reach', 'swing'];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// The first recorder saved every camera picture two or three times, each one a little later. Only the first counts.
const once = (parts) => parts.map((part) => ({ ...part, frames: part.frames.filter((f, i, all) => !i || part.frames.length < 45 * part.ms / 1000 || f.late < all[i - 1].late) }));

function read() {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter((f) => f.endsWith('.json') && !f.startsWith('.'))
    .map((name) => ({ name, parts: once(JSON.parse(fs.readFileSync(path.join(folder, name))).parts) }));
}

const handsOf = (part, frame) => frame.hands.map(({ side, points }) => ({
  side,
  points: Array.from({ length: 21 }, (_, i) => ({
    x: part.box.x + (1 - points[i * 2] / 1e4) * part.box.w, y: part.box.y + points[i * 2 + 1] / 1e4 * part.box.h,
  })),
}));

// The practice round: three pinches at the start of the recording.
function learn(parts) {
  const first = parts.find((p) => p.id === 'right');
  const step = createFit();
  for (const frame of first.frames) {
    const [hand] = handsOf(first, frame);
    const { fit } = hand ? step(dist(hand.points[4], hand.points[8]) / palmOf(hand.points)) : {};
    if (fit) return fit;
  }
  return undefined;
}

// Training stops here in every part; what comes after is only for judging. The window of a tone starts 350 ms early.
function secondFrom(part) {
  const cues = (part.cues ?? []).filter((c) => c.want === 'pinch');
  return cues.length ? cues[Math.ceil(cues.length / 2)].t - 500 : part.ms / 2;
}

module.exports = { QUIET, read, handsOf, learn, secondFrom };
