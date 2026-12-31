// Plays the recordings made with record.html through the hand logic and counts what goes right.
// Without files in recordings/ there is nothing to test. RECORDINGS=/some/folder looks elsewhere.
// Compare with 3.0: AIR_STRINGS=/path/to/3.0/strings.js. Tune with HALF=first; the second half is for judging.
// HALF=all judges on whole recordings that nothing was trained or tuned on.
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAir } = require(process.env.AIR_STRINGS ?? '../strings.js');
const { QUIET, read, handsOf, learn } = require('./recordings.js');

const recordings = read();
const { HALF = 'second' } = process.env;
const mine = (at, whole) => HALF === 'all' || at >= whole / 2 === (HALF === 'second');
// The ring in record.html fills up to the tone, so people pinch before it: on the phone often half a second.
const EARLY = Number(process.env.EARLY ?? 700);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

// The flick part again with a real string where the line was: does it sound on each tone, and does it stay in place?
function flicks(part, fit) {
  const { box, view } = part;
  const x = view.width / 2;
  const plays = [];
  let t = 0;
  const air = createAir((e) => { if (e.type === 'play') plays.push(t); });
  air.setFit?.(fit);
  const string = air.add({ x, y: view.height * 0.2 }, { x, y: view.height * 0.8 });
  const before = JSON.stringify([string.a, string.b]);
  for (const frame of part.frames) { ({ t } = frame); air.track(handsOf({ ...part, box }, frame), t, frame.late); }
  air.forgetHands?.(t); // the recording may stop in the middle of a pull
  const cues = part.cues.filter((c, i, all) => mine(i, all.length));
  return {
    asked: cues.length, sounded: cues.filter((c) => plays.some((p) => p > c.t - 350 && p < c.t + 650)).length,
    same: air.strings.length === 1 && JSON.stringify([air.strings[0].a, air.strings[0].b]) === before,
  };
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

// Where the yellow dot was when you pinched: it sets off 250 ms after the tone, as in record.js.
function dotAt(cue, open, t) {
  const k = Math.min(1, Math.max(0, (t - cue.t - 250) / (open.t - cue.t - 600)));
  return { x: cue.x + (open.x - cue.x) * k, y: cue.y + (open.y - cue.y) * k };
}

function score(parts) {
  const fit = learn(parts);
  const sum = { cues: 0, seen: 0, minutes: 0, wrong: 0, drags: 0, dropped: 0, aims: 0, right: 0 };
  const missed = {};
  for (const part of parts) {
    if (part.id === 'flick') continue;
    const log = replay(part, fit);
    const downs = log.filter((e) => e.type === 'down');
    if (QUIET.includes(part.id)) {
      const count = downs.filter((e) => e.t < part.ms && mine(e.t, part.ms)).length;
      sum.minutes += part.ms / (HALF === 'all' ? 60000 : 120000);
      sum.wrong += count;
      if (count) missed[part.id] = count;
      continue;
    }
    const pairs = part.cues.filter((c) => c.want === 'pinch').map((c) => ({ ...c, open: part.cues.find((o) => o.want === 'open' && o.t > c.t) }));
    const used = new Set();
    pairs.forEach((cue, i) => {
      const need = part.id === 'both' ? 2 : 1;
      // Every pinch counts for one tone only.
      const hits = [];
      for (const e of downs) if (!used.has(e) && hits.length < need && e.t > cue.t - EARLY && e.t < cue.open.t + 250 && !hits.some((h) => h.id === e.id)) hits.push(e);
      hits.forEach((e) => used.add(e));
      if (!mine(i, pairs.length)) return;
      const seen = hits.length;
      sum.cues += need;
      sum.seen += seen;
      if (seen < need) missed[part.id] = (missed[part.id] ?? 0) + need - seen;
      if (!hits.length) return;
      // The first dot shows only 600 ms before its tone, too short to get there.
      if (i && (part.id === 'aim' || part.id === 'drag')) { sum.aims++; if (dist(hits[0].aim, dotAt(cue, cue.open, hits[0].t)) < Math.max(hits[0].reach, 44) + 24) sum.right++; }
      if (part.id === 'drag') { sum.drags++; if (log.some((e) => e.type === 'up' && e.id === hits[0].id && e.t > hits[0].t && e.t < cue.open.t - 350)) sum.dropped++; }
    });
  }
  return { ...sum, missed, fit, flick: flicks(parts.find((p) => p.id === 'flick'), fit) };
}

test('recorded hands', { skip: recordings.length ? false : 'no recordings' }, async (c) => {
  for (const { name, parts } of recordings) {
    await c.test(name, (d) => {
      const s = score(parts);
      const share = (a, b) => `${a} of ${b}`;
      d.diagnostic(`pinches on cue ${share(s.seen, s.cues)}; pinches without one ${(s.wrong / s.minutes).toFixed(1)} per minute; drags dropped ${share(s.dropped, s.drags)}; right spot ${share(s.right, s.aims)}; flicks that sound ${share(s.flick.sounded, s.flick.asked)}, string ${s.flick.same ? 'stays' : 'MOVED'}`);
      d.diagnostic(`where it went wrong ${JSON.stringify(s.missed)}, learned ${JSON.stringify(s.fit)}`);
      if (process.env.AIR_STRINGS || HALF !== 'second') return;
      // What 4.0 reaches, so that it cannot get worse unseen. The goals are 98%, 1 a minute, no drops and 95%.
      assert.ok(s.seen >= 0.96 * s.cues);
      assert.ok(s.wrong <= (name === 'phone-2.json' ? 7 : 5) * s.minutes);
      assert.ok(s.dropped <= 1);
      assert.ok(s.right >= 0.8 * s.aims);
      assert.ok(s.flick.same);
    });
  }
});
