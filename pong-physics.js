// Table tennis without the page: ball, spin, net, rubber, referee, rival and the moment of contact.
//
// Ported to JavaScript and shortened from https://github.com/AliAgabalayev/3d-pong (game/core/*.gd, commit 5cf525d).
// MIT License, Copyright (c) 2026 Ali Agabalazade. The full licence text is in NOTICE.
//
// SI units. The player stands at z > 0, the rival at z < 0. A ball that flies to -z with topspin has w.x < 0.
(function (root) {
  'use strict';

  const G = 9.81;
  const R = 0.02;
  const M = 0.0027;
  const TABLE_Y = 0.76;
  const HALF_W = 0.7625;
  const HALF_L = 1.37;
  const NET_TOP = TABLE_Y + 0.1525;
  const NET_HALF_W = 0.915;
  const AIR = 0.5 * 1.2 * Math.PI * R * R / M; // 1/m, times the drag or lift coefficient
  const DRAG = 0.45;
  const SPIN_DECAY = 0.12;
  const TABLE = { e: 0.9, et: 0, mu: 0.25 };
  const RUBBER = { e: 0.82, et: 0.45, mu: 1.1 };
  const STEP = 1 / 480;
  const PREDICT = 1 / 120;

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (lo, hi, v) => { const k = clamp((v - lo) / (hi - lo), 0, 1); return k * k * (3 - 2 * k); };
  const vec = (x = 0, y = 0, z = 0) => ({ x, y, z });
  const add = (a, b, k = 1) => vec(a.x + b.x * k, a.y + b.y * k, a.z + b.z * k);
  const sub = (a, b) => vec(a.x - b.x, a.y - b.y, a.z - b.z);
  const times = (a, k) => vec(a.x * k, a.y * k, a.z * k);
  const dot = (a, b) => a.x * b.x + a.y * b.y + a.z * b.z;
  const cross = (a, b) => vec(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x);
  const size = (a) => Math.hypot(a.x, a.y, a.z);
  const unit = (a) => times(a, 1 / (size(a) || 1));
  const lerp = (a, b, k) => add(times(a, 1 - k), b, k);
  const limit = (a, most) => (size(a) > most ? times(unit(a), most) : a);
  const toward = (a, b, most) => { const d = sub(b, a); return size(d) <= most ? b : add(a, unit(d), most); };
  const tiltBy = (v, a) => vec(v.x, v.y * Math.cos(a) - v.z * Math.sin(a), v.y * Math.sin(a) + v.z * Math.cos(a)); // about x
  const turnBy = (v, a) => vec(v.x * Math.cos(a) + v.z * Math.sin(a), v.y, -v.x * Math.sin(a) + v.z * Math.cos(a)); // about y
  const rad = (degrees) => degrees * Math.PI / 180;
  const UP = vec(0, 1, 0);

  // --- Ball ---------------------------------------------------------------------------

  function accel(v, w) {
    const s = size(v);
    if (s < 0.001) return vec(0, -G, 0);
    let a = times(v, -AIR * DRAG * s);
    a.y -= G;
    const ws = size(w);
    if (ws > 1) a = add(a, cross(w, v), AIR * s / (ws * (2 + s / (R * ws))));
    return a;
  }

  // The ball hits a surface with normal n that moves at vs. Returns [v, w].
  function impact(v, w, n, vs, { e, et, mu }) {
    const u = sub(v, vs);
    const un = dot(u, n);
    if (un >= 0) return [v, w];
    const jn = -(1 + e) * un;
    const slip = add(add(u, n, -un), cross(w, times(n, -R)));
    const jt = limit(times(slip, -0.4 * (1 + et)), mu * jn); // a thin hollow ball
    return [add(add(v, n, jn), jt), add(w, cross(n, jt), -1.5 / R)];
  }

  // Ball against rubber. The normal may point out of either face.
  function racketHit(v, w, n, vr) {
    const un = dot(sub(v, vr), n);
    return impact(v, w, un > 0 ? times(n, -1) : n, vr, { ...RUBBER, e: clamp(RUBBER.e - 0.012 * Math.abs(un), 0.55, RUBBER.e) });
  }

  // One step with table, net and floor. Changes the ball, returns what happened or null.
  function step(b, h) {
    const p0 = b.p;
    const v0 = b.v;
    const vm = add(v0, accel(v0, b.w), h / 2);
    const p1 = add(p0, vm, h);
    b.v = add(v0, accel(vm, b.w), h);
    b.w = times(b.w, 1 - SPIN_DECAY * h);
    if (p0.z * p1.z <= 0 && p0.z !== p1.z && p0.z !== 0) {
      const c = lerp(p0, p1, p0.z / (p0.z - p1.z));
      if (Math.abs(c.x) < NET_HALF_W + R && c.y > TABLE_Y - 0.02 && c.y < NET_TOP + R) {
        const side = Math.sign(p0.z);
        if (c.y > NET_TOP - 0.006) { // clips the cord and goes over
          b.v = vec(b.v.x * 0.8, Math.abs(b.v.y) * 0.35 + 0.55, b.v.z * 0.62);
          b.w = times(b.w, 0.5);
          b.p = vec(c.x, NET_TOP + R, -side * 0.002);
          return 'cord';
        }
        b.v = vec(b.v.x * 0.25, b.v.y * 0.3, side * Math.abs(b.v.z) * 0.08);
        b.w = times(b.w, 0.2);
        b.p = vec(c.x, c.y, side * (R + 0.002));
        return 'net';
      }
    }
    const top = TABLE_Y + R;
    if (p0.y >= top && p1.y < top) {
      const k = (p0.y - top) / (p0.y - p1.y);
      const c = lerp(p0, p1, k);
      if (Math.abs(c.x) <= HALF_W + R / 2 && Math.abs(c.z) <= HALF_L + R / 2) {
        [b.v, b.w] = impact(lerp(v0, b.v, k), b.w, UP, vec(), TABLE);
        b.p = add(c, b.v, h * (1 - k));
        b.p.y = Math.max(b.p.y, top + 0.00001);
        return 'bounce';
      }
    }
    // The edge of the table, from the side.
    if (p1.y < top && p1.y > TABLE_Y - 0.06 && Math.abs(p1.x) < HALF_W + R && Math.abs(p1.z) < HALF_L + R) {
      if (Math.abs(p0.z) >= HALF_L + R) { b.v.z = Math.sign(p0.z) * Math.abs(b.v.z) * 0.4; p1.z = p0.z; }
      else if (Math.abs(p0.x) >= HALF_W + R) { b.v.x = Math.sign(p0.x) * Math.abs(b.v.x) * 0.4; p1.x = p0.x; }
    }
    b.p = p1;
    if (p1.y >= R) return null;
    b.p.y = R;
    [b.v, b.w] = impact(b.v, b.w, UP, vec(), { e: 0.7, et: 0, mu: 0.3 });
    return 'floor';
  }

  const ballAt = (p, v = vec(), w = vec()) => ({ p: { ...p }, v: { ...v }, w: { ...w } });

  // Flies ahead until the last wanted bounce, the net or the floor.
  function flight(p, v, w, { most = 2.2, bounces = 1 } = {}) {
    const b = ballAt(p, v, w);
    const out = { bounces: [], net: false, cord: false, clear: 1, t: 0 };
    while (out.t < most) {
      const { z, y } = b.p;
      const e = step(b, PREDICT);
      out.t += PREDICT;
      if (z * b.p.z < 0) out.clear = mix(y, b.p.y, z / (z - b.p.z)) - NET_TOP - R;
      if (e === 'bounce') {
        out.bounces.push(b.p);
        if (out.bounces.length >= bounces) break;
      } else if (e === 'net') { out.net = true; break; } else if (e === 'cord') out.cord = true;
      else if (e === 'floor') break;
    }
    return out;
  }

  // The speed that brings a ball from p to a spot on the table in about t seconds.
  function aim(p, target, w, t) {
    const to = vec(target.x, TABLE_Y + R, target.z);
    let v = vec((to.x - p.x) / t, (to.y - p.y) / t + G * t / 2, (to.z - p.z) / t);
    const n = Math.ceil(t / PREDICT);
    const h = t / n;
    for (let i = 0; i < 5; i++) {
      let [q, u] = [p, v];
      for (let k = 0; k < n; k++) {
        const um = add(u, accel(u, w), h / 2);
        q = add(q, um, h);
        u = add(u, accel(um, w), h);
      }
      v = add(v, sub(to, q), 1 / t);
    }
    return v;
  }

  // The racket speed that turns the ball (v, w) into `out` with a racket whose normal is n.
  function racketFor(v, w, out, normal) {
    const n = dot(normal, sub(out, v)) < 0 ? times(normal, -1) : normal;
    let vr = vec();
    for (let i = 0; i < 8; i++) {
      const off = sub(out, racketHit(v, w, n, vr)[0]);
      const en = dot(off, n);
      vr = add(add(vr, n, en / 1.75), add(off, n, -en), 0.8 / (0.4 * (1 + RUBBER.et)));
    }
    return vr;
  }

  // How high the ball is at the player's place after `need` bounces, 0 if it does not get there.
  function arrival(p, v, w, need = 1) {
    const b = ballAt(p, v, w);
    let bounces = 0;
    for (let i = 0; i < 300; i++) {
      const e = step(b, PREDICT);
      if (e === 'net' || e === 'floor') return 0;
      if (e === 'bounce' && ++bounces > need) return 0;
      if (b.p.z > 1.5) return bounces === need ? b.p.y : 0;
    }
    return 0;
  }

  // --- Rival ------------------------------------------------------------------------------

  // It uses the same ball and the same rubber as you, sees your shot after a reaction time, moves with limited
  // speed and makes errors: `miss` on an easy ball, `press` more for every bit the ball is faster, wider or spins.
  const LEVELS = [
    { react: 0.2, speed: 2.6, accel: 16, aim: 0.16, angle: 1.8, power: 0.04, see: 0.03, miss: 0.22, press: 0.05, pace: 4.4, flight: [0.56, 0.66], x: 0.26, z: [0.72, 1], tilt: [2, 10], low: 0.93, from: 1.15, high: 1.06 },
    { react: 0.16, speed: 3.8, accel: 26, aim: 0.12, angle: 1.8, power: 0.04, see: 0.026, miss: 0.12, press: 0.045, pace: 5.4, flight: [0.46, 0.56], x: 0.42, z: [0.75, 1.1], tilt: [-6, 14], low: 0.89, from: 1.15, high: 0.97 },
    { react: 0.12, speed: 5.6, accel: 45, aim: 0.08, angle: 1.5, power: 0.035, see: 0.018, miss: 0.06, press: 0.03, pace: 6.6, flight: [0.37, 0.47], x: 0.56, z: [0.8, 1.2], tilt: [-10, 20], low: 0.85, from: 1.02, high: 0 },
  ];
  const HOME = vec(0, 1.05, -1.75);
  const REACH = 0.105;
  const SWING = 0.17;
  const FOLLOW = 0.16;

  function heightAtNet(p, v, w) {
    let [q, u] = [p, v];
    for (let i = 0; i < 200; i++) {
      u = add(u, accel(u, w), PREDICT);
      q = add(q, u, PREDICT);
      if (q.z >= 0) return q.y;
    }
    return 0;
  }

  function serveSpeed(from, target, w, pace, high) {
    let best = { v: vec(0, 0, 3.5), cost: Infinity };
    for (let i = 0; i < 10; i++) {
      for (const firstZ of [-1.2, -1, -0.8]) {
        const first = vec(mix(from.x, target.x, (firstZ - from.z) / (target.z - from.z)), 0, firstZ);
        const v = aim(from, first, w, 0.1 + (high ? 0.02 : 0.035) * i);
        const f = flight(from, v, w, { most: 2, bounces: 2 });
        const last = f.bounces[1];
        if (f.net || f.cord || f.clear < 0.025 || !last || last.z < 0.15 || last.z > 1.25) continue;
        const cost = Math.abs(last.z - target.z) + Math.abs(last.x - target.x) / 2 + Math.max(size(v) - pace, 0) * 0.4
          + (high ? Math.abs(arrival(from, v, w, 2) - high) * 4 : 0);
        if (cost < best.cost) best = { v, cost };
      }
    }
    return best.v;
  }

  function createRival(random) {
    const between = ([lo, hi]) => mix(lo, hi, random());
    const bell = () => Math.sqrt(-2 * Math.log(1 - random())) * Math.cos(2 * Math.PI * random());
    const me = { p: { ...HOME }, v: vec(), n: vec(0, 0, 1), time: 0, plan: null, level: LEVELS[0] };
    let offset = null; // what is left of the way when the stroke starts

    function stroke(ball, target, flightTime, tilt) {
      let [w, vr, n, out, t] = [vec(), vec(), vec(0, 0, 1), vec(), flightTime];
      for (let i = 0; i < 4; i++) {
        out = aim(ball.p, target, w, t);
        for (let k = 0; k < 6 && heightAtNet(ball.p, out, w) <= NET_TOP + 0.05; k++) {
          t += 0.03;
          out = aim(ball.p, target, w, t);
        }
        n = tiltBy(unit(sub(out, ball.v)), rad(tilt));
        vr = racketFor(ball.v, ball.w, out, n);
        w = racketHit(ball.v, ball.w, n, vr)[1];
      }
      return { n, vr, out, w };
    }

    // You have hit the ball: plan the answer.
    me.react = (hit) => {
      me.plan = offset = null;
      const { level } = me;
      const f = ballAt(hit.p, hit.v, hit.w);
      let landed = false;
      let best = null;
      for (let t = PREDICT; t < 2.5; t += PREDICT) {
        const e = step(f, PREDICT);
        if (e === 'net' || e === 'floor' || (e === 'bounce' && f.p.z < 0 && landed)) break;
        if (e === 'bounce' && f.p.z < 0) landed = true;
        if (!landed || f.p.y < 0.84 || f.p.z < -2.7) continue;
        const cost = Math.abs(f.p.y - 1.02) * 1.2 + Math.abs(f.p.z + 1.62) * 0.7 + (f.v.y > 1.5 ? 0.4 : 0);
        if (!best || cost < best.cost) best = { cost, t, ball: ballAt(f.p, f.v, f.w) };
      }
      if (!best) return;
      const { ball } = best;
      const target = vec(clamp(bell() * level.x * 0.6, -level.x, level.x) + bell() * level.aim / 2, 0, between(level.z) + bell() * level.aim);
      let t = between(level.flight);
      let tilt = between(level.tilt);
      let plan;
      for (let i = 0; i < 5; i++) { // a ball that would die before it reaches you is played deeper
        plan = stroke(ball, target, t, tilt);
        if (arrival(ball.p, plan.out, plan.w) > level.low) break;
        target.z = Math.min(target.z + 0.12, 1.15);
        tilt = Math.min(tilt + 3, 22);
        t = Math.max(t - 0.03, 0.4);
      }
      const press = Math.max(size(ball.v) - 3, 0) + Math.abs(ball.p.x) * 2 + size(ball.w) / 60;
      plan.n = turnBy(tiltBy(plan.n, rad(bell() * level.angle)), rad(bell() * level.angle));
      plan.vr = times(plan.vr, 1 + bell() * level.power);
      if (random() < level.miss + level.press * press) {
        const long = random() < 0.5; // too long, or into the net
        plan.n = tiltBy(plan.n, rad(long ? -11 : 20));
        plan.vr = times(plan.vr, long ? 1.4 : 0.75);
      }
      me.plan = { ...plan, t: me.time + best.t, start: me.time + level.react * between([0.85, 1.25]), p: add(ball.p, vec(bell(), bell(), 0), level.see) };
    };

    // The swing that sends off its own serve.
    me.launch = (delay, from, out) => {
      me.plan = { t: me.time + delay, start: me.time, p: from, n: unit(out), vr: times(out, 0.45), launch: true };
      offset = null;
    };

    const go = (to, h, most) => {
      me.v = toward(me.v, limit(times(sub(to, me.p), 9), most), me.level.accel * h);
      me.p = add(me.p, me.v, h);
    };
    const face = (n, h, rate) => { me.n = unit(lerp(me.n, unit(n), 1 - Math.exp(-rate * h))); };

    me.step = (h) => {
      me.time += h;
      const { plan, time } = me;
      if (!plan || time < plan.start) {
        go(add(HOME, vec(Math.sin(time * 0.9) * 0.05, Math.sin(time * 1.7) * 0.02, 0)), h, 2);
        return face(vec(0, 0.05, 1), h, 6);
      }
      const left = plan.t - time;
      const vr = limit(plan.vr, 5);
      if (left > SWING) {
        go(add(plan.p, vr, -SWING / 2), h, me.level.speed);
        return face(plan.n, h, 9);
      }
      if (left <= -FOLLOW) { me.plan = null; return undefined; }
      offset ??= sub(me.p, add(plan.p, vr, -SWING / 2));
      offset = toward(offset, vec(), me.level.speed * h);
      const k = left > 0 ? 1 - left / SWING : 1 + left / FOLLOW;
      me.v = times(vr, k);
      me.p = add(add(plan.p, vr, left > 0 ? -left * (1 - left / SWING / 2) : -left * (1 + left / FOLLOW / 2)), offset);
      return face(plan.n, h, 30);
    };

    // Contact at the planned moment, if the racket really is there.
    me.tryHit = (b) => {
      const { plan } = me;
      if (!plan || plan.launch || plan.done || me.time < plan.t) return false;
      plan.done = true;
      if (size(sub(b.p, me.p)) > REACH + R) return false;
      [b.v, b.w] = racketHit(b.v, b.w, plan.n, plan.vr);
      return true;
    };
    me.rest = () => { me.plan = offset = null; };
    return me;
  }

  // --- Referee ----------------------------------------------------------------------------------

  // Sides: +1 is you, -1 the rival. `bounce` and `out` return null while the rally goes on.
  function createRally() {
    const rally = { serving: true, hitter: 1, sides: [], cord: false };
    const lost = (who, reason) => ({ winner: -who, reason });
    return Object.assign(rally, {
      start(who) { Object.assign(rally, { serving: true, hitter: who, sides: [], cord: false }); },
      hit(who) { Object.assign(rally, { serving: false, hitter: who, sides: [], cord: false }); },
      mayHit: (who) => rally.hitter !== who && rally.sides.at(-1) === who,
      bounce(side) {
        const { hitter, sides } = rally;
        sides.push(side);
        if (rally.serving && sides.length === 1) return side === hitter ? null : lost(hitter, 'serve long');
        if (rally.serving) {
          if (side === hitter) return lost(hitter, 'serve short');
          rally.serving = false;
          if (rally.cord) return { winner: 0, reason: 'let' };
          rally.sides = [side];
          return null;
        }
        if (sides.length === 1) return side === -hitter ? null : lost(hitter, 'short');
        return { winner: hitter, reason: 'double' };
      },
      out() {
        if (!rally.serving && rally.sides.at(-1) === -rally.hitter) return { winner: rally.hitter, reason: 'passed' };
        return lost(rally.hitter, rally.cord ? 'net' : 'long');
      },
      save: () => ({ ...rally, sides: [...rally.sides] }),
      load(state) { for (const k of ['serving', 'hitter', 'cord']) rally[k] = state[k]; rally.sides = [...state.sides]; },
    });
  }

  function createScore() {
    const score = { you: 0, rival: 0, first: 1 };
    return Object.assign(score, {
      add(side) { if (side > 0) score.you++; else if (side < 0) score.rival++; },
      server() {
        const n = score.you + score.rival;
        const turn = n < 20 ? n >> 1 : 10 + n - 20;
        return turn % 2 ? -score.first : score.first;
      },
      winner() {
        const { you, rival } = score;
        return Math.max(you, rival) >= 11 && Math.abs(you - rival) >= 2 ? Math.sign(you - rival) : 0;
      },
    });
  }

  // --- Help with aiming -----------------------------------------------------------------------------

  // zone: extra reach sideways in m. depth: how far before or behind the rubber counts. late, early: how far off in time
  // counts, in s. yaw, pitch, speed: the largest correction of a shot. It corrects; it never makes a swing for you.
  const HELP = {
    much: { zone: 0.08, depth: 0.2, late: 0.09, early: 0.09, yaw: 16, pitch: 22, speed: 0.45 },
    some: { zone: 0.045, depth: 0.14, late: 0.055, early: 0.08, yaw: 12, pitch: 16, speed: 0.3 },
    none: { zone: 0.02, depth: 0.06, late: 0.025, early: 0.05, yaw: 0, pitch: 0, speed: 0 },
  };
  const TRIES = [0, -0.2, 0.2, -0.4, 0.4, -0.6, 0.6, -0.8, 0.8, -1, 1]
    .flatMap((a) => [0, -0.33, 0.33, -0.66, 0.66, -1, 1].map((s) => [a, s])).sort((p, q) => Math.hypot(...p) - Math.hypot(...q));
  const SAFE_X = 0.7;

  function lands(p, v, w, serve, deep, clear) {
    const f = flight(p, v, w, { bounces: serve ? 2 : 1 });
    if (f.net || f.cord || f.clear < clear) return false;
    const [a, b] = f.bounces;
    if (serve) return Boolean(b) && a.z > 0 && b.z < -deep && Math.abs(b.x) <= SAFE_X && Math.abs(a.x) <= HALF_W;
    return Boolean(a) && a.z < -deep && Math.abs(a.x) <= HALF_W;
  }

  // The smallest change inside the limits that makes the shot land. Without one it stays as you hit it.
  function correct(p, v, w, help, serve) {
    if (v.z > -0.8 || !help.yaw) return v;
    const yaw = Math.atan2(v.x, -v.z);
    const reach = p.z + (serve ? 0.55 : 0.85);
    const x = clamp(p.x + Math.tan(yaw) * reach, 0.08 - SAFE_X, SAFE_X - 0.08);
    const way = yaw + clamp(Math.atan2(x - p.x, reach) - yaw, -rad(help.yaw), rad(help.yaw));
    const pitch = Math.atan2(v.y, Math.hypot(v.x, v.z));
    const grow = serve ? 2.2 : 1;
    for (const [a, s] of TRIES) {
      const up = pitch + rad(help.pitch) * a * grow;
      const fast = size(v) * (1 + help.speed * s * grow);
      const u = vec(Math.sin(way) * Math.cos(up) * fast, Math.sin(up) * fast, -Math.cos(way) * Math.cos(up) * fast);
      const as = a === 0 && s === 0;
      if (lands(p, u, w, serve, as ? 0.06 : 0.3, as ? 0.008 : 0.025)) return u;
    }
    return v;
  }

  // --- The path of your racket ----------------------------------------------------------------------

  // Samples { t, p, v, hit, n, sure } come late and with holes. `v` is the speed of the path, `hit` the speed that
  // counts for the ball. Between samples the path is a curve, after the last one it is extended for a moment.
  function createPath() {
    let seen = [];
    const nor = (a, b, k) => { const m = lerp(a, b, k); return size(m) > 0.05 ? unit(m) : b; };
    const between = (a, b, t) => {
      const dt = b.t - a.t;
      if (dt > 0.4) return null;
      const k = clamp((t - a.t) / dt, 0, 1);
      const chord = times(sub(b.p, a.p), 1 / dt);
      const most = size(chord) * 2 + 0.3;
      const [va, vb] = [limit(a.v, most), limit(b.v, most)];
      const [k2, k3] = [k * k, k * k * k];
      const p = add(add(add(times(a.p, 2 * k3 - 3 * k2 + 1), va, dt * (k3 - 2 * k2 + k)), b.p, 3 * k2 - 2 * k3), vb, dt * (k3 - k2));
      return { t, p, v: add(times(chord, 0.5), lerp(va, vb, k), 0.5), hit: lerp(a.hit, b.hit, k), n: nor(a.n, b.n, k), sure: mix(a.sure, b.sure, k) * (dt > 0.08 ? 0.7 : 1) };
    };
    const ahead = (s, t) => {
      const dt = Math.max(t - s.t, 0);
      const e = 0.1 * (1 - Math.exp(-dt / 0.1)) * smooth(0.15, 0.7, size(s.v)); // at rest, trembling must not grow
      return { ...s, t, p: add(s.p, s.v, e), sure: s.sure * clamp(1 - (dt - 0.15) / 0.25, 0, 1) };
    };
    return {
      add(s) {
        if (seen.length && s.t <= seen.at(-1).t) { if (s.t > seen.at(-1).t - 0.5) return; seen = []; }
        seen.push(s);
        while (seen.length > 2 && seen[1].t < s.t - 1.2) seen.shift();
      },
      clear() { seen = []; },
      until: () => seen.at(-1)?.t ?? -Infinity,
      // The largest movement sideways or up since t. Depth trembles too much to count.
      spread(t) {
        const part = seen.filter((s) => s.t >= t);
        if (!part.length) return Infinity;
        const range = (k) => Math.max(...part.map((s) => s.p[k])) - Math.min(...part.map((s) => s.p[k]));
        return Math.max(range('x'), range('y'));
      },
      at(t) {
        if (!seen.length) return null;
        if (t >= seen.at(-1).t) return ahead(seen.at(-1), t);
        const i = seen.findIndex((s) => s.t > t);
        return i > 0 ? between(seen[i - 1], seen[i], t) : null;
      },
    };
  }

  // --- The match --------------------------------------------------------------------------------------

  // The screen shows the ball at game time g, and your answer to it is seen by the camera `latency` later. A touch is
  // first found on the extended path, so that it sounds on time. The ball then stays on the rubber for at most DWELL
  // seconds until the measured swing is there. A hit that only the measured path shows still counts, up to LATE after.
  const LATE = 0.26;
  const DWELL = 0.09;
  const UNSEEN = 0.5; // the racket was out of sight that long when the ball came: the point is played again
  const BLADE = 0.078;
  const TOSS_UP = 0.13;
  const HOLD = 0.55;
  const BRUSH_SPIN = 65;

  function createMatch({ emit = () => {}, random = Math.random } = {}) {
    const path = createPath();
    const rally = createRally();
    const score = createScore();
    const rival = createRival(random);
    const game = {
      path, rally, score, rival, now: 0, phase: 'idle', ball: ballAt(vec(0, 1, 0)), visible: false, hold: 0, hits: 0, best: 0, shot: null,
      speed: 0.75, latency: 0.05, help: HELP.much,
    };
    let [since, left, flying, dead] = [0, 0, false, false];
    let [history, log, before, touch, waiting, near] = [[], [], null, null, null, null];
    let pressed = false; // asked to serve now, without holding still
    let [judged, tossY, lowAt, arrived, launch, shift, holdAt] = [-Infinity, 1, null, null, null, vec(), 0];

    const phase = (name) => { game.phase = name; since = 0; };
    const forget = () => { [history, log, before, touch] = [[], [], null, null]; };
    const unseen = (most = UNSEEN) => game.now - path.until() > most;
    const late = () => LATE + Math.max(game.latency - 0.05, 0);

    function next(wait) {
      phase('ready');
      since = -wait;
      flying = dead = game.visible = false;
      waiting = null;
      forget();
      rival.rest();
    }

    function serveWait() {
      pressed = false;
      Object.assign(game, { hold: 0, visible: false });
      holdAt = game.now;
      flying = false;
      phase('hold');
    }

    function rivalServes() {
      const { level } = rival;
      const from = vec(clamp(rival.p.x, -0.3, 0.3), level.from, -1.62);
      const hard = level.x;
      const w = vec(mix(-10, 40, random()), mix(-30, 30, random()) * hard, 0);
      const v = serveSpeed(from, vec(mix(-hard, hard, random()), 0, mix(0.65, 0.95, random())), w, level.pace, level.high);
      rival.launch(0.55, from, v);
      launch = { p: from, v, w };
      phase('live');
      emit('incoming');
    }

    function wait() {
      const r = path.at(game.now + game.latency);
      if (!r) { game.hold = 0; return; }
      const { ball } = game;
      const spot = vec(clamp(r.p.x, -0.7, 0.7), clamp(r.p.y, 0.92, 1.25) + TOSS_UP, clamp(r.p.z - 0.13, 1.43, 1.75));
      const dt = game.now - holdAt;
      holdAt = game.now;
      ball.p = game.visible ? lerp(ball.p, spot, 1 - Math.exp(-dt / 0.05)) : spot;
      ball.v = vec();
      ball.w = vec();
      shift = vec();
      game.visible = true;
      // A restless hand must not wait for ever: the longer it takes, the more movement is fine.
      const calm = clamp(0.09 + 0.04 * (since - 2), 0.09, 0.25);
      const still = !unseen(0.25) && path.spread(game.now - 0.45) < calm;
      game.hold = pressed ? 1 : clamp(game.hold + (still ? 1 : -2) * dt / HOLD, 0, 1);
      if (game.hold < 1) return;
      pressed = false;
      tossY = ball.p.y - TOSS_UP;
      ball.v = vec(0, 2.4, 0);
      rally.start(1);
      forget();
      flying = true;
      dead = false;
      lowAt = null;
      phase('toss');
      emit('toss');
    }

    function phases() {
      const { ball } = game;
      if (game.phase === 'ready' && since >= 0 && !unseen()) {
        Object.assign(game, { shot: null, hits: 0 });
        near = null;
        if (score.server() > 0) { serveWait(); emit('your serve'); } else rivalServes();
      } else if (game.phase === 'hold') wait();
      else if (game.phase === 'toss') {
        if (lowAt === null && ball.p.y < tossY - 0.4 && since > 0.6) { lowAt = game.now; game.visible = false; }
        if (!touch && !waiting && lowAt !== null && game.now - lowAt > game.latency + 0.05) { serveWait(); emit('again'); }
      } else if (game.phase === 'after' && since > 1.9) {
        if (score.winner()) {
          flying = game.visible = false;
          phase('over');
          emit('over', { winner: score.winner() });
        } else next(0.35);
      }
    }

    function decide(result, t) {
      if (!result) return;
      // You may still get a late contact, so losing the point waits for the camera.
      waiting = { result, t: t + (result.winner < 0 && rally.hitter < 0 ? late() : 0) };
    }

    function finish(result) {
      waiting = null;
      dead = true;
      game.best = Math.max(game.best, game.hits);
      score.add(result.winner);
      if (near) near.timing = swingPeak(near.t, -0.4);
      if (game.shot) game.shot.timing = swingPeak(game.shot.t, -0.3);
      phase('after');
      emit('point', { ...result, hits: game.hits, why: explain(result, rally, game.shot, near) });
    }

    // When you moved forward fastest, in s after the ball. 0 without a real stroke.
    function swingPeak(t, from) {
      let best = { fast: 1, s: 0 };
      for (let s = from; s <= 0.2 && t + game.latency + s <= path.until(); s += 0.025) {
        const r = path.at(t + game.latency + s);
        if (r && -r.hit.z > best.fast) best = { fast: -r.hit.z, s };
      }
      return best.s;
    }

    function fly(t) {
      const { ball } = game;
      const e = step(ball, STEP);
      const open = !dead && !waiting && game.phase === 'live';
      if (e && (e !== 'floor' || Math.abs(ball.v.y) > 0.4)) emit(e, { p: ball.p, speed: size(ball.v) });
      if (open && e) {
        log.push([t, rally.save()]);
        if (e === 'bounce') {
          const side = ball.p.z > 0 ? 1 : -1;
          const { hitter } = rally;
          decide(rally.bounce(side), t);
          if (side < 0 && hitter > 0 && !waiting && !rally.serving) emit('landed', { p: ball.p });
        } else if (e === 'floor') decide(rally.out(), t);
        else rally.cord = true;
      }
      if (open && !waiting && (ball.p.z > 3.4 || ball.p.z < -5 || Math.abs(ball.p.x) > 3.5)) decide(rally.out(), t);
      const ok = !dead && (game.phase === 'live' ? rally.mayHit(1) : ball.v.y < 0 && ball.p.y < tossY + 0.1);
      history.push({ t, p: ball.p, v: ball.v, w: ball.w, ok });
      if (arrived === null && game.phase === 'live' && rally.hitter < 0 && ball.p.z > 1.5) arrived = t;
      if (history.length > 400) history.splice(0, 140);
    }

    function oneStep(t) {
      const { ball } = game;
      rival.step(STEP);
      if (launch) {
        if (rival.plan && rival.time < rival.plan.t) return;
        Object.assign(game, { ball: ballAt(launch.p, launch.v, launch.w), visible: true });
        launch = arrived = null;
        shift = vec();
        flying = true;
        dead = false;
        forget();
        rally.start(-1);
        emit('rival hit', { p: game.ball.p, speed: size(game.ball.v) });
        return;
      }
      if (!flying) return;
      fly(t);
      if (dead) return;
      if (rally.mayHit(-1) && !waiting && rival.tryHit(ball)) {
        rally.hit(-1);
        game.hits++;
        arrived = near = null;
        forget();
        emit('rival hit', { p: ball.p, speed: size(ball.v) });
      }
      judgeNow();
    }

    // How far the ball of one moment was from a good contact, for racket positions lo to hi seconds around it.
    function measure(h, lo, hi, count) {
      let best = null;
      const { help } = game;
      for (let i = 0; i < count; i++) {
        const s = mix(lo, hi, i / Math.max(count - 1, 1));
        const r = path.at(h.t + game.latency + s);
        if (!r || r.sure < 0.12) continue;
        const rel = sub(h.p, r.p);
        const n = r.n.z < 0 ? r.n : times(r.n, -1);
        const along = dot(rel, n);
        const side = size(add(rel, n, -along));
        const c = (side / (BLADE + R / 2 + help.zone * (1.4 - 0.4 * r.sure))) ** 2 + (Math.max(Math.abs(along) - R, 0) / help.depth) ** 2;
        const pick = c + 0.25 * (s / (s < 0 ? help.early : help.late)) ** 2 - 0.12 * clamp(-r.hit.z + 0.5 * Math.abs(r.hit.y), 0, 3);
        if (!best || pick < best.pick) best = { c, pick, r, rel, h };
      }
      return best;
    }

    function good({ r, h }) {
      if (game.phase === 'toss') return -r.hit.z / game.speed > 0.7;
      const u = add(h.v, r.hit, -1 / game.speed);
      return Math.abs(dot(u, r.n)) > 0.3 * size(u) && u.z > 0.3; // not with the edge
    }

    function judgeNow() {
      const h = history.at(-1);
      if (!h?.ok || history.length % 2) return;
      if (h.p.z < 0.95 || game.now + game.latency - path.until() > Math.max(0.22, game.latency + 0.14)) { before = null; return; }
      const m = measure(h, -game.help.early, 0, 6);
      if (!m) return;
      if (before && before.c <= 1 && m.c >= before.c && good(before)) {
        touch = { m: before, t: game.now, last: game.now, there: false };
        waiting = null;
        return;
      }
      before = m;
    }

    // Runs only when a new sample has come: was there a contact after all?
    function judgeLate() {
      const seen = path.until();
      if (seen <= judged) return;
      judged = seen;
      if (dead) return;
      let [best, last] = [null, null];
      for (let i = 0; i < history.length; i += 3) {
        const h = history[i];
        if (!h.ok || h.t < game.now - late() - 0.05 || h.p.z < 0.95 || h.p.z > 2.5) continue;
        const top = Math.min(game.help.late, seen - game.latency - h.t);
        if (top < -game.help.late / 2) break;
        const m = measure(h, -game.help.early, top, 7);
        if (!m) continue;
        last = m;
        if (!best || m.c < best.c) best = m;
      }
      if (!best) return;
      if (!near || best.c < near.c) near = { c: best.c, rel: best.rel, t: best.h.t };
      if (best !== last && best.c <= 1 && good(best)) hit(best, false);
    }

    function outOf({ r, h }) {
      const vr = times(r.hit, 1 / game.speed);
      const [v, w] = racketHit(h.v, h.w, r.n, vr);
      // A hand moves more slowly than a real racket, so brushing up or down the ball turns it more than rubber alone.
      const brush = vr.y < 0 ? Math.min(vr.y + 0.5, 0) : Math.max(vr.y - Math.max(-vr.z, 0) * 0.266 - 0.5, 0);
      const spin = limit(add(w, vec(-brush * BRUSH_SPIN, 0, 0)), 500);
      return [correct(h.p, limit(v, 20), spin, game.help, game.phase === 'toss' || rally.serving), spin];
    }

    // Sound and flash, once for every touch.
    function feel() {
      if (touch.there) return;
      touch.there = true;
      emit('hit', { p: game.ball.p, speed: size(outOf(touch.m)[0]) });
    }

    function onRubber() {
      const { ball } = game;
      const { h } = touch.m;
      const r = path.at(game.now + game.latency);
      if (r) {
        const n = r.n.z < 0 ? r.n : times(r.n, -1);
        const rel = sub(ball.p, r.p);
        const to = add(add(r.p, limit(add(rel, n, -dot(rel, n)), BLADE)), n, R);
        ball.p = toward(ball.p, to, Math.max(size(h.v) * game.speed, 1) * (game.now - touch.last));
        if (size(sub(ball.p, to)) < 0.01) feel();
      }
      touch.last = game.now;
      if (path.until() < h.t + game.latency && game.now - touch.t < DWELL) return;
      const better = measure(h, -game.help.early, clamp(path.until() - game.latency - h.t + 0.03, 0, game.help.late), 8);
      const m = better && better.c <= 1.6 && good(better) ? better : touch.m;
      feel();
      touch = null;
      hit(m, true);
    }

    function hit(m, touched) {
      const { h, r } = m;
      const serve = game.phase === 'toss';
      if (!touched) {
        const undo = log.find(([t]) => t > h.t);
        if (undo) rally.load(undo[1]);
      }
      waiting = null;
      const [v, w] = outOf(m);
      if (serve) { rally.start(1); phase('live'); } else rally.hit(1);
      game.hits++;
      game.shot = { t: h.t, serve, out: v, spin: -w.x, facing: r.n.z < 0 ? r.n : times(r.n, -1), swing: r.hit };
      shift = add(shift, sub(game.ball.p, h.p));
      game.ball = ballAt(h.p, v, w);
      forget();
      rival.react(game.ball);
      if (!touched) emit('hit', { p: h.p, speed: size(v) });
      emit('your shot', { speed: size(v), spin: -w.x, hits: game.hits });
    }

    // Call this for every picture with the time in seconds.
    game.advance = (now) => {
      const dt = Math.min(now - game.now, 0.1);
      game.now = now;
      if (dt <= 0 || game.phase === 'idle') return;
      since += dt;
      shift = times(shift, Math.exp(-dt / 0.045));
      phases();
      if (touch) onRubber(); else left += dt * game.speed;
      while (left >= STEP && !touch) {
        left -= STEP;
        oneStep(now - left / game.speed);
      }
      if (flying && !touch) judgeLate();
      if (!waiting || now < waiting.t) return;
      const { result } = waiting;
      const mine = result.winner < 0 && rally.hitter < 0;
      if (mine && path.until() < (arrived ?? now) + game.latency - UNSEEN) finish({ winner: 0, reason: 'unseen' });
      else if (!mine || !unseen(0.2) || now - waiting.t > UNSEEN) finish(result);
    };
    game.start = (first = 1) => {
      Object.assign(score, { you: 0, rival: 0, first });
      Object.assign(game, { best: 0, hits: 0 });
      next(0.6);
    };
    game.stop = () => { phase('idle'); game.visible = false; path.clear(); };
    // Where to draw the ball: a late hit moves it, and that is spread over a few pictures.
    game.shown = () => add(game.ball.p, shift);
    game.serveNow = () => { if (game.phase === 'hold') pressed = true; };
    game.pose = () => path.at(game.now + game.latency);
    // Where the ball will come down on your side, to show it in advance.
    game.landing = () => {
      if (!flying || dead || game.phase !== 'live' || rally.hitter > 0 || rally.sides.at(-1) === 1) return null;
      const f = flight(game.ball.p, game.ball.v, game.ball.w, { bounces: rally.serving && !rally.sides.length ? 2 : 1 });
      const spot = f.bounces.at(-1);
      return spot && spot.z > 0 ? spot : null;
    };
    return game;
  }

  // Why the point ended, in plain words.
  function explain({ winner, reason }, { hitter }, shot, near) {
    if (reason === 'let') return 'The serve touched the net, so it is played again.';
    if (reason === 'unseen') return 'The camera could not see your hand, so the point is played again.';
    if (winner > 0) return hitter > 0 ? 'Too good for your rival.' : { short: 'Your rival hit the net.', net: 'Your rival hit the net.', long: 'Your rival hit it too long.' }[reason] ?? 'Your rival missed.';
    if (hitter < 0) { // you did not hit it
      if (!near) return 'The ball passed far from your racket.';
      const { x, y, z } = near.rel;
      if (near.timing < -0.11 && Math.hypot(x, y) < 0.2) return 'Too early. Wait for the ball a little.';
      if (Math.hypot(x, y) > 0.13) return `The ball went ${Math.abs(x) > Math.abs(y) ? (x > 0 ? 'right of' : 'left of') : y > 0 ? 'over' : 'under'} your racket.`;
      if (Math.abs(z) > 0.12) return z > 0 ? 'Too late.' : 'Reach forward to meet the ball.';
      return 'It hit the edge of your racket.';
    }
    const tilt = Math.asin(clamp(shot.facing.y, -1, 1)) * 180 / Math.PI;
    if (['short', 'net', 'serve short'].includes(reason)) {
      if (shot.timing < -0.11) return 'Too early. Wait for the ball a little.';
      if (-shot.swing.z < 0.9) return 'Too soft. Swing forward faster.';
      if (tilt < -3) return 'Your racket faced down. Open it a little.';
      return 'Into the net. Swing upwards a little.';
    }
    if (reason === 'serve long') return 'A serve has to bounce on your own side first. Aim lower.';
    if (Math.abs(shot.out.x) > 0.28 * Math.abs(shot.out.z)) return 'It went wide. Keep your racket straight.';
    return tilt > 14 ? 'Too long. Your racket faced up too much.' : 'Too long. Hit a little softer.';
  }

  const api = { R, TABLE_Y, HALF_W, HALF_L, NET_TOP, NET_HALF_W, BLADE, LEVELS, HELP, vec, unit, size, step, flight, racketHit, ballAt, serveSpeed, createRival, createRally, createScore, createMatch };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirPong = api;
})(globalThis);
