// The instrument without the page: notes, strings, hands and the synthesized pluck.
// A classic script, so index.html also works when opened straight from a folder.
(function (root) {
  'use strict';
  const { PALM, palmOf, curled, createHands } = typeof module !== 'undefined' ? require('./pointer.js') : root.AirPointer;

  // Positions are in a frame whose long edge is 1280, so notes do not depend on camera or window size.
  const LONG_EDGE = 1280;
  const NOTES = 24;
  // Fitted to the four lengths shown in the original video: 228 = Ab5, 386 = Ab4, 517 = Ab3, 563 = G3.
  const SHORTEST = 112;
  const PX_PER_NOTE = 29.64;
  const REMOVE_BELOW = 60;
  const PLUCK_SPEED = 900;
  const PLUCK_MS = 700; // a hand that pinches a string and lets go within this time plucks it, also without pulling

  const GRAB_END = 44;
  const GRAB_BODY = 26;
  // Speeds are for a palm of 100, as in pointer.js.
  const MIN_SPEED = 260;
  const BOW_SPEED = 60;
  const REPLUCK_MS = 100;
  const STROKE_MS = 250; // fingers of one hand that follow each other through a string this soon play it once
  const HOLD_MS = 150; // a pinch lasts this long before it pulls a new string

  const NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
  const SCALES = {
    hirajoshi: [0, 2, 3, 7, 8],
    major: [0, 2, 4, 7, 9],
    minor: [0, 3, 5, 7, 10],
    suspended: [0, 2, 5, 7, 10],
  };

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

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

  function createAir(emit = () => {}) {
    const strings = [];
    const held = new Map(); // pointer id → { p, from, pull, grip, off, draft }
    let scale = 'hirajoshi';
    let nextId = 1;
    let bowed = false;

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

    // `way` is the side it was crossed from, 1 or -1.
    function play(s, speed, along, t, delay = 0, way = 1) {
      s.hitAt = t;
      s.hit = { t, speed, along };
      emit({ type: 'play', string: s, speed, along, delay, way });
    }

    // One fingertip or pointer moved from p to q in dt milliseconds, `delay` ms ago.
    // `marks` remembers per string whether this fingertip has been clear of it since it last played it, and `strokes`
    // which finger of the hand passed it last, which way and when.
    function path(p, q, dt, t, { palm = PALM, delay = 0, marks = null, strokes = null } = {}) {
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
        const stroke = strokes?.get(s);
        strokes?.set(s, { t, way: c.way, finger: marks });
        if (stroke && stroke.finger !== marks && stroke.way === c.way && t - stroke.t < STROKE_MS) continue;
        hits.push({ s, ...c });
      }
      hits.sort((x, y) => x.when - y.when);
      // Strings crossed within one camera frame sound one after another, as a strum does.
      for (const h of hits) play(h.s, speed, h.along, t, (h.when - hits[0].when) * dt * reach / 1000, h.way);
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

    // What a pointer at p would take: an end first, else the middle. `reach` makes it easier for hands.
    function grab(p, reach = 0) {
      const [end, body] = [Math.max(GRAB_END, reach), Math.max(GRAB_BODY, reach * 0.6)];
      let best = null;
      for (const s of strings) {
        for (const part of ['a', 'b']) {
          const d = dist(p, s[part]);
          if (d < end && (!best || d < best.d)) best = { string: s, part, d };
        }
      }
      if (best) return best;
      for (const s of strings) {
        const u = project(p, s.a, s.b);
        const d = dist(p, pointAt(s, u));
        if (u > 0 && u < 1 && !s.bend && d < body && (!best || d < best.d)) best = { string: s, part: 'bend', d };
      }
      return best;
    }

    function drag(grip, p) {
      grip.string[grip.part] = { x: p.x, y: p.y };
      if (grip.part !== 'bend') tune(grip.string);
    }

    function drop(grip, t, plucks) {
      const s = grip.string;
      if (!strings.includes(s)) return;
      if (grip.part === 'bend') {
        if (!s.bend) return;
        const along = clamp(project(s.bend, s.a, s.b), 0.02, 0.98);
        const pulled = dist(s.bend, pointAt(s, along));
        s.bend = null;
        if (pulled > 6 || plucks) play(s, clamp(pulled * 40, plucks ? PLUCK_SPEED : MIN_SPEED, 6000), along, t);
      } else if ([...held.values()].some((h) => h.grip?.string === s)) {
        return; // another hand or finger still holds it
      } else if (length(s) < (s.least ?? REMOVE_BELOW)) {
        remove(s);
      } else {
        delete s.least;
        emit({ type: 'let-go', string: s, length: length(s) });
      }
    }

    // For playing together: is a hand or pointer on it, and the other side moved it. With `step` it keeps that note.
    const holds = (s) => [...held.values()].some((h) => h.grip?.string === s);
    function change(s, [a, b], step) {
      Object.assign(s, { a, b });
      if (step !== undefined) s.step = step;
      tune(s);
    }

    // What lights up under a pointer before it presses.
    function targetAt(p, reach) {
      const grip = grab(p, reach);
      if (!grip) return null;
      const { string: s, part } = grip;
      return { key: `${s.id} ${part}`, line: part === 'bend' ? [s.a, s.b] : [s[part]] };
    }

    // A mouse, a finger on the screen or a pinching hand. `aim` is where it meant to press; `pull` is how far it has to
    // move in an empty spot before it makes a string, `hold` for how long it has to press, and `least` how long that string must be to stay.
    function down(id, p, { aim = p, reach = 0, pull = Infinity, hold = 0, least, t = 0 } = {}) {
      const grip = grab(aim, reach);
      const others = [...held.values()];
      const me = { p, from: p, pull, since: t + hold, plucks: hold ? t + PLUCK_MS : 0, least, grip, off: { x: 0, y: 0 }, draft: false };
      const put = (h, string, part, q) => { h.grip = { string, part }; h.off = { x: string[part].x - q.x, y: string[part].y - q.y }; };
      held.set(id, me);
      if (grip) {
        const at = grip.part === 'bend' ? pointAt(grip.string, project(aim, grip.string.a, grip.string.b)) : grip.string[grip.part];
        me.off = { x: at.x - p.x, y: at.y - p.y };
        return;
      }
      const draft = others.find((h) => h.draft);
      const other = others.find((h) => !h.grip);
      if (draft) {
        // Somebody is pulling a string with one hand: the second hand takes the loose end.
        draft.draft = false;
        draft.grip.string.a = { ...p };
        tune(draft.grip.string);
        put(me, draft.grip.string, 'a', p);
      } else if (other) {
        const s = add(other.p, p);
        put(other, s, 'a', other.p);
        put(me, s, 'b', p);
        emit({ type: 'pull', string: s });
      }
    }

    // True while it holds something.
    function move(id, p, { t = Infinity } = {}) {
      const h = held.get(id);
      if (!h) return false;
      h.p = p;
      if (h.grip) { drag(h.grip, { x: p.x + h.off.x, y: p.y + h.off.y }); return true; }
      if (dist(h.from, p) < h.pull || t < h.since) return false;
      h.grip = { string: add(h.from, p, { least: h.least }), part: 'b' };
      h.draft = true;
      emit({ type: 'pull', string: h.grip.string });
      return true;
    }

    function up(id, p, { t }) {
      const h = held.get(id);
      if (!h) return false;
      if (h.grip) move(id, p);
      held.delete(id);
      if (h.grip) drop(h.grip, t, t < h.plucks);
      return !!h.grip;
    }

    // In place of the strings, something else can take the hands: a mode, or a button on the screen.
    let taker = null;
    const mine = { down: (id, p, more) => down(id, p, { ...more, pull: more.hand.palm * 0.5, hold: HOLD_MS, least: clamp(more.hand.palm * 0.8, 90, 140) }), move, up };
    const hands = createHands({
      to: Object.fromEntries(['down', 'move', 'up'].map((what) => [what, (...all) => (taker ?? mine)[what](...all)])),
      flick: path,
      emit,
    });

    function glide(t, at) {
      hands.glide(t, at);
      for (const s of strings) {
        if (!s.bow || t - s.bow.t < 100) continue;
        s.bow = null;
        emit({ type: 'bow-end', string: s });
      }
    }

    function clear() {
      strings.length = 0;
      held.clear();
    }

    // The strings as plain values, for undo.
    const save = () => strings.map(({ a, b, step }) => ({ a: { ...a }, b: { ...b }, step }));
    function load(list) {
      clear();
      for (const { a, b, step } of list) add(a, b, step === undefined ? {} : { step });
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
      strings, add, remove, change, holds, path, targetAt, drag, down, move, up, glide, clear, save, load, harp, play, mine,
      track: hands.track, closed: hands.closed, setFit: hands.setFit, forgetHands: hands.forget,
      get hands() { return hands.list; },
      setScale(name) { scale = name; strings.forEach(tune); },
      setBowed(on) { bowed = on; },
      setTaker(next) { taker = next; },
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
    LONG_EDGE, NOTES, REMOVE_BELOW, SCALES, noteOf, noteAt, noteFor, lengthFor, crossing, pointAt, bendRatio, createAir, pluck,
  };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirStrings = api;
})(globalThis);
