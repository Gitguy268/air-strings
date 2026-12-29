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

  const PINCH_ON = 0.25;
  const PINCH_OFF = 0.35;
  const GRAB_END = 44;
  const GRAB_BODY = 26;
  const MIN_SPEED = 200;
  const REPLUCK_MS = 60;
  const HAND_JUMP = 260;
  const HAND_LOST_MS = 200;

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

  function noteFor(length, scale = 'hirajoshi') {
    const index = clamp(Math.round(NOTES - 1 - (length - SHORTEST) / PX_PER_NOTE), 0, NOTES - 1);
    const midi = 36 + 12 * Math.floor(index / 5) + SCALES[scale][index % 5];
    return {
      index,
      name: NAMES[midi % 12] + (Math.floor(midi / 12) - 1),
      freq: 440 * 2 ** ((midi - 69) / 12),
    };
  }

  // Where the path p→q crosses the string a–b: `along` the string and `when` on the path, both 0–1.
  function crossing(p, q, a, b) {
    const side = (o) => (b.x - a.x) * (o.y - a.y) - (b.y - a.y) * (o.x - a.x);
    const from = side(p);
    const to = side(q);
    if (from < 0 === to < 0) return null;
    const when = from / (from - to);
    const hit = { x: p.x + (q.x - p.x) * when, y: p.y + (q.y - p.y) * when };
    const along = project(hit, a, b);
    return along < 0 || along > 1 ? null : { along, when };
  }

  function project(p, a, b) {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    return ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1);
  }

  const pointAt = (s, u) => ({ x: s.a.x + (s.b.x - s.a.x) * u, y: s.a.y + (s.b.y - s.a.y) * u });

  // How far a pulled string is stretched, as a pitch ratio: tighter is higher, as on a guitar.
  function bendRatio(s) {
    if (!s.bend) return 1;
    return clamp((dist(s.a, s.bend) + dist(s.bend, s.b)) / (dist(s.a, s.b) || 1), 1, 1.13);
  }

  function createAir(emit = () => {}) {
    const strings = [];
    let hands = [];
    let scale = 'hirajoshi';
    let nextId = 1;
    let nextHand = 1;

    const length = (s) => dist(s.a, s.b);
    const tune = (s) => { s.note = noteFor(length(s), scale); };

    function add(a, b) {
      const s = { id: nextId++, a: { ...a }, b: { ...b }, bend: null, hitAt: -Infinity, hit: null };
      tune(s);
      strings.push(s);
      return s;
    }

    function play(s, speed, along, t, delay = 0) {
      s.hitAt = t;
      s.hit = { t, speed, along };
      emit({ type: 'play', string: s, speed, along, delay });
    }

    // One fingertip or pointer moved from p to q in dt milliseconds.
    function path(p, q, dt, t) {
      const speed = dist(p, q) / Math.max(dt, 1) * 1000;
      if (speed < MIN_SPEED) return;
      const hits = [];
      for (const s of strings) {
        if (s.bend || t - s.hitAt < REPLUCK_MS) continue;
        const c = crossing(p, q, s.a, s.b);
        if (c) hits.push({ s, ...c });
      }
      hits.sort((x, y) => x.when - y.when);
      // Strings crossed within one camera frame sound one after another, as a strum does.
      for (const h of hits) play(h.s, speed, h.along, t, (h.when - hits[0].when) * dt / 1000);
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
      const at = strings.indexOf(s);
      if (at < 0) return;
      if (grip.part === 'bend') {
        if (!s.bend) return;
        const along = clamp(project(s.bend, s.a, s.b), 0.02, 0.98);
        const pulled = dist(s.bend, pointAt(s, along));
        s.bend = null;
        if (pulled > 6) play(s, clamp(pulled * 40, MIN_SPEED, 6000), along, t);
      } else if (hands.some((h) => h.grip?.string === s)) {
        return; // the other hand still holds it
      } else if (length(s) < REMOVE_BELOW) {
        strings.splice(at, 1);
        emit({ type: 'remove', string: s });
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
      hand.grip = grab(hand.point);
      if (hand.grip) return;
      const other = hands.find((h) => h !== hand && h.pinched && !h.grip);
      if (!other) return;
      const s = add(other.point, hand.point);
      other.grip = { string: s, part: 'a' };
      hand.grip = { string: s, part: 'b' };
      emit({ type: 'pull', string: s });
    }

    // One camera frame: a list of hands, each 21 points in MediaPipe order.
    function track(found, t) {
      const pairs = [];
      found.forEach((points, i) => hands.forEach((hand) => {
        const d = dist(points[0], hand.points[0]);
        if (d < HAND_JUMP) pairs.push({ i, hand, d });
      }));
      pairs.sort((x, y) => x.d - y.d);
      const match = new Map();
      for (const { i, hand } of pairs) {
        if (!match.has(i) && ![...match.values()].includes(hand)) match.set(i, hand);
      }

      found.forEach((points, i) => {
        let hand = match.get(i);
        const isNew = !hand;
        if (isNew) {
          hand = { id: nextHand++, points, seen: t, pinched: false, grip: null, point: mid(points[4], points[8]) };
          hands.push(hand);
          emit({ type: 'new-hand', hand });
        }
        const before = hand.points;
        const dt = t - hand.seen;
        const wasPinched = hand.pinched;
        const at = mid(points[4], points[8]);
        hand.gap = dist(points[4], points[8]) / (dist(points[0], points[9]) || 1);
        hand.pinched = hand.gap < (wasPinched ? PINCH_OFF : PINCH_ON);
        // Half-way smoothing hides tracker jitter at the ends of a held string.
        hand.point = wasPinched && hand.pinched ? mid(hand.point, at) : at;
        hand.points = points;
        hand.seen = t;

        if (hand.pinched && !wasPinched) {
          emit({ type: 'pinch', hand });
          pinch(hand);
        } else if (hand.pinched && hand.grip) {
          drag(hand.grip, hand.point);
        } else if (wasPinched && !hand.pinched) {
          release(hand, t);
        } else if (!hand.pinched && !isNew) {
          for (const tip of [4, 8, 12, 16, 20]) path(before[tip], points[tip], dt, t);
        }
      });

      hands = hands.filter((hand) => {
        if (t - hand.seen <= HAND_LOST_MS) return true;
        release(hand, t);
        emit({ type: 'lost-hand', hand });
        return false;
      });
    }

    function clear() {
      strings.length = 0;
      nextId = 1;
      for (const hand of hands) hand.grip = null;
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
      strings, add, path, grab, drag, drop, track, clear, harp, play,
      get hands() { return hands; },
      setScale(name) { scale = name; strings.forEach(tune); },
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

  const api = { LONG_EDGE, REMOVE_BELOW, SCALES, noteFor, lengthFor, crossing, pointAt, bendRatio, createAir, pluck };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirStrings = api;
})(globalThis);
