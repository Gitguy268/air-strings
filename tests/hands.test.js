// Scripted hands with the trembling, dropouts and delay of a real tracker, and known right answers.
// Compare with an older version: AIR_STRINGS=/path/to/old/strings.js OLD=1 node --test tests/hands.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { createAir } = require(process.env.AIR_STRINGS ?? '../strings.js');

const FRAME = 1000 / 30;
const DELAY = 35;

function seeded(seed) {
  return () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32;
}

// An upright hand. x, y is the index fingertip. Trembling is what MediaPipe shows on a real clip, 1.5% of the palm.
function hand(random, { x, y, palm = 100, gap = 1, curl = [], side = 'Right', noise = 0.015, narrow = 1 }) {
  const flat = {
    0: [0, 0], 1: [-0.35, -0.2], 2: [-0.55, -0.45], 3: [-0.6, -0.7],
    5: [-0.28, -0.95], 9: [0, -1], 13: [0.22, -0.93], 17: [0.42, -0.8],
  };
  [[5, 0.92], [9, 1], [13, 0.92], [17, 0.75]].forEach(([base, long], f) => {
    const [bx, by] = flat[base];
    const bent = curl.includes(base + 3);
    [0.45, 0.7, 0.9].forEach((u, k) => { flat[base + 1 + k] = [bx, by + (bent ? [-0.3, 0.05, 0.35][k] : -u * long)]; });
  });
  flat[4] = curl.includes(4) ? [-0.1, -0.75] : [flat[8][0] - gap, flat[8][1]];
  const shake = () => (random() + random() + random() - 1.5) * 2 * noise * palm;
  const [ox, oy] = flat[8];
  const points = Array.from({ length: 21 }, (_, i) => ({
    x: x + (flat[i][0] - ox) * palm * narrow + shake(), y: y + (flat[i][1] - oy) * palm + shake(),
  }));
  return { points, side };
}

function stage(seed) {
  const log = [];
  const random = seeded(seed);
  const air = createAir((e) => log.push({ ...e, at: stage.now }));
  const old = process.env.OLD;
  return {
    air, log, random,
    count: (type) => log.filter((e) => e.type === type).length,
    show(found, t) {
      stage.now = t + DELAY;
      air.track(old ? found.map((f) => f.points) : found, t, DELAY);
    },
  };
}

test('a held string survives trembling, bad frames, short blackouts and a turned hand', (c) => {
  let drops = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = stage(seed);
    const string = s.air.add({ x: 200, y: 300 }, { x: 600, y: 300 });
    s.show([hand(s.random, { x: 625, y: 300, gap: 1 })], 0);
    for (let i = 1; i <= 90; i++) {
      const lost = (i > 40 && i < 50) || s.random() < 0.02;
      const bad = s.random() < 0.04 ? 0.5 : 0.12;
      const narrow = i > 60 ? 0.45 : 1;
      const x = 600 + 100 * Math.sin(i / 15);
      if (!lost) s.show([hand(s.random, { x: x + 6, y: 300, gap: bad, narrow })], i * FRAME);
      else s.show([], i * FRAME);
    }
    drops += s.count('let-go');
    if (!process.env.OLD) assert.ok(Math.abs(string.b.x - (600 + 100 * Math.sin(6))) < 25, `held end at ${string.b.x}`);
  }
  c.diagnostic(`dropped ${drops} times in 40 runs of 3 s`);
  assert.equal(drops, 0);
});

test('every flick plays once, near and far from the camera', (c) => {
  let missed = 0, extra = 0, late = 0, plays = 0, flicks = 0;
  for (const palm of [55, 100, 220]) {
    for (let seed = 1; seed <= 40; seed++) {
      const s = stage(seed);
      s.air.add({ x: 640, y: 100 }, { x: 640, y: 1100 });
      const speed = 4 + 14 * s.random(); // palms per second
      const phase = s.random() * FRAME;
      const reach = 1.4 * palm;
      const curl = [12, 16, 20, 4]; // the other fingers are folded, as when one finger plucks
      let crossed = 0;
      for (let i = 0; i < 40; i++) {
        const t = i * FRAME;
        const travel = Math.min(Math.max(0, (t - 300 - phase) / 1000 * speed * palm), reach);
        if (travel > reach / 2 && !crossed) crossed = 300 + phase + reach / 2 / (speed * palm) * 1000;
        s.show([hand(s.random, { x: 640 - reach / 2 + travel, y: 500, palm, curl, gap: 0.8 })], t);
      }
      flicks++;
      const mine = s.log.filter((e) => e.type === 'play');
      if (!mine.length) missed++;
      else { extra += mine.length - 1; late += Math.min(...mine.map((e) => Math.abs(e.at - crossed))); plays++; }
    }
  }
  c.diagnostic(`${flicks} flicks: ${missed} missed, ${extra} extra, ${(late / plays).toFixed(0)} ms from crossing the string to the note`);
  assert.equal(missed, 0);
  assert.ok(extra <= flicks * 0.02);
  assert.ok(late / plays < 45);
});

test('nothing sounds without a flick', (c) => {
  const wrong = { rest: 0, drift: 0, fist: 0, reach: 0, open: 0 };
  for (let seed = 1; seed <= 40; seed++) {
    const run = (name, pose, frames = 40) => {
      const s = stage(seed);
      s.air.add({ x: 640, y: 100 }, { x: 640, y: 900 });
      for (let i = 0; i < frames; i++) s.show([hand(s.random, pose(i, s.random))], i * FRAME);
      wrong[name] += s.count('play');
    };
    // A finger resting on the string with a small wobble, close to the camera.
    run('rest', (i, r) => ({ x: 640 + 6 * Math.sin(i * 1.9), y: 500, palm: 220, curl: [12, 16, 20, 4] }));
    run('drift', (i) => ({ x: 560 + i * 4, y: 500, palm: 220, curl: [12, 16, 20, 4] }));
    // A fist carried across.
    run('fist', (i) => ({ x: 400 + i * 14, y: 500, palm: 100, curl: [4, 8, 12, 16, 20] }));
    // Reaching over the string to take hold of it: the index comes in fast while the pinch closes.
    run('reach', (i) => ({ x: 640 + 35 * Math.max(-0.35, 1 - i / 5), y: 500, curl: [12, 16, 20], gap: Math.max(0.12, 1.3 - i * 0.2) }), 12);
    // Letting go again and moving off.
    run('open', (i) => ({ x: 655 + (i > 11 ? -Math.min(60, (i - 11) * 20) : 0), y: 500, curl: [12, 16, 20], gap: i < 10 ? 0.12 : 1 }), 15);
  }
  c.diagnostic(`unwanted notes in 40 runs each: ${JSON.stringify(wrong)}`);
  assert.equal(wrong.rest + wrong.fist, 0);
  assert.ok(wrong.drift <= 2);
  // `open` plays the string once on purpose when its middle was pulled and let go.
  assert.ok(wrong.open <= 40);
  assert.ok(wrong.reach <= 2);
});

test('a still fingertip hardly trembles and a fast one hardly lags', (c) => {
  if (process.env.OLD) return c.skip('1.0 has no filter');
  const s = stage(3);
  const spread = (v) => { const m = v.reduce((a, b) => a + b) / v.length; return Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length); };
  const raw = [], calm = [];
  for (let i = 0; i < 120; i++) {
    const h = hand(s.random, { x: 640, y: 500 });
    s.show([h], i * FRAME);
    if (i > 30) { raw.push(h.points[8].x); calm.push(s.air.hands[0].steady[8].x); }
  }
  let lag = 0;
  for (let i = 0; i < 12; i++) {
    const x = 640 + i * 50; // 1500 px/s
    s.show([hand(s.random, { x, y: 500, noise: 0 })], (120 + i) * FRAME);
    lag = (x - s.air.hands[0].steady[8].x) / 1500 * 1000;
  }
  c.diagnostic(`tremble ${spread(raw).toFixed(2)} px → ${spread(calm).toFixed(2)} px, lag at full speed ${lag.toFixed(1)} ms`);
  assert.ok(spread(calm) < spread(raw) * 0.6);
  assert.ok(lag < 6);
});

test('two hands that pass each other keep their strings', () => {
  const s = stage(5);
  const left = (i) => hand(s.random, { x: 400 + i * 30, y: 300, gap: 0.1, side: 'Left' });
  const right = (i) => hand(s.random, { x: 800 - i * 30, y: 380, gap: 0.1, side: 'Right' });
  s.show([left(0), right(0)], 0);
  const [a, b] = s.air.hands.map((h) => h.id);
  // MediaPipe may list the hands in either order.
  for (let i = 1; i < 14; i++) s.show(i % 2 ? [right(i), left(i)] : [left(i), right(i)], i * FRAME);
  const now = Object.fromEntries(s.air.hands.map((h) => [h.id, h]));
  assert.equal(s.air.hands.length, 2);
  if (process.env.OLD) return;
  assert.equal(now[a].side, 'Left');
  assert.ok(now[a].raw[8].x > now[b].raw[8].x);
});

test('a bow sounds while it moves through the string and stops after it', () => {
  if (process.env.OLD) return;
  const s = stage(1);
  s.air.setBowed(true);
  s.air.add({ x: 640, y: 100 }, { x: 640, y: 900 });
  for (let i = 0; i < 40; i++) {
    s.show([hand(s.random, { x: 560 + i * 5, y: 500, curl: [12, 16, 20, 4] })], i * FRAME);
    s.air.glide(i * FRAME);
  }
  assert.ok(s.count('bow') > 6);
  assert.equal(s.count('bow-end'), 1);
  assert.equal(s.count('play'), 0);
});
