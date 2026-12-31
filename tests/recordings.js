// Reads the recordings made with record.html, for the replay test and for training.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { createFit, createHands, palmOf } = require('../pointer.js');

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
const handsOf = ({ box }, frame) => frame.hands.map(({ side, points, shape, touch }) => {
  const placed = (list) => Array.from({ length: 21 }, (_, i) => ({ x: box.x + (1 - list[i * 2] / 1e4) * box.w, y: box.y + list[i * 2 + 1] / 1e4 * box.h }));
  // TOUCH picks one of the networks that a replay ran side by side.
  return { side, touch: Array.isArray(touch) ? touch[process.env.TOUCH ?? 0] : touch, points: placed(points), shape: shape && { t: shape.t, points: placed(shape.points) } };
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

// The pictures of every hand in order, paired the way the page does it.
function tracks(frames) {
  const hands = createHands({ to: { down() {}, move() {}, up() {} } });
  const found = new Map();
  frames.forEach((frame, f) => {
    hands.track(frame.hands, frame.t, frame.late);
    for (const { id, raw } of hands.list) {
      const h = frame.hands.findIndex((x) => x.points === raw);
      if (h < 0) continue;
      const palm = palmOf(raw);
      if (!found.has(id)) found.set(id, []);
      found.get(id).push({ f, h, t: frame.t, points: raw, palm, gap: dist(raw[4], raw[8]) / palm });
    }
  });
  return [...found.values()];
}

// A tone says that you pinched, but not exactly when. So a pinch is where the fingers were closest around a tone.
// Pictures that could be either are left out (null).
function label(part, frames) {
  const labels = frames.map((f) => f.hands.map(() => (QUIET.includes(part.id) ? 0 : null)));
  if (QUIET.includes(part.id)) return labels;
  const cues = part.cues.filter((c) => c.want === 'pinch').map((c) => ({ t: c.t, open: part.cues.find((o) => o.want === 'open' && o.t > c.t).t }));
  for (const track of tracks(frames)) {
    const open = Math.min(1.2, track.map((e) => e.gap).sort((a, b) => a - b)[Math.floor(track.length * 0.6)]);
    for (const e of track) if (e.gap > 0.62 * open) labels[e.f][e.h] = 0;
    for (const cue of cues) {
      const around = track.filter((e) => e.t > cue.t - 450 && e.t < cue.open + 300);
      const low = Math.min(...around.map((e) => e.gap));
      if (low > 0.45 * open) continue; // no pinch after this tone
      const closed = around.filter((e) => e.gap < low + 0.22 * (open - low));
      closed.forEach((e, i) => {
        labels[e.f][e.h] = 1;
        const last = closed[i - 1];
        if (!last || (part.id !== 'drag' && e.t - last.t >= 200)) return;
        for (const m of around) if (m.t > last.t && m.t < e.t) labels[m.f][m.h] = 1;
      });
    }
  }
  return labels;
}

module.exports = { QUIET, read, handsOf, learn, secondFrom, tracks, label };
