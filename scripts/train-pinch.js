// Trains the network in pinch.js on recordings made with record.html and writes pinch-net.js and pinch-net.json.
//   node scripts/train-pinch.js                 first half of every recording; the second half is for tests/replay.test.js
//   ONLY=mac,phone node scripts/...             the two recordings behind the network in this repository
//   ONLY=mac OUT=/tmp/net node scripts/...      one recording, somewhere else, to test on the other one
// No packages needed; about ten seconds.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const root = path.join(__dirname, '..');
const out = process.env.OUT ?? path.join(root, 'pinch-net');
// pointer.js follows the hands here. With this network, which always says 0.5, the result does not depend on the last one.
const blank = path.join(root, 'pinch-net.js');
if (!fs.existsSync(blank)) fs.writeFileSync(blank, '');
require.cache[require.resolve(blank)] = { id: blank, filename: blank, loaded: true, exports: { mean: [], scale: [], layers: [{ w: [[]], b: [0] }] } };
const { describe } = require('../pinch.js');
const { FIT, palmOf, createHands } = require('../pointer.js');
const { read, learn, handsOf, secondFrom, QUIET } = require('../tests/recordings.js');

const SEED = Number(process.env.SEED ?? 1);
const PASSES = 30; // how often every recording is seen, each time as a slightly different hand
const HIDDEN = [16, 8];
const EPOCHS = 6;
const RATE = 0.003;
const DECAY = 0.01;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
function seeded(seed) {
  return () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 2 ** 32;
}

// The pictures of every hand in order, paired the way the page does it.
function tracks(frames) {
  const hands = createHands({ to: { down() {}, move() {}, up() {} } });
  const found = new Map();
  frames.forEach((frame, f) => {
    hands.track(frame.hands, frame.t, frame.late);
    for (const { id, raw } of hands.list) {
      const h = frame.hands.findIndex((x) => x.points === raw);
      if (h < 0) continue;
      const palm = palmOf(raw);
      if (!found.has(id)) found.set(id, []);
      found.get(id).push({ f, h, t: frame.t, points: raw, palm, gap: dist(raw[4], raw[8]) / palm });
    }
  });
  return [...found.values()];
}

// A tone says that you pinched, but not exactly when. So a pinch is where the fingers were closest around a tone.
// Pictures that could be either are left out (null).
function label(part, frames) {
  const labels = frames.map((f) => f.hands.map(() => (QUIET.includes(part.id) ? 0 : null)));
  if (QUIET.includes(part.id)) return labels;
  const cues = part.cues.filter((c) => c.want === 'pinch').map((c) => ({ t: c.t, open: part.cues.find((o) => o.want === 'open' && o.t > c.t).t }));
  for (const track of tracks(frames)) {
    const open = Math.min(1.2, track.map((e) => e.gap).sort((a, b) => a - b)[Math.floor(track.length * 0.6)]);
    for (const e of track) if (e.gap > 0.62 * open) labels[e.f][e.h] = 0;
    for (const cue of cues) {
      const around = track.filter((e) => e.t > cue.t - 450 && e.t < cue.open + 300);
      const low = Math.min(...around.map((e) => e.gap));
      if (low > 0.45 * open) continue; // no pinch after this tone
      const closed = around.filter((e) => e.gap < low + 0.22 * (open - low));
      closed.forEach((e, i) => {
        labels[e.f][e.h] = 1;
        const last = closed[i - 1];
        if (!last || (part.id !== 'drag' && e.t - last.t >= 200)) return;
        for (const m of around) if (m.t > last.t && m.t < e.t) labels[m.f][m.h] = 1;
      });
    }
  }
  return labels;
}

// Another hand doing the same: turned, stretched, with other fingers, a trembling tracker, a slower camera.
function disguise(frames, fit, random) {
  const n = () => (random() + random() + random() - 1.5) * 2;
  const [turn, sx, sy, slant, noise] = [n() * 0.35, 1 + n() * 0.12, 1 + n() * 0.12, n() * 0.12, random() * 0.02];
  // Many people fold their other fingers when they pinch.
  const fold = random() < 0.35 ? 0.3 + 0.7 * random() : 1;
  const fingers = [1, 1, fold + n() * 0.06, fold + n() * 0.06, fold + n() * 0.06];
  // Two things nobody recorded, so some hands do them all the time. Neither is a pinch: a fist, where thumb and index are
  // close too, and a bent index finger with the thumb away from it.
  const pose = random();
  const fist = pose < 0.12;
  const apart = pose > 0.82 ? 0.5 + random() * 0.6 : 0;
  const aside = n() * 0.8;
  const [deep, across] = [0.1 + random() * 0.35, random()];
  let on = FIT.on;
  let off = FIT.off;
  if (random() > 0.3) { on = clamp(fit.on + n() * 0.04, 0.2, 0.45); off = clamp(fit.off + n() * 0.05, on + 0.15, 0.7); }
  let kept = frames;
  if ((frames.at(-1).t - frames[0].t) / frames.length < 50 && random() < 0.65) {
    const step = 52 + random() * 50;
    let last = -Infinity;
    kept = frames.filter((f) => f.t - last >= step && ((last = f.t), true));
  } else if (random() < 0.5) kept = frames.filter(() => random() > 0.12);
  return {
    never: fist || apart > 0, fit: { on, off },
    frames: kept.map((frame) => ({
      ...frame,
      hands: frame.hands.map(({ side, points }) => {
        const palm = palmOf(points);
        const q = points.map((p) => ({ ...p }));
        for (let k = 1; k < 21; k++) {
          const base = points[k - (k - 1) % 4];
          const long = fingers[(k - 1) >> 2];
          q[k] = { x: base.x + (points[k].x - base.x) * long, y: base.y + (points[k].y - base.y) * long };
        }
        if (fist) {
          for (const k of [5, 9, 13, 17]) {
            const [base, wrist] = [points[k], points[0]];
            const at = (up) => ({ x: base.x + (wrist.x - base.x) * up, y: base.y + (wrist.y - base.y) * up });
            [q[k + 1], q[k + 2], q[k + 3]] = [at(-0.3), at(deep * 0.4), at(deep)];
          }
          const [a, b] = [q[6], q[11]];
          q[4] = { x: a.x + (b.x - a.x) * across, y: a.y + (b.y - a.y) * across };
          q[3] = { x: (q[2].x + q[4].x) / 2, y: (q[2].y + q[4].y) / 2 };
        }
        if (apart) {
          // Away from the index tip, on the side of the thumb.
          const way = Math.atan2(points[4].y - points[12].y, points[4].x - points[12].x) + aside;
          q[4] = { x: q[8].x + Math.cos(way) * apart * palm, y: q[8].y + Math.sin(way) * apart * palm };
          q[3] = { x: (q[2].x + q[4].x) / 2, y: (q[2].y + q[4].y) / 2 };
        }
        return { side, points: q.map((p) => {
          const [x, y] = [(p.x - q[0].x) * sx + (p.y - q[0].y) * slant, (p.y - q[0].y) * sy];
          return { x: q[0].x + x * Math.cos(turn) - y * Math.sin(turn) + n() * noise * palm, y: q[0].y + x * Math.sin(turn) + y * Math.cos(turn) + n() * noise * palm };
        }) };
      }),
    })),
  };
}

function examples(parts, random) {
  const fit = learn(parts);
  const made = [];
  for (const part of parts) {
    if (part.id === 'flick') continue; // nobody can say which of these are pinches
    const frames = part.frames.map((frame) => ({ t: frame.t, late: frame.late, hands: handsOf(part, frame) }));
    const right = label(part, frames);
    frames.forEach((frame, f) => { frame.right = right[f]; });
    const passes = part.frames.length / part.ms * 1000 > 20 ? PASSES / 2 : PASSES;
    for (let pass = 0; pass < passes; pass++) {
      const seen = pass ? disguise(frames, fit, random) : { frames, fit };
      for (const track of tracks(seen.frames)) {
        track.forEach((e, i) => {
          const y = seen.never ? 0 : seen.frames[e.f].right[e.h];
          if (y === null || e.t >= secondFrom(part) || e.t - track[0].t < 120) return;
          let from = i;
          while (from > 0 && e.t - track[from - 1].t <= 360 && track[from].t - track[from - 1].t < 150) from--;
          // Fingers that come close without a pinch are what it has to learn most.
          made.push({ x: describe(track.slice(from, i + 1), seen.fit), y, weight: !y && e.gap < 0.6 ? 2.5 : 1 });
        });
      }
    }
  }
  return made;
}

// Plain backpropagation with AdamW.
function train(data, random) {
  const width = data[0].x.length;
  const mean = Array.from({ length: width }, (_, i) => data.reduce((s, d) => s + d.x[i], 0) / data.length);
  const scale = mean.map((m, i) => Math.sqrt(data.reduce((s, d) => s + (d.x[i] - m) ** 2, 0) / data.length) + 1e-3);
  const inputs = data.map((d) => Float64Array.from(d.x, (v, i) => (v - mean[i]) / scale[i]));
  const total = (y) => data.reduce((s, d) => s + (d.y === y ? d.weight : 0), 0);
  const balance = total(0) / total(1) / 2;
  const normal = () => Math.sqrt(-2 * Math.log(random() + 1e-9)) * Math.cos(2 * Math.PI * random());
  const sizes = [width, ...HIDDEN, 1];
  const layers = sizes.slice(1).map((outs, l) => {
    const ins = sizes[l];
    const zeros = () => new Float64Array((ins + 1) * outs);
    // Each row holds the weights of one neuron and then its bias.
    const w = zeros().map((_, i) => (i % (ins + 1) === ins ? 0 : normal() / Math.sqrt(ins)));
    return { ins, outs, w, grad: zeros(), first: zeros(), second: zeros() };
  });
  const order = Uint32Array.from(data, (_, i) => i);
  const BATCH = 64;
  const steps = EPOCHS * Math.ceil(order.length / BATCH);
  let step = 0;
  for (let epoch = 0; epoch < EPOCHS; epoch++) {
    for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
    for (let start = 0; start < order.length; start += BATCH) {
      const batch = order.subarray(start, start + BATCH);
      for (const k of batch) {
        const values = [inputs[k]];
        layers.forEach(({ ins, outs, w }, l) => {
          const v = values[l];
          const next = new Float64Array(outs);
          for (let j = 0; j < outs; j++) {
            let sum = w[j * (ins + 1) + ins];
            for (let i = 0; i < ins; i++) sum += w[j * (ins + 1) + i] * v[i];
            next[j] = l < layers.length - 1 ? Math.tanh(sum) : 1 / (1 + Math.exp(-sum));
          }
          values.push(next);
        });
        const { y, weight } = data[k];
        let error = [(values.at(-1)[0] - (y ? 0.97 : 0.03)) * weight * (y ? balance : 1) / batch.length];
        for (let l = layers.length - 1; l >= 0; l--) {
          const { ins, outs, w, grad } = layers[l];
          const v = values[l];
          const back = new Float64Array(ins);
          for (let j = 0; j < outs; j++) {
            grad[j * (ins + 1) + ins] += error[j];
            for (let i = 0; i < ins; i++) { grad[j * (ins + 1) + i] += error[j] * v[i]; back[i] += error[j] * w[j * (ins + 1) + i]; }
          }
          error = back.map((e, i) => e * (1 - v[i] * v[i]));
        }
      }
      step++;
      const rate = RATE / 2 * (1 + Math.cos(Math.PI * step / steps));
      for (const { ins, w, grad, first, second } of layers) {
        for (let i = 0; i < w.length; i++) {
          first[i] = 0.9 * first[i] + 0.1 * grad[i];
          second[i] = 0.999 * second[i] + 0.001 * grad[i] ** 2;
          w[i] -= rate * (first[i] / (1 - 0.9 ** step) / (Math.sqrt(second[i] / (1 - 0.999 ** step)) + 1e-8) + (i % (ins + 1) === ins ? 0 : DECAY * w[i]));
          grad[i] = 0;
        }
      }
    }
  }
  const short = (v) => Number(v.toPrecision(5));
  return {
    mean: mean.map(short), scale: scale.map(short),
    layers: layers.map(({ ins, outs, w }) => {
      const rows = Array.from({ length: outs }, (_, j) => Array.from(w.subarray(j * (ins + 1), (j + 1) * (ins + 1)), short));
      return { w: rows.map((row) => row.slice(0, ins)), b: rows.map((row) => row[ins]) };
    }),
  };
}

const recordings = read().filter(({ name }) => !process.env.ONLY || process.env.ONLY.split(',').includes(name.slice(0, -5)));
if (!recordings.length) throw new Error('No recordings found. Make one with record.html and put it in recordings/.');
const random = seeded(SEED * 7919 + 3);
for (let i = 0; i < 9; i++) random();
const data = recordings.flatMap(({ parts }) => examples(parts, random));
const net = train(data, random);
const text = JSON.stringify(net);
fs.writeFileSync(`${out}.json`, `${text}\n`);
fs.writeFileSync(`${out}.js`, `// Made by scripts/train-pinch.js. Do not edit.\n(function (root) {\n  const net = ${text};\n  if (typeof module !== 'undefined') module.exports = net;\n  else root.AirPinchNet = net;\n})(globalThis);\n`);
console.log(`${data.length} examples, ${data.filter((d) => d.y).length} of them pinches, from ${recordings.map((r) => r.name).join(' and ')}. Wrote ${out}.js and ${out}.json`);
