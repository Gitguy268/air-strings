// Plays the recordings made with record.html through the hand logic and counts what goes right.
// Without files in recordings/ there is nothing to test. RECORDINGS=/some/folder looks elsewhere.
// Compare with 3.0: AIR_STRINGS=/path/to/3.0/strings.js. Tune with HALF=first; the targets are judged on the second half.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createAir } = require(process.env.AIR_STRINGS ?? '../strings.js');
const { createFit, palmOf } = require('../pointer.js');

const folder = process.env.RECORDINGS ?? path.join(__dirname, '../recordings');
const files = fs.existsSync(folder) ? fs.readdirSync(folder).filter((f) => f.endsWith('.json') && !f.startsWith('.')) : [];
const second = process.env.HALF !== 'first';
const QUIET = ['rest', 'talk', 'wave', 'reach', 'flick', 'swing'];
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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
  return null;
}

function replay(part, fit) {
  const log = [];
  let t = 0;
  const air = createAir((e) => { if (e.type === 'pinch' || e.type === 'unpinch') log.push({ type: e.type, id: e.hand.id, t, point: { ...e.hand.point } }); });
  air.setFit?.(fit);
  // What a pinch really takes, and when it lets go: 4.0 may see a pinch and rightly ignore it.
  air.setTaker?.({
    down: (id, point, { aim, reach }) => log.push({ type: 'down', id, t, aim, reach }), move() {}, up: (id) => log.push({ type: 'up', id, t }),
  });
  for (const frame of part.frames) { ({ t } = frame); air.track(handsOf(part, frame), t, frame.late); }
  if (air.setTaker) return log;
  return log.flatMap((e) => [e, { ...e, type: e.type === 'pinch' ? 'down' : 'up', aim: e.point, reach: 44 }]);
}

function score(recording) {
  const fit = learn(recording.parts);
  const sum = { cues: 0, seen: 0, minutes: 0, wrong: 0, drags: 0, dropped: 0, aims: 0, right: 0 };
  const missed = {};
  for (const part of recording.parts) {
    const log = replay(part, fit);
    const downs = log.filter((e) => e.type === 'down');
    const mine = (i, n) => (second ? i >= n / 2 : i < n / 2);
    if (QUIET.includes(part.id)) {
      const half = part.ms / 2;
      const count = downs.filter((e) => e.t < part.ms && (second ? e.t >= half : e.t < half)).length;
      sum.minutes += half / 60000;
      sum.wrong += count;
      if (count) missed[part.id] = count;
      continue;
    }
    const pairs = part.cues.filter((c) => c.want === 'pinch').map((c) => ({ ...c, open: part.cues.find((o) => o.want === 'open' && o.t > c.t) }));
    pairs.forEach((cue, i) => {
      if (!mine(i, pairs.length)) return;
      const need = part.id === 'both' ? 2 : 1;
      // People are a little early or late with a tone.
      const hits = downs.filter((e) => e.t > cue.t - 350 && e.t < cue.open.t + 250);
      const seen = Math.min(need, new Set(hits.map((e) => e.id)).size);
      sum.cues += need;
      sum.seen += seen;
      if (seen < need) missed[part.id] = (missed[part.id] ?? 0) + need - seen;
      if (!hits.length) return;
      if (part.id === 'aim' || part.id === 'drag') { sum.aims++; if (dist(hits[0].aim, cue) < Math.max(hits[0].reach, 44) + 24) sum.right++; }
      if (part.id === 'drag') { sum.drags++; if (log.some((e) => e.type === 'up' && e.id === hits[0].id && e.t > hits[0].t && e.t < cue.open.t - 350)) sum.dropped++; }
    });
  }
  return { ...sum, missed, fit };
}

test('recorded hands', { skip: files.length ? false : 'no recordings' }, async (c) => {
  for (const file of files) {
    await c.test(file, (d) => {
      const s = score(JSON.parse(fs.readFileSync(path.join(folder, file))));
      const share = (a, b) => `${a} of ${b}`;
      d.diagnostic(`pinches on cue ${share(s.seen, s.cues)}; pinches without one ${(s.wrong / s.minutes).toFixed(1)} per minute; drags dropped ${share(s.dropped, s.drags)}; right spot ${share(s.right, s.aims)}`);
      d.diagnostic(`where it went wrong ${JSON.stringify(s.missed)}, learned ${JSON.stringify(s.fit)}`);
      if (process.env.AIR_STRINGS || !second) return;
      assert.ok(s.seen >= 0.98 * s.cues);
      assert.ok(s.wrong <= s.minutes);
      assert.equal(s.dropped, 0);
      assert.ok(s.right >= 0.95 * s.aims);
    });
  }
});
