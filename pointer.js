// Turns hands into pointers: a pinch presses, an open hand hovers. Which hand is which, steady points, where you
// aimed and what happens when the camera loses you are decided here, so every mode behaves the same.
(function (root) {
  'use strict';
  const { PAST_MS, describe, run } = typeof module !== 'undefined' ? require('./pinch.js') : root.AirPinch;

  // Gap between thumb and index as a share of the palm. These fit most hands; the practice round measures yours.
  const FIT = { on: 0.25, off: 0.45 };
  // How sure the network in pinch.js must be to press, and how unsure to let go.
  const SURE = 0.8;
  const UNSURE = 0.3;
  // With fast tracking a second network looks at the fingertips themselves. Above `on` in `count` pictures in a row it presses, and
  // so does `both` when the first network is SURE. Under `off` it lets go, or under `gone` while the first network still sees closed
  // fingers. Fingers that are `wide` apart are open unless it is above `shut`: just after a flick it is often in doubt. A flick starts from the last picture above `shut`.
  const TOUCH = { on: 0.95, count: 2, both: 0.25, off: 0.4, gone: 0.1, shut: 0.8, wide: 0.9 };
  const OPEN_MS = 70;
  const WIDE = 0.8;
  // Speeds are for a palm of 100, so a hand close to the camera behaves the same as one further away.
  const PALM = 100;
  const HAND_JUMP = 260;
  const LOST_MS = 200;
  const HELD_MS = 1000; // a hand that holds something may be out of sight this long
  const GAP_MS = 150; // longer without a picture than this counts as out of sight
  const SURE_MS = 150; // a hand must be in view this long before it can press
  const AFTER_PINCH_MS = 250;
  const MAX_DELAY_MS = 40;
  const AHEAD_MS = 60; // how far the hands are drawn ahead of the last answer, at most
  const TIPS = [4, 8, 12, 16, 20];

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  // A hand turned towards or away from the camera shows a short palm but keeps its width, and the reverse.
  const palmOf = (h) => Math.max(dist(h[0], h[9]), 1.2 * dist(h[5], h[17])) || 1;
  const curled = (h, tip) => (tip === 4 ? dist(h[4], h[17]) < dist(h[2], h[17]) : dist(h[tip], h[0]) < dist(h[tip - 2], h[0]));
  // How far around the fingers something may be and still be taken.
  const reachOf = (palm) => clamp(palm * 0.55, 40, 80);

  // One Euro filter (Casiez, Roussel and Vogel, 2012): steady when slow, almost no lag when fast.
  function follow(point, to, seconds, palm) {
    const ease = (hz) => 1 - Math.exp(-2 * Math.PI * hz * seconds);
    const turn = ease(3);
    point.vx += ((to.x - point.x) / seconds - point.vx) * turn;
    point.vy += ((to.y - point.y) / seconds - point.vy) * turn;
    const step = ease(0.7 + 3 * Math.hypot(point.vx, point.vy) / palm);
    point.x += (to.x - point.x) * step;
    point.y += (to.y - point.y) * step;
  }

  // `to` gets down(id, point, more), move(id, point) and up(id, point), which returns false if it held nothing; more is { aim, reach, hand, t }.
  // flick(from, to, dt, t, more) gets the path of every stretched fingertip of an open hand.
  function createHands({ to, flick = () => {}, emit = () => {} }) {
    let hands = [];
    let nextId = 1;
    let fit = FIT;

    // Which known hand is which found one: the pairing with the least total distance.
    // Greedy pairing would swap two hands that pass each other.
    function pair(found, t) {
      const cost = ({ points, side }, hand) => {
        const away = t - hand.seen;
        const ahead = Math.min(away, 100) / 1000;
        const wrist = hand.steady[0];
        const d = Math.hypot(points[0].x - wrist.x - wrist.vx * ahead, points[0].y - wrist.y - wrist.vy * ahead);
        const jump = Math.max(HAND_JUMP, 2.5 * hand.palm) * (1 + Math.max(0, away - LOST_MS) / 400);
        // With one hand in play it is that hand: close to a camera, MediaPipe takes the back of a left hand for a right one all the time.
        if (found.length === 1 && hands.length === 1) return Math.min(1, d / jump / 1.5);
        return Math.min(1, d / jump + (side && hand.side && side !== hand.side ? 0.4 : 0));
      };
      let best = { sum: Infinity, match: [] };
      const options = [...hands, null];
      for (const a of options) {
        for (const b of found.length > 1 ? options : [null]) {
          if (a && a === b) continue;
          const costs = found.map((f, i) => ([a, b][i] ? cost(f, [a, b][i]) : 1));
          const sum = costs.reduce((x, y) => x + y, 0);
          if (sum < best.sum) best = { sum, match: [a, b].map((hand, i) => (costs[i] < 1 ? hand : null)) };
        }
      }
      return best.match;
    }

    // One camera picture: up to two hands, each { points: 21 in MediaPipe order, side }, seen at time t.
    // `delay` is how many ms ago that was. With fast tracking a hand also has `shape`: { t, points }, the tracker's own last
    // answer. Where the hand is comes from the points, and whether it pinches from the shape, which has the fingers more exact.
    // `touch`, how likely it is that thumb and index touch, was seen in the picture of time t itself and goes before both.
    function track(found, t, delay = 0) {
      const match = pair(found, t);
      found.forEach(({ points, side, world, shape, touch }, i) => {
        const palmNow = palmOf(points);
        const fingers = (h) => ({ raw: h, gap: dist(h[4], h[8]) / palmOf(h), bent: TIPS.map((tip) => curled(h, tip)), t });
        const here = fingers(points);
        const { gap, bent } = here;
        const still = () => points.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0 }));
        let hand = match[i];
        if (!hand) {
          hand = {
            id: nextId++, side, world, seen: t, late: delay, since: t, palm: palmNow, raw: points, points, gap, bent, steady: still(), marks: TIPS.map(() => new WeakMap()), strokes: new WeakMap(),
            pinched: gap < fit.off, armed: false, held: false, frozen: null, open: null, shut: null, quiet: 0, trace: [], trail: [{ t, points }], past: [{ t, points, palm: palmNow, gap }], fresh: [{ t, gap }], firm: 0, point: mid(points[4], points[8]),
          };
          hands.push(hand);
          emit({ type: 'new-hand', hand });
          return;
        }
        const dt = t - hand.seen;
        if (dt <= 0) return;
        let before = { raw: hand.raw, gap: hand.gap, bent: hand.bent, t: hand.seen };
        hand.palm += (palmNow - hand.palm) * 0.3;
        // How the whole hand moved since the last picture. One finger's own speed trembles too much to guess ahead with.
        hand.drift = dt > GAP_MS ? null : ['x', 'y'].map((k) => points.reduce((sum, p, n) => sum + p[k] - hand.raw[n][k], 0) / points.length / dt);
        if (dt > GAP_MS) {
          // Back in sight. What it held stays there until it is clear that the fingers are still closed.
          if (hand.held) hand.frozen ??= hand.point;
          hand.steady = still();
          hand.trace = [];
          hand.past = [];
          hand.fresh = [];
        } else {
          hand.steady.forEach((p, k) => follow(p, points[k], dt / 1000, hand.palm));
        }
        Object.assign(hand, { raw: points, world, seen: t, gap, bent, touch });
        hand.late = delay;
        const now = shape ?? { t, points };
        const last = shape ? fingers(shape.points) : here;
        const exact = touch === undefined ? last : here;
        if (!hand.past.length || now.t > hand.past.at(-1).t) {
          hand.past.push({ t: now.t, points: now.points, palm: palmOf(now.points), gap: last.gap });
        }
        while (hand.past.at(-1).t - hand.past[0].t > PAST_MS) hand.past.shift();
        hand.fresh.push({ t, gap });
        while (t - hand.fresh[0].t > PAST_MS) hand.fresh.shift();
        hand.trail.push({ t, points });
        while (t - hand.trail[0].t > 500) hand.trail.shift();
        const wasPinched = hand.pinched;
        grip(hand, t);
        if (!wasPinched && hand.pinched) hand.shut = null;
        if (hand.pinched && (touch === undefined ? hand.open === null : touch > TOUCH.shut || !hand.shut)) hand.shut = exact;
        if (hand.pinched || t < hand.quiet || dt > 120) return;
        // Fingers that open play what they pass, from the last picture in which they were closed.
        let after = here;
        if (wasPinched && hand.shut) [before, after] = [hand.shut, exact];
        // Thumb and index closing in to take hold of something do not play it on the way.
        const closing = after.gap < 0.65 && after.gap < before.gap - 0.05;
        TIPS.forEach((tip, k) => {
          if ((k < 2 && closing) || (after.bent[k] && before.bent[k])) return;
          flick(before.raw[tip], after.raw[tip], t - before.t, t, { palm: hand.palm, delay: Math.min(delay, MAX_DELAY_MS), marks: hand.marks[k], strokes: hand.strokes });
        });
      });

      hands = hands.filter((hand) => {
        if (t - hand.seen <= (hand.held ? HELD_MS : LOST_MS)) return true;
        release(hand, t, hand.point);
        emit({ type: 'lost-hand', hand });
        return false;
      });
      glide(t);
    }

    // Where the hand was in the picture of time t. With fast tracking a pinch is seen in a picture that is a little old.
    const pointThen = ({ trace }, t) => (trace.findLast((p) => p.t <= t) ?? trace[0]).point;

    // Closing or opening the fingers moves the point between them. This is where it was before they started.
    function settled(hand) {
      const { point: now } = hand;
      const past = hand.touch === undefined ? hand.past : hand.fresh;
      const way = hand.pinched ? 1 : -1;
      let i = past.length - 1;
      while (i > 0 && past.at(-1).t - past[i - 1].t < 250 && (past[i - 1].gap - past[i].gap) * way > -0.02) i--;
      const then = pointThen(hand, past[i].t);
      // A hand on the move means to be where it is now.
      return dist(then, now) < 0.7 * hand.palm ? then : now;
    }

    function grip(hand, t) {
      const { steady, gap, trace, touch } = hand;
      hand.point = mid(steady[4], steady[8]);
      trace.push({ t, point: hand.point });
      while (t - trace[0].t > 500) trace.shift();
      const shape = run(describe(hand.past, fit));
      if (touch !== undefined) hand.firm = touch > TOUCH.on ? hand.firm + 1 : 0;
      const pressed = touch === undefined ? shape > SURE : hand.firm >= TOUCH.count || (shape > SURE && touch > TOUCH.both);
      hand.open = (touch === undefined ? shape < UNSURE : touch < (gap > TOUCH.wide ? TOUCH.shut : shape > SURE ? TOUCH.gone : TOUCH.off)) ? hand.open ?? t : null;
      if (hand.open === null) hand.frozen = null;
      // Letting go takes a second picture, and a moment unless the fingers are wide open: a wrong picture must not drop anything.
      const open = hand.open !== null && t > hand.open && (t - hand.open >= OPEN_MS || gap > WIDE);
      const pinched = hand.pinched ? !open : pressed;
      if (!pinched && !hand.pinched) hand.armed ||= t - hand.since >= SURE_MS;
      if (pinched === hand.pinched) return;
      hand.pinched = pinched;
      if (pinched) {
        emit({ type: 'pinch', hand });
        if (!hand.armed) return;
        hand.held = true;
        to.down(hand.id, pointThen(hand, touch === undefined ? hand.past.at(-1).t : t), { aim: settled(hand), reach: reachOf(hand.palm), hand, t });
      } else {
        // Letting go of something plays nothing. Opening empty fingers may: that is how many people flick.
        if (release(hand, t, settled(hand))) hand.quiet = t + AFTER_PINCH_MS;
        emit({ type: 'unpinch', hand });
      }
    }

    function release(hand, t, point) {
      if (!hand.held) return false;
      hand.held = false;
      const took = to.up(hand.id, hand.frozen ?? point, { hand, t });
      hand.frozen = null;
      return took !== false;
    }

    // Where the hand was in a picture of a moment ago: between the answers before and after it, so nothing is guessed.
    function pointsAt({ trail, palm }, t) {
      const i = trail.findLastIndex((p) => p.t <= t);
      const [a, b] = [trail[Math.max(i, 0)], trail[Math.min(i + 1, trail.length - 1)]];
      const k = b.t > a.t ? clamp((t - a.t) / (b.t - a.t), 0, 1) : 0;
      // MediaPipe trembles. A point that is almost halfway between its neighbours was probably there.
      const calm = (j) => (!trail[j - 1] || !trail[j + 1] ? trail[j].points : trail[j].points.map((p, n) => {
        const m = mid(trail[j - 1].points[n], trail[j + 1].points[n]);
        return dist(m, p) < 0.06 * palm ? { x: (p.x + 2 * m.x) / 3, y: (p.y + 2 * m.y) / 3 } : p;
      }));
      const [from, to] = [calm(trail.indexOf(a)), calm(trail.indexOf(b))];
      return from.map((p, n) => ({ x: p.x + (to[n].x - p.x) * k, y: p.y + (to[n].y - p.y) * k }));
    }

    // Between two camera pictures hands and what they hold keep moving, so 30 camera pictures look like 60.
    // With `at` they are drawn where they were at that time, for a picture that is shown a little later.
    function glide(t, at = null) {
      for (const hand of hands) {
        // From when the last answer came: on a phone every answer is about a picture that is this old already.
        hand.lost = t - hand.seen - hand.late > GAP_MS;
        if (hand.lost) continue;
        // The longer ago the last picture, the less its speed says. A hand that goes out of sight ends up where it was last seen.
        const away = Math.max(0, t - hand.seen);
        const ahead = AHEAD_MS * (1 - Math.exp(-away / AHEAD_MS)) * clamp((GAP_MS - 20 + hand.late - away) / 60, 0, 1);
        const [dx, dy] = (hand.drift ?? [0, 0]).map((v) => v * ahead);
        hand.points = at === null ? hand.steady.map((p) => ({ x: p.x + dx, y: p.y + dy })) : pointsAt(hand, at);
        hand.point = mid(hand.points[4], hand.points[8]);
        if (hand.held && !hand.frozen) to.move(hand.id, hand.point, { hand, t });
      }
    }

    return {
      track, glide,
      get list() { return hands; },
      // How far the fingers are closed: 0 open, 1 a pinch.
      closed: (hand) => (hand.pinched ? 1 : clamp(1 - (hand.gap - fit.on) / 0.8, 0, 0.98)),
      setFit(next) { fit = next ?? FIT; },
      forget(t) { hands.forEach((h) => release(h, t, h.point)); hands = []; },
    };
  }

  // Which moment to show, so that there is an answer about it and mostly one after it too. Never newer than the last answer,
  // so the picture and the hands cannot part.
  function createStep() {
    const ages = []; // how old the last answer had become when a new one came
    let newest = null;
    let delay = 100;
    let shown = -Infinity;
    return {
      answer(now, seen) {
        if (newest !== null && now - newest < 500) ages.push(now - newest);
        if (ages.length > 20) ages.shift();
        newest = seen;
        if (ages.length < 5) return;
        const want = clamp([...ages].sort((a, b) => a - b)[Math.floor(ages.length * 0.85)], 40, 180);
        delay += clamp(want - delay, -3, 3); // slowly, or you see the picture stutter
      },
      at(now) { return newest === null ? null : (shown = Math.max(shown, Math.min(newest, now - delay))); },
    };
  }

  // Learns how your own pinch looks from three pinches: feed it the gap of every picture.
  function createFit(count = 3) {
    let open = 0;
    let low = null;
    const dips = [];
    return (gap) => {
      if (gap > open) open += (gap - open) * 0.3;
      if (open > 0.5 && gap < open * 0.6) low = Math.min(low ?? gap, gap);
      else if (low !== null && gap > low + 0.6 * (open - low)) { dips.push(low); low = null; }
      if (dips.length < count) return { done: dips.length };
      const closed = [...dips].sort((a, b) => a - b)[dips.length >> 1];
      const on = clamp(closed + 0.3 * (open - closed), 0.2, 0.42);
      return { done: dips.length, fit: { on, off: clamp(closed + 0.5 * (open - closed), on + 0.15, 0.7) } };
    };
  }

  const api = { PALM, FIT, palmOf, curled, reachOf, createHands, createStep, createFit };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirPointer = api;
})(globalThis);
