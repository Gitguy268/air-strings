// The printed racket: made pictures of the strip with a known tilt, size, noise and motion blur.
const test = require('node:test');
const assert = require('node:assert/strict');
const { AR } = require('../vendor/js-aruco2/aruco.js');
const { createReader, poseOf, inkAt, HALF, APART } = require('../markers.js');
const { seeded } = require('./hand.js');

const [W, H] = [640, 360];
const F = 0.9 * W;
const turn = (yaw, pitch, roll) => {
  const [a, b, c] = [yaw, pitch, roll].map((d) => d * Math.PI / 180);
  const [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)];
  // columns: where the strip's x, y and back point, for the camera (x right, y down, z away)
  return { x: [ca * cc + sa * sb * sc, cb * sc, -sa * cc + ca * sb * sc], y: [-ca * sc + sa * sb * cc, cb * cc, sa * sc + ca * sb * cc], z: [sa * cb, -sb, ca * cb] };
};

// Draws the 110 x 50 mm strip with markers `ids`, its middle at (x, y, z) in mm. `move` is how far it goes in px while the picture is taken.
function photo({ x = 0, y = 0, z = 420, yaw = 0, pitch = 0, roll = 0, ids = [0, 1], move = 0, noise = 4, random }) {
  const r = turn(yaw, pitch, roll);
  const data = new Uint8ClampedArray(W * H * 4);
  const steps = move ? 9 : 1;
  const shade = (px, py) => {
    const ray = [(px - W / 2) / F, (py - H / 2) / F, 1];
    const k = (x * r.z[0] + y * r.z[1] + z * r.z[2]) / (ray[0] * r.z[0] + ray[1] * r.z[1] + ray[2] * r.z[2]);
    const p = [ray[0] * k - x, ray[1] * k - y, ray[2] * k - z];
    const [u, v] = [p[0] * r.x[0] + p[1] * r.x[1] + p[2] * r.x[2], p[0] * r.y[0] + p[1] * r.y[1] + p[2] * r.y[2]];
    if (Math.abs(u) > 55 || Math.abs(v) > 25) return 105 + 25 * Math.sin(px * 0.07) * Math.cos(py * 0.05);
    for (const id of ids) {
      const c = id % 2 ? APART : -APART;
      if (Math.abs(u - c) <= HALF && Math.abs(v) <= HALF) return inkAt(id, (u - c + HALF) / HALF / 2, (v + HALF) / HALF / 2) ? 215 : 35;
    }
    return 215;
  };
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      let sum = 0;
      for (let s = 0; s < steps; s++) sum += shade(i + (steps > 1 ? move * (s / (steps - 1) - 0.5) : 0), j);
      const v = sum / steps + (random() + random() - 1) * noise * 2;
      data.set([v, v, v, 255], (j * W + i) * 4);
    }
  }
  return { width: W, height: H, data };
}

test('place, size and tilt are read from a sharp picture', (c) => {
  const random = seeded(2);
  const errors = [];
  for (const [yaw, pitch, roll] of [[0, 0, 0], [25, 0, 0], [-30, 10, 5], [10, -25, -20], [0, 35, 90]]) {
    const image = photo({ x: 30, y: -20, yaw, pitch, roll, random });
    const seen = createReader(AR).read(image, 0);
    assert.deepEqual(seen.map((m) => m.id).sort(), [0, 1]);
    const pose = poseOf(seen, W, H);
    assert.ok(Math.hypot(pose.x - (W / 2 + 30 / 420 * F), pose.y - (H / 2 - 20 / 420 * F)) < 2.5, 'place');
    assert.ok(Math.abs(pose.away - 0.42) < 0.03, `distance ${pose.away}`);
    const { z } = turn(yaw, pitch, roll);
    const off = Math.acos(Math.min(1, -(pose.normal.x * z[0] + pose.normal.y * z[1] + pose.normal.z * z[2]))) * 180 / Math.PI;
    errors.push(off);
    assert.ok(off < 12, `tilt off by ${off.toFixed(1)} degrees`);
  }
  c.diagnostic(`tilt off by ${errors.map((e) => e.toFixed(1)).join(', ')} degrees`);
});

test('the other face is recognised, and an empty picture shows nothing', () => {
  const random = seeded(3);
  const back = poseOf(createReader(AR).read(photo({ ids: [2, 3], random }), 0), W, H);
  assert.equal(back.front, false);
  const reader = createReader(AR);
  for (let i = 0; i < 5; i++) assert.equal(reader.read(photo({ ids: [], x: 900, random }), i * 33).length, 0);
});

test('a swing that blurs the markers is followed much further than sharp reading alone', (c) => {
  const random = seeded(4);
  const alone = new AR.Detector({ dictionaryName: 'RACKET', maxHammingDistance: 2 });
  let [sharp, all, wrong, frames] = [0, 0, 0, 0];
  const blurs = {};
  for (const top of [14, 22, 30]) {
    const reader = createReader(AR);
    let x = -170;
    for (let i = 0; i < 12; i++) {
      // Speeds up, then slows down. The shutter is open for half of each frame.
      const speed = top * Math.sin(Math.PI * Math.min(1, i / 11));
      x += speed * 420 / F * 2;
      const image = photo({ x, yaw: 10, move: speed, random });
      const seen = reader.read(image, i * 33);
      const pose = seen.length ? poseOf(seen, W, H) : null;
      frames++;
      const key = `${Math.floor(speed / 8) * 8}+ px`;
      blurs[key] ??= [0, 0, 0];
      blurs[key][2]++;
      if (alone.detect(image).some((m) => m.id < 2)) { sharp++; blurs[key][0]++; }
      if (pose) {
        all++;
        blurs[key][1]++;
        if (Math.hypot(pose.x - (W / 2 + x / 420 * F), pose.y - H / 2) > 12) wrong++;
      }
    }
  }
  c.diagnostic(`read in ${all} of ${frames} pictures, js-aruco2 alone ${sharp}; per blur (alone, with ours, of): ${JSON.stringify(blurs)}; ${wrong} in the wrong place`);
  assert.ok(all > sharp);
  assert.ok(all / frames > 0.8);
  assert.ok(wrong <= 1);
});
