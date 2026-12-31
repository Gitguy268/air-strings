// Says for every picture of your own video whether you pinched in it, for prepare-touch.py. All on this computer.
//   node scripts/label-touch.js HANDS.json SEEN.json OUT.json
// HANDS.json comes from record.html; SEEN.json is { times: ms of every picture, hands: [[{ side, points: [[x, y]] }]] }.
'use strict';
const fs = require('node:fs');
const { label, secondFrom } = require('../tests/recordings.js');

const [recording, seenAt, out] = process.argv.slice(2);
const rec = JSON.parse(fs.readFileSync(recording));
const seen = JSON.parse(fs.readFileSync(seenAt));
const nearest = (t) => seen.times.reduce((best, v, i) => (Math.abs(v - t) < Math.abs(seen.times[best] - t) ? i : best), 0);

// The clock of the video against that of the points: where both have the one hand in the same place.
const offs = rec.parts.flatMap((part) => {
  let best = [Infinity, 0];
  const some = part.frames.filter((f) => f.hands.length === 1).filter((_, i, all) => i % Math.ceil(all.length / 60) === 0);
  for (let shift = -200; shift <= 200; shift += 8) {
    let [sum, n] = [0, 0];
    for (const { t, hands: [{ points }] } of some) {
      const there = seen.hands[nearest(t + part.began - rec.film + shift)];
      if (there.length !== 1) continue;
      n++;
      for (let i = 0; i < 21; i++) sum += Math.hypot(points[i * 2] / 1e4 - there[0].points[i][0], points[i * 2 + 1] / 1e4 - there[0].points[i][1]);
    }
    if (n > 20 && sum / n < best[0]) best = [sum / n, shift];
  }
  return best[0] < Infinity ? [best[1]] : [];
}).sort((a, b) => a - b);
const off = offs[offs.length >> 1];

// touch: 1, 0 or -1 for unknown, for every hand of every picture; judge: this half is kept for judging.
const touch = seen.hands.map((hands) => hands.map(() => -1));
const judge = seen.hands.map(() => 0);
const { width, height } = rec.camera;
for (const part of rec.parts) {
  const start = part.began - rec.film + off;
  const at = seen.times.flatMap((t, i) => (t - start >= 0 && t - start <= part.ms ? [i] : []));
  const frames = at.map((i) => ({ t: seen.times[i] - start, late: 0, hands: seen.hands[i].map(({ side, points }) => ({ side, points: points.map(([x, y]) => ({ x: (1 - x) * width, y: y * height })) })) }));
  const from = secondFrom(part);
  if (part.id === 'flick' || part.id === 'drum') at.forEach((i) => { judge[i] = 1; });
  else {
    const known = label(part, frames);
    // The tracker misses some pinches. Around a tone where it saw none, nobody knows what the fingers did.
    for (const cue of (part.cues ?? []).filter((c) => c.want === 'pinch')) {
      const open = part.cues.find((c) => c.want === 'open' && c.t > cue.t).t;
      const around = known.filter((_, f) => frames[f].t > cue.t - 700 && frames[f].t < open + 300);
      const need = part.id === 'both' ? 2 : 1;
      if (!around.some((list) => list.filter((v) => v === 1).length >= need)) around.forEach((list) => list.forEach((v, i) => { if (!v) list[i] = null; }));
    }
    known.forEach((list, f) => { touch[at[f]] = list.map((v) => v ?? -1); judge[at[f]] = Number(frames[f].t >= from); });
  }
}
fs.writeFileSync(out, JSON.stringify({ touch, judge }));
const count = (v) => touch.flat().filter((x) => x === v).length;
console.log(`clock ${off} ms, ${count(1)} hands that pinch, ${count(0)} that do not, ${count(-1)} unknown`);
