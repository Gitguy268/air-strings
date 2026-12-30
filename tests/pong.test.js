// Table tennis: does the ball obey the rules of the sport, and can you play a match against the rival?
const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../pong-physics.js');
const { seeded } = require('./hand.js');
const { vec, ballAt, step, flight, racketHit, size } = P;

test('a ball dropped from 30 cm bounces about 23 cm high, as the rules ask of a table', () => {
  const b = ballAt(vec(0, P.TABLE_Y + 0.3 + P.R, 0.7));
  let [bounced, top] = [false, 0];
  for (let i = 0; i < 480; i++) {
    if (step(b, 1 / 480) === 'bounce') { if (bounced) break; bounced = true; }
    if (bounced) top = Math.max(top, b.p.y - P.TABLE_Y - P.R);
  }
  assert.ok(top > 0.225 && top < 0.245, `${(top * 100).toFixed(1)} cm`);
});

test('topspin dips, backspin floats, sidespin curves', () => {
  const land = (w) => flight(vec(0, 1.1, 1.5), vec(0, 2, -5.2), w).bounces[0];
  const flat = land(vec());
  assert.ok(land(vec(-120, 0, 0)).z > flat.z + 0.1, 'topspin comes down sooner');
  assert.ok(land(vec(60, 0, 0)).z < flat.z - 0.05, 'backspin flies further');
  assert.ok(Math.abs(land(vec(0, 200, 0)).x) > 0.05);
  // Brushing upwards over the ball gives topspin.
  assert.ok(racketHit(vec(0, 0, 4), vec(), vec(0, 0, -1), vec(0, 3, -2))[1].x < -50);
});

test('the net stops a low ball and lets a high one pass', () => {
  assert.ok(flight(vec(0, 0.85, 1), vec(0, 0.5, -8), vec()).net);
  const over = flight(vec(0, 1, 1), vec(0, 1.2, -4.5), vec());
  assert.ok(!over.net && over.bounces[0].z < 0);
});

test('the score follows the rules: two serves each, eleven points, two ahead', () => {
  const s = P.createScore();
  const servers = [];
  for (let i = 0; i < 24; i++) { servers.push(s.server()); s.add(i % 2 ? 1 : -1); }
  assert.deepEqual(servers.slice(0, 6), [1, 1, -1, -1, 1, 1]);
  assert.deepEqual(servers.slice(20, 24), [1, -1, 1, -1], 'from 10-10 on they take turns');
  assert.equal(s.winner(), 0, '12-12');
  s.add(1);
  assert.equal(s.winner(), 0);
  s.add(1);
  assert.equal(s.winner(), 1);
});

// A player that sends racket samples like the camera does: 30 per second, 50 ms late, trembling, with holes. It aims
// at where the ball will be, with errors of a few cm in place and of 30 ms in time, needs a quarter of a second to
// react, and cannot move faster than a hand.
function play({ level, help, seed, fps = 60, points = 30, skill = 1 }) {
  const random = seeded(seed);
  const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
  const REST = vec(0, 1, 1.62);
  let plan = null;
  const count = { landed: 0, returned: 0, points: 0, won: 0, hits: 0, serves: 0, whys: {}, longest: 0 };
  const plans = (b, bounces) => {
    const f = ballAt(b.p, b.v, b.w);
    let n = 0;
    for (let t = 0; t < 2.5; t += 1 / 120) {
      const e = step(f, 1 / 120);
      if (e === 'net' || e === 'floor' || (e === 'bounce' && ++n > bounces)) return;
      if (n === bounces && f.p.z > 1.55) {
        plan = { from: game.now + 0.25, t: game.now + t / game.speed + game.latency + bell() * 0.03 * skill, p: vec(f.p.x + bell() * 0.035 * skill, f.p.y + bell() * 0.025 * skill, f.p.z), hit: P.vec(-f.p.x * 0.4, 0.6, -1.9 * (1 + 0.15 * bell())) };
        return;
      }
    }
  };
  const game = P.createMatch({
    random,
    emit(type, data) {
      if (type === 'landed') count.landed++;
      // The rival's answer counts when it comes down on your side.
      if (type === 'bounce' && data.p.z > 0 && game.rally.hitter < 0 && !game.rally.serving && !game.rally.sides.length) count.returned++;
      if (type === 'rival hit') plans(game.ball, game.rally.serving ? 2 : 1);
      if (type === 'toss') {
        const { ball } = game;
        const t = (2.4 + Math.sqrt(2.4 ** 2 + 2 * 9.81 * 0.1)) / 9.81;
        plan = { from: 0, t: game.now + t / game.speed + game.latency + bell() * 0.02, p: vec(ball.p.x, ball.p.y - 0.1, ball.p.z), hit: vec(0, 0.1, -1.35) };
        count.serves++;
      }
      if (type === 'point') {
        count.points++;
        if (data.winner > 0) count.won++;
        count.longest = Math.max(count.longest, data.hits);
        count.whys[data.why] = (count.whys[data.why] ?? 0) + 1;
        plan = null;
      }
      if (type === 'your shot') count.hits++;
      if (type === 'over') game.start();
    },
  });
  game.rival.level = P.LEVELS[level];
  game.help = P.HELP[help];
  const queue = [];
  let [sampled, hole] = [0, 0];
  let place = { ...REST };
  for (let i = 1; count.points < points && i < fps * 1500; i++) {
    const now = i / fps;
    while (sampled < now) {
      sampled += 1 / 30;
      const d = plan ? sampled - plan.t : 9;
      const swinging = Math.abs(d) < 0.17;
      const to = plan && sampled > plan.from && d < 0.35 ? P.vec(plan.p.x + plan.hit.x * d, plan.p.y + 0.5 * Math.max(-0.16, Math.min(0.16, d)), plan.p.z - 1 * Math.max(-0.16, Math.min(0.16, d))) : REST;
      const way = P.vec((to.x - place.x) * 0.8, (to.y - place.y) * 0.8, (to.z - place.z) * 0.8);
      const k = Math.min(1, 2.2 / 30 / (P.size(way) || 1));
      place = P.vec(place.x + way.x * k, place.y + way.y * k, place.z + way.z * k);
      if (hole > 0) { hole--; continue; }
      if (swinging && random() < 0.1) hole = 1 + Math.floor(random() * 2);
      const last = queue.at(-1);
      const p = P.vec(place.x + bell() * 0.006, place.y + bell() * 0.006, place.z + bell() * 0.02);
      const v = last ? P.vec((p.x - last.p.x) * 30, (p.y - last.p.y) * 30, (p.z - last.p.z) * 30) : vec();
      queue.push({ t: sampled, p, v, hit: swinging ? plan.hit : vec(), n: P.unit(vec(0, 0.14 + 0.08 * bell(), -1)), sure: 1 });
    }
    while (queue.length > 1 && queue[0].t + 0.05 <= now) game.path.add(queue.shift());
    if (game.phase === 'idle') game.start();
    game.advance(now);
  }
  return count;
}

test('a match works at every level, and a harder rival returns more and loses less', (c) => {
  const levels = [0, 1, 2].map((level) => {
    const sum = { points: 0, won: 0, hits: 0, landed: 0, returned: 0, longest: 0 };
    for (const seed of [3, 8, 12, 20]) {
      const r = play({ level, help: 'some', seed, points: 40, skill: 1.6 });
      assert.equal(r.points, 40, 'every point comes to an end');
      for (const k in sum) sum[k] = k === 'longest' ? Math.max(sum[k], r[k]) : sum[k] + r[k];
    }
    const [won, back] = [sum.won / sum.points, sum.returned / sum.landed];
    c.diagnostic(`level ${level}: returns ${Math.round(back * 100)}% of good balls, you win ${Math.round(won * 100)}% of the points, longest rally ${sum.longest}`);
    return { won, back };
  });
  assert.ok(levels[0].back < levels[1].back && levels[1].back < levels[2].back);
  assert.ok(levels[2].won < levels[0].won);
  assert.ok(levels.every(({ won }) => won > 0.1 && won < 0.95));
});

test('help with aiming matters, and the result does not depend on the frame rate', (c) => {
  const run = (help, fps) => [1, 2, 3].map((seed) => play({ level: 0, help, seed, fps })).reduce((s, r) => s + r.won / r.points / 3, 0);
  const [much, none, slow, fast] = [run('much', 60), run('none', 60), run('much', 30), run('much', 120)];
  c.diagnostic(`won with help ${much.toFixed(2)}, without ${none.toFixed(2)}; at 30 fps ${slow.toFixed(2)}, at 120 fps ${fast.toFixed(2)}`);
  assert.ok(much > none);
  assert.ok(Math.abs(slow - fast) < 0.22);
});
