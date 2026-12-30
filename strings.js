// The instrument without the page: notes, strings, hands and the synthesized pluck.
// A classic script, so index.html also works when opened straight from a folder.
(function (root) {
  'use strict';

  // Positions are in a frame whose long edge is 1280, so notes do not depend on camera or window size.
  const LONG_EDGE = 1280;
  const NOTES = 24;
  // Fitted to the four lengths shown in the original video: 228 = Ab5, 386 = Ab4, 517 = Ab3, 563 = G3.
  const SHORTEST = 112;
  const PX_PER_NOTE = 29.64;
  const REMOVE_BELOW = 60;

  // Gap between thumb and index as a share of the palm. Measured on 460 photos: 0.25 sees 90% of real
  // pinches and takes 1% of open hands for one. A held pinch reads wider when the hand turns.
  const PINCH_ON = 0.25;
  const PINCH_OFF = 0.45;
  const PINCH_WIDE = 0.8;
  const GRAB_END = 44;
  const GRAB_BODY = 26;
  // Speeds are for a palm of 100 px, so a hand close to the camera plays the same as one further away.
  const PALM = 100;
  const MIN_SPEED = 260;
  const BOW_SPEED = 60;
  const REPLUCK_MS = 100;
  const HAND_JUMP = 260;
  const HAND_LOST_MS = 200;
  const HOLDING_LOST_MS = 450;
  const AFTER_PINCH_MS = 250;
  const MAX_DELAY_MS = 40;
  const TIPS = [4, 8, 12, 16, 20];

  const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SCALES = {
    hirajoshi: [0, 2, 3, 7, 8],
    major: [0, 2, 4, 7, 9],
    minor: [0, 3, 5, 7, 10],
    suspended: [0, 2, 5, 7, 10],
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const mid = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

  const lengthFor = (index) => SHORTEST + (NOTES - 1 - index) * PX_PER_NOTE;

  const noteOf = (midi, index = 0) => ({
    index,
    midi,
    name: NAMES[midi % 12] + (Math.floor(midi / 12) - 1),
    freq: 440 * 2 ** ((midi - 69) / 12),
  });

  function noteAt(index, scale = 'hirajoshi') {
    const i = clamp(index, 0, NOTES - 1);
    return noteOf(36 + 12 * Math.floor(i / 5) + SCALES[scale][i % 5], i);
  }

  const noteFor = (length, scale) => noteAt(Math.round(NOTES - 1 - (length - SHORTEST) / PX_PER_NOTE), scale);

  // Where the path p→q crosses the string a–b: `along` the string and `when` on the path, both 0–1.
  function crossing(p, q, a, b) {
    const side = (o) => (b.x - a.x) * (o.y - a.y) - (b.y - a.y) * (o.x - a.x);
    const from = side(p);
    const to = side(q);
    if (from < 0 === to < 0) return null;
    const when = from / (from - to);
    const hit = { x: p.x + (q.x - p.x) * when, y: p.y + (q.y - p.y) * when };
    const along = project(hit, a, b);
    return along < 0 || along > 1 ? null : { along, when, way: Math.sign(to - from) };
  }

  function project(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  }

  const pointAt = (s, u) => ({ x: s.a.x + (s.b.x - s.a.x) * u, y: s.a.y + (s.b.y - s.a.y) * u });

  const away = (p, s) => dist(p, pointAt(s, clamp(project(p, s.a, s.b), 0, 1)));

  // How far a pulled string is stretched, as a pitch ratio: tighter is higher, as on a guitar.
  function bendRatio(s) {
    if (!s.bend) return 1;
    return clamp((dist(s.a, s.bend) + dist(s.bend, s.b)) / (dist(s.a, s.b) || 1), 1, 1.13);
  }

  // A hand turned towards or away from the camera shows a short palm but keeps its width, and the reverse.
  const palmOf = (h) => Math.max(dist(h[0], h[9]), 1.2 * dist(h[5], h[17])) || 1;
  const curled = (h, tip) => (tip === 4 ? dist(h[4], h[17]) < dist(h[2], h[17]) : dist(h[tip], h[0]) < dist(h[tip - 2], h[0]));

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

  function createAir(emit = () => {}) {
    const strings = [];
    let hands = [];
    let scale = 'hirajoshi';
    let nextId = 1;
    let nextHand = 1;
    let bowed = false;
    let pulling = true;

    const length = (s) => dist(s.a, s.b);
    // A string with a `step` keeps that step of the scale whatever its length.
    const tune = (s) => { s.note = s.step === undefined ? noteFor(length(s), scale) : noteAt(s.step, scale); };

    function add(a, b, more = {}) {
      const s = {
        ...more, id: nextId++, a: { ...a }, b: { ...b }, bend: null, bow: null, hitAt: -Infinity, hit: null };
      tune(s);
      strings.push(s);
      return s;
    }

    function remove(s) {
      const at = strings.indexOf(s);
      if (at < 0) return;
      strings.splice(at, 1);
      emit({ type: 'remove', string: s });
    }

    function play(s, speed, along, t, delay = 0) {
      s.hitAt = t;
      s.hit = { t, speed, along };
      emit({ type: 'play', string: s, speed, along, delay });
    }

    // One fingertip or pointer moved from p to q in dt milliseconds, `delay` ms ago.
    // `marks` remembers per string whether this fingertip has been clear of it since it last played it.
    function path(p, q, dt, t, { palm = PALM, delay = 0, marks = null } = {}) {
      const speed = dist(p, q) / Math.max(dt, 1) * 1000 * PALM / palm;
      if (bowed) return bow(p, q, speed, palm, t);
      if (marks) {
        for (const s of strings) {
          if (!marks.has(s)) marks.set(s, { t, clear: false, expect: 0 });
          const mark = marks.get(s);
          if (t - mark.t > 150) mark.expect = 0;
          if (away(p, s) > palm * 0.1) mark.clear = true;
        }
      }
      if (speed < MIN_SPEED) return;
      // The camera is late, so by now the finger has moved on along the same line.
      const reach = 1 + delay / Math.max(dt, 1);
      const now = { x: p.x + (q.x - p.x) * reach, y: p.y + (q.y - p.y) * reach };
      const hits = [];
      for (const s of strings) {
        if (s.bend) continue;
        const c = crossing(p, now, s.a, s.b);
        if (!c) continue;
        const mark = marks?.get(s);
        if (mark?.expect === c.way) {
          // Already played ahead of the camera; this is the camera catching up.
          if (c.when * reach <= 1) Object.assign(mark, { expect: 0, clear: false });
          continue;
        }
        if (t - s.hitAt < REPLUCK_MS || (mark && !mark.clear)) continue;
        marks?.set(s, { t, clear: false, expect: c.when * reach > 1 ? c.way : 0 });
        hits.push({ s, ...c });
      }
      hits.sort((x, y) => x.when - y.when);
      // Strings crossed within one camera frame sound one after another, as a strum does.
      for (const h of hits) play(h.s, speed, h.along, t, (h.when - hits[0].when) * dt * reach / 1000);
    }

    function bow(p, q, speed, palm, t) {
      if (speed < BOW_SPEED) return;
      for (const s of strings) {
        const u = project(q, s.a, s.b);
        const c = crossing(p, q, s.a, s.b) ?? (u > 0 && u < 1 && away(q, s) < palm * 0.3 ? { along: u } : null);
        if (!c || s.bend) continue;
        s.bow = { t };
        emit({ type: 'bow', string: s, speed, along: c.along });
      }
    }

    function grab(p) {
      let best = null;
      for (const s of strings) {
        for (const part of ['a', 'b']) {
          const d = dist(p, s[part]);
          if (d < GRAB_END && (!best || d < best.d)) best = { string: s, part, d };
        }
      }
      if (best) return best;
      for (const s of strings) {
        const u = project(p, s.a, s.b);
        const d = dist(p, pointAt(s, u));
        if (u > 0 && u < 1 && !s.bend && d < GRAB_BODY && (!best || d < best.d)) best = { string: s, part: 'bend', d };
      }
      return best;
    }

    function drag(grip, p) {
      grip.string[grip.part] = { x: p.x, y: p.y };
      if (grip.part !== 'bend') tune(grip.string);
    }

    function drop(grip, t) {
      const s = grip.string;
      if (!strings.includes(s)) return;
      if (grip.part === 'bend') {
        if (!s.bend) return;
        const along = clamp(project(s.bend, s.a, s.b), 0.02, 0.98);
        const pulled = dist(s.bend, pointAt(s, along));
        s.bend = null;
        if (pulled > 6) play(s, clamp(pulled * 40, MIN_SPEED, 6000), along, t);
      } else if (hands.some((h) => h.grip?.string === s)) {
        return; // the other hand still holds it
      } else if (length(s) < REMOVE_BELOW) {
        remove(s);
      } else {
        emit({ type: 'let-go', string: s, length: length(s) });
      }
    }

    function release(hand, t) {
      const { grip } = hand;
      hand.grip = null;
      if (grip) drop(grip, t);
    }

    function pinch(hand) {
      if (!pulling) return;
      hand.grip = grab(hand.point);
      if (hand.grip) return;
      const other = hands.find((h) => h !== hand && h.pinched && !h.grip);
      if (!other) return;
      const s = add(other.point, hand.point);
      other.grip = { string: s, part: 'a' };
      hand.grip = { string: s, part: 'b' };
      emit({ type: 'pull', string: s });
    }

    // Which known hand is which found one: the pairing with the least total distance.
    // Greedy pairing would swap two hands that pass each other.
    function pair(found, t) {
      const cost = ({ points, side }, hand) => {
        const ahead = Math.min(t - hand.seen, 100) / 1000;
        const wrist = hand.steady[0];
        const d = Math.hypot(points[0].x - wrist.x - wrist.vx * ahead, points[0].y - wrist.y - wrist.vy * ahead);
        const jump = Math.max(HAND_JUMP, 2.5 * hand.palm);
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

    // One camera frame: up to two hands, each { points: 21 in MediaPipe order, side }, seen at time t.
    // `delay` is how many ms ago that was.
    function track(found, t, delay = 0) {
      const match = pair(found, t);
      found.forEach(({ points, side, world }, i) => {
        const palmNow = palmOf(points);
        const gap = dist(points[4], points[8]) / palmNow;
        const bent = TIPS.map((tip) => curled(points, tip));
        let hand = match[i];
        if (!hand) {
          hand = {
            id: nextHand++, side, world, seen: t, palm: palmNow, raw: points, points, gap, bent,
            steady: points.map((p) => ({ x: p.x, y: p.y, vx: 0, vy: 0 })), marks: TIPS.map(() => new WeakMap()),
            pinched: false, open: 0, quiet: 0, grip: null, point: mid(points[4], points[8]),
          };
          hands.push(hand);
          emit({ type: 'new-hand', hand });
          grip(hand, t);
          return;
        }
        const dt = t - hand.seen;
        if (dt <= 0) return;
        const before = { raw: hand.raw, gap: hand.gap, bent: hand.bent };
        hand.palm += (palmNow - hand.palm) * 0.3;
        hand.steady.forEach((p, k) => follow(p, points[k], dt / 1000, hand.palm));
        Object.assign(hand, { raw: points, world, seen: t, gap, bent });
        const wasPinched = hand.pinched;
        grip(hand, t);
        if (hand.pinched || wasPinched || t < hand.quiet || dt > 120) return;
        // Thumb and index closing in to take hold of a string do not pluck it on the way.
        const closing = gap < 0.65 && gap < before.gap - 0.05;
        TIPS.forEach((tip, k) => {
          if ((k < 2 && closing) || (bent[k] && before.bent[k])) return;
          path(before.raw[tip], points[tip], dt, t, { palm: hand.palm, delay: Math.min(delay, MAX_DELAY_MS), marks: hand.marks[k] });
        });
      });

      hands = hands.filter((hand) => {
        if (t - hand.seen <= (hand.grip ? HOLDING_LOST_MS : HAND_LOST_MS)) return true;
        release(hand, t);
        emit({ type: 'lost-hand', hand });
        return false;
      });
      glide(t);
    }

    // Closing needs one clear frame. Letting go needs three in a row or one that is wide open.
    function grip(hand, t) {
      const { steady, gap, pinched } = hand;
      hand.open = gap > PINCH_OFF ? hand.open + 1 : 0;
      hand.pinched = pinched ? hand.open < 3 && gap < PINCH_WIDE : gap < PINCH_ON;
      hand.point = mid(steady[4], steady[8]);
      if (hand.pinched && !pinched) {
        emit({ type: 'pinch', hand });
        pinch(hand);
      } else if (pinched && !hand.pinched) {
        hand.quiet = t + AFTER_PINCH_MS;
        release(hand, t);
        emit({ type: 'unpinch', hand });
      }
    }

    // Between two camera frames hands and what they hold keep moving, so 30 camera frames look like 60.
    function glide(t) {
      for (const hand of hands) {
        const ahead = clamp(t - hand.seen, 0, 50) / 1000;
        hand.points = hand.steady.map((p) => ({ x: p.x + p.vx * ahead, y: p.y + p.vy * ahead }));
        hand.point = mid(hand.points[4], hand.points[8]);
        if (hand.grip) drag(hand.grip, hand.point);
      }
      for (const s of strings) {
        if (!s.bow || t - s.bow.t < 100) continue;
        s.bow = null;
        emit({ type: 'bow-end', string: s });
      }
    }

    function clear() {
      strings.length = 0;
      nextId = 1;
      for (const hand of hands) Object.assign(hand, { grip: null, marks: TIPS.map(() => new WeakMap()) });
    }

    function harp(width, height) {
      clear();
      const first = clamp(Math.ceil(NOTES - 1 - (height * 0.8 - SHORTEST) / PX_PER_NOTE), 5, NOTES - 1);
      const count = Math.min(15, NOTES - first);
      for (let i = 0; i < count; i++) {
        const x = width * (0.07 + 0.86 * i / Math.max(1, count - 1));
        const y = height * 0.04 + 12;
        add({ x, y }, { x, y: y + lengthFor(first + i) });
      }
    }

    return {
      strings, add, remove, path, grab, drag, drop, track, glide, clear, harp, play,
      get hands() { return hands; },
      setScale(name) { scale = name; strings.forEach(tune); },
      setBowed(on) { bowed = on; },
      setPulling(on) { pulling = on; },
      forgetHands(t) { hands.forEach((h) => release(h, t)); hands = []; },
    };
  }

  // Karplus–Strong (1983): a burst of noise runs round a delay line and is averaged on every lap.
  // `force` 0–1 sets the brightness of the burst, `along` 0–1 is where the string was hit.
  // Play the result at `rate`: whole-sample delays alone would be out of tune on high notes.
  function pluck(freq, force, along, sampleRate, random = Math.random) {
    const lap = Math.max(2, Math.floor(sampleRate / freq - 0.5));
    const line = new Float32Array(lap);
    // Run the filter over the noise twice so the burst joins up at its ends without a click.
    const noise = Float32Array.from({ length: lap }, () => random() * 2 - 1);
    const cutoff = clamp(freq * 2 + 600 + 9000 * force * force, 0, sampleRate * 0.45);
    const smooth = Math.exp(-2 * Math.PI * cutoff / sampleRate);
    let low = 0;
    for (let i = 0; i < lap * 2; i++) line[i % lap] = low = noise[i % lap] + (low - noise[i % lap]) * smooth;

    // Hitting a string at 1/n of its length silences every nth overtone.
    const offset = Math.round(clamp(Math.min(along, 1 - along), 0.06, 0.5) * lap);
    const burst = line.map((v, i) => v - line[(i - offset + lap) % lap]);
    const mean = burst.reduce((a, b) => a + b, 0) / lap;
    const peak = burst.reduce((m, v) => Math.max(m, Math.abs(v - mean)), 1e-6);

    const seconds = clamp(5 - freq / 500, 1.8, 5);
    const loss = 10 ** (-3 / (freq * seconds));
    const out = new Float32Array(Math.ceil(sampleRate * seconds));
    let previous = 0;
    for (let i = 0; i < out.length; i++) {
      if (i < lap) { out[i] = (burst[i] - mean) / peak; continue; }
      const lapAgo = out[i - lap];
      out[i] = loss * 0.5 * (lapAgo + previous);
      previous = lapAgo;
    }
    return { samples: out, rate: freq * (lap + 0.5) / sampleRate };
  }

  const api = {
    LONG_EDGE, NOTES, REMOVE_BELOW, SCALES, noteOf, noteAt, noteFor, lengthFor, crossing, pointAt, bendRatio, palmOf, curled, createAir, pluck,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirStrings = api;
})(globalThis);
