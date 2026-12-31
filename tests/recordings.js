// Reads the recordings made with record.html, for the replay test and for training.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createFit, palmOf } = require('../pointer.js');

const folder = process.env.RECORDINGS ?? path.join(__dirname, '../recordings');
// Not flick: people pluck by closing thumb and finger on the string, so that part is judged by what the string does.
// Not drum: people hold a stick that is not there.
const QUIET = ['rest', 'talk', 'wave', 'flat', 'reach', 'swing'];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// The first recorder saved every camera picture two or three times, each one a little later. Only the first counts.
const once = (parts) => parts.map((part) => ({ ...part, frames: part.frames.filter((f, i, all) => !i || part.frames.length < 45 * part.ms / 1000 || f.late < all[i - 1].late) }));

function read() {
  if (!fs.existsSync(folder)) return [];
  return fs.readdirSync(folder).filter((f) => f.endsWith('.json') && !f.startsWith('.'))
    .map((name) => {
      const { film, parts } = JSON.parse(fs.readFileSync(path.join(folder, name)));
      return { name, parts: film === undefined ? once(parts) : parts };
    });
}

// `shape` is there with fast tracking only: MediaPipe's own answer, which decides the pinch.
const handsOf = ({ box }, frame) => frame.hands.map(({ side, points, shape }) => {
  const placed = (list) => Array.from({ length: 21 }, (_, i) => ({ x: box.x + (1 - list[i * 2] / 1e4) * box.w, y: box.y + list[i * 2 + 1] / 1e4 * box.h }));
  return { side, points: placed(points), shape: shape && { t: shape.t, points: placed(shape.points) } };
});

// The practice round: three pinches at the start of the recording.
function learn(parts) {
  const first = parts.find((p) => p.id === 'right');
  const step = createFit();
  for (const frame of first.frames) {
    const [hand] = handsOf(first, frame);
    const points = hand && (hand.shape ?? hand).points; // as practice.js does
    const { fit } = hand ? step(dist(points[4], points[8]) / palmOf(points)) : {};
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
