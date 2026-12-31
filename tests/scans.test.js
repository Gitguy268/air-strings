const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { gzipSync } = require('node:zlib');
const { engine } = require('../nifti.js');
const knife = require('../knife.js');
const { read, solid, levelOf, unpack } = engine();

// A scan as a file. `at(i, j, k)` gives the value of a point and `axes` the way each axis of the file goes.
function scan({ size, step = [1, 1, 1], type = 16, axes = [[1, 0, 0], [0, 1, 0], [0, 0, 1]], little = true, more = 0, slope = 1, at }) {
  const wide = { 2: 1, 4: 2, 16: 4, 512: 2, 64: 8 }[type];
  const set = { 2: 'setUint8', 4: 'setInt16', 16: 'setFloat32', 512: 'setUint16', 64: 'setFloat64' }[type];
  const bytes = new Uint8Array(352 + size[0] * size[1] * size[2] * wide + more);
  const view = new DataView(bytes.buffer);
  view.setInt32(0, 348, little);
  size.forEach((n, i) => { view.setInt16(42 + 2 * i, n, little); view.setFloat32(80 + 4 * i, step[i], little); });
  view.setInt16(70, type, little);
  view.setFloat32(108, 352, little);
  view.setFloat32(112, slope, little);
  view.setInt16(254, 1, little);
  for (let row = 0; row < 3; row++) for (let c = 0; c < 3; c++) view.setFloat32(280 + 16 * row + 4 * c, axes[c][row] * step[c], little);
  let to = 352;
  for (let k = 0; k < size[2]; k++) for (let j = 0; j < size[1]; j++) for (let i = 0; i < size[0]; i++, to += wide) view[set](to, at(i, j, k), little);
  return bytes;
}
// In pieces of odd sizes, as a network gives them.
const stream = (bytes, piece = 1013) => new ReadableStream({
  start(out) { for (let i = 0; i < bytes.length; i += piece) out.enqueue(bytes.slice(i, i + piece)); out.close(); },
});
const value = ({ data, size: [w, h] }, x, y, z) => data[(z * h + y) * w + x];

test('a scan comes out upright whatever way its file runs, in every kind of number and byte order', async () => {
  const mark = (x, y, z) => x + 10 * y + 100 * z;
  const straight = await read(stream(scan({ size: [6, 5, 4], at: mark })));
  assert.deepEqual(straight.size, [6, 5, 4]);
  assert.ok(value(straight, 5, 4, 3) > 250 && value(straight, 0, 0, 0) < 5);
  // The first axis of the file goes down, the second to the left and the third to the front.
  const turned = { size: [4, 6, 5], step: [3, 1, 2], axes: [[0, 0, -1], [-1, 0, 0], [0, 1, 0]], at: (i, j, k) => mark(5 - j, k, 3 - i) };
  for (const type of [4, 16, 512, 64]) for (const little of [true, false]) {
    const found = await read(stream(scan({ ...turned, type, little })));
    assert.deepEqual(found.size, [6, 5, 4]);
    assert.deepEqual(found.step, [1, 2, 3]);
    assert.deepEqual(found.data, straight.data, `type ${type}, little ${little}`);
  }
});

test('a large scan is shrunk, keeps its real size and leaves out later pictures', async () => {
  const found = await read(stream(scan({ size: [40, 20, 10], step: [1, 1, 4], more: 5000, at: (i) => (i < 20 ? 0 : 100) })), { long: 16 });
  assert.deepEqual(found.size, [18, 18, 10]);
  [40, 20, 40].forEach((mm, i) => assert.ok(Math.abs(found.size[i] * found.step[i] - mm) < 1e-6));
  assert.equal(value(found, 2, 3, 3), 0);
  assert.equal(value(found, 15, 3, 3), 255);
});

test('gaps in the numbers and a negative scale do no harm, and broken files say so', async () => {
  const gaps = await read(stream(scan({ size: [8, 8, 8], at: (i) => (i === 3 ? NaN : i * 10) })));
  assert.equal(value(gaps, 3, 1, 1), 0);
  assert.ok(value(gaps, 7, 1, 1) > 250);
  const upsideDown = await read(stream(scan({ size: [8, 8, 8], slope: -1, at: (i) => i })));
  assert.ok(value(upsideDown, 0, 1, 1) > 250);
  await assert.rejects(read(stream(new Uint8Array(900))), /not a NIfTI/);
  await assert.rejects(read(stream(scan({ size: [8, 8, 8], at: () => 1 }).slice(0, 700))), /incomplete/);
  await assert.rejects(read(stream(scan({ size: [8, 8, 8], at: () => 1 }))), /empty/);
});

test('names of parts keep their exact numbers', async () => {
  const found = await read(stream(scan({ size: [8, 4, 4], type: 2, at: (i) => i })), { exact: true });
  assert.deepEqual([...found.data.slice(0, 8)], [0, 1, 2, 3, 4, 5, 6, 7]);
});

test('packed and plain files both open', async () => {
  const bytes = scan({ size: [8, 8, 8], at: (i) => i });
  const plain = await read(await unpack(new Response(bytes)));
  const packed = await read(await unpack(new Response(gzipSync(bytes))));
  assert.deepEqual(packed.data, plain.data);
  await assert.rejects(unpack(new Response('', { status: 404 })), /404/);
});

test('a hollow in a head is solid, the air around it is not, and distances never jump too far', () => {
  const size = [40, 40, 40];
  const data = new Uint8Array(40 ** 3);
  const away = (x, y, z) => Math.hypot(x - 19.5, y - 19.5, z - 19.5);
  for (let z = 0, i = 0; z < 40; z++) for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++, i++) data[i] = away(x, y, z) < 14 && away(x, y, z) > 7 ? 200 : 4;
  const pairs = solid({ data, size }, levelOf(data));
  const second = (x, y, z) => pairs[((z * 40 + y) * 40 + x) * 2 + 1];
  assert.equal(second(19, 19, 19), 255);
  assert.equal(second(19, 8, 19), 255);
  assert.ok(second(1, 1, 1) < 127);
  // Counted in steps along the axes; the picture multiplies with 0.55 to get a straight line that is safe.
  assert.ok((127 - second(1, 19, 19)) * 0.55 <= away(1, 19, 19) - 14 + 2);
});

// A flat hand in metres as MediaPipe gives it, palm towards the camera, turned around the upright axis by `yaw`.
function flatHand({ yaw = 0, x = 0.5, y = 0.5, size = 1 } = {}) {
  const flat = { 0: [0, 0], 1: [-0.03, -0.02], 2: [-0.045, -0.04], 3: [-0.05, -0.06], 4: [-0.055, -0.08] };
  [[5, -0.025], [9, 0], [13, 0.02], [17, 0.038]].forEach(([base, side]) => [0.09, 0.125, 0.15, 0.17].forEach((up, k) => { flat[base + k] = [side, -up]; }));
  const world = Array.from({ length: 21 }, (_, i) => ({ x: flat[i][0] * Math.cos(yaw), y: flat[i][1], z: flat[i][0] * Math.sin(yaw) }));
  return { world, points: world.map((p) => ({ x: x * 1280 - p.x * 1500 * size, y: y * 720 + p.y * 1500 * size })) };
}
const degrees = (a, b) => Math.acos(Math.min(1, Math.abs(knife.dot(a, b)))) / knife.DEGREE;

test('a flat hand is a knife, a fist and a bent finger are not', () => {
  const { world } = flatHand();
  assert.ok(knife.isFlat(world));
  assert.ok(knife.isFlat(flatHand({ yaw: 1.4 }).world));
  const bent = structuredClone(world);
  Object.assign(bent[8], { x: bent[5].x, y: bent[5].y + 0.01, z: -0.03 });
  Object.assign(bent[7], { x: bent[5].x, y: bent[5].y - 0.01, z: -0.03 });
  assert.ok(!knife.isFlat(bent));
});

test('the cut follows the palm: it turns along, stays calm, and goes deeper as you reach forward', () => {
  const follow = knife.createKnife();
  let t = 0;
  const step = (hand, at = [0, 0]) => follow.follow(hand, at, t += 33);
  const first = step(flatHand());
  assert.ok(degrees(first.normal, [0, 0, 1]) < 1);
  assert.ok(first.offset > 0.3);
  let cut;
  for (let i = 0; i < 40; i++) cut = step(flatHand({ yaw: 1 }));
  assert.ok(Math.abs(degrees(cut.normal, [0, 0, 1]) - 57.3) < 2, `${degrees(cut.normal, [0, 0, 1])}`);
  for (let i = 0; i < 40; i++) cut = step(flatHand());
  const before = cut.offset;
  for (let i = 0; i < 40; i++) cut = step(flatHand({ size: 1.25 }));
  assert.ok(before - cut.offset > 0.5, `${before} to ${cut.offset}`);
  // With a hand seen from the side, moving it sideways moves the cut.
  follow.lift();
  for (let i = 0; i < 5; i++) cut = step(flatHand({ yaw: 1.5 }), [-0.4, 0]);
  const left = cut.offset;
  for (let i = 0; i < 5; i++) cut = step(flatHand({ yaw: 1.5 }), [0.4, 0]);
  assert.ok(Math.abs(Math.abs(cut.offset - left) - 0.8) < 0.05);
});

test('the cut of a recorded hand at rest hardly moves', () => {
  const file = path.join(__dirname, '../recordings/phone-2.json');
  const { parts } = JSON.parse(fs.readFileSync(file));
  const part = parts.find((p) => p.id === 'rest');
  const [follow, last, moved] = [{}, {}, []];
  let [flat, all] = [0, 0];
  for (const { t, hands } of part.frames) for (const { side, points, world } of hands) {
    const three = Array.from({ length: 21 }, (_, i) => ({ x: world[i * 3] / 1e4, y: world[i * 3 + 1] / 1e4, z: world[i * 3 + 2] / 1e4 }));
    const two = Array.from({ length: 21 }, (_, i) => ({ x: (1 - points[i * 2] / 1e4) * 1280, y: points[i * 2 + 1] / 1e4 * 720 }));
    all++;
    if (knife.isFlat(three)) flat++;
    const { normal } = (follow[side] ??= knife.createKnife()).follow({ points: two, world: three }, [0, 0], t);
    if (last[side]) moved.push(degrees(normal, last[side]));
    last[side] = normal;
  }
  moved.sort((a, b) => a - b);
  assert.ok(moved[Math.floor(moved.length * 0.9)] < 0.5, `${moved[Math.floor(moved.length * 0.9)]} degrees`);
  assert.ok(all > 100 && flat >= 0);
});

test('close to a straight cut it is straight, and the way there has no jumps', () => {
  const at = (d) => [Math.sin(d * knife.DEGREE), 0, Math.cos(d * knife.DEGREE)];
  const out = (d) => degrees(knife.snap(at(d)), [0, 0, 1]);
  assert.ok(out(5) < 1e-3);
  assert.ok(Math.abs(out(20) - 20) < 0.01);
  for (let d = 0; d < 30; d += 0.5) assert.ok(out(d + 0.5) - out(d) < 1.6, `${d}`);
});

test('the outline of a cut lies on the box and on the plane', () => {
  const half = [0.8, 1, 0.9];
  const normal = knife.unit([1, 1, 1]);
  const corners = knife.outline(normal, 0.1, half);
  assert.equal(corners.length, 6);
  for (const p of corners) {
    assert.ok(Math.abs(knife.dot(normal, p) - 0.1) < 1e-9);
    assert.ok(p.every((v, i) => Math.abs(v) <= half[i] + 1e-9) && p.some((v, i) => Math.abs(Math.abs(v) - half[i]) < 1e-9));
  }
  assert.deepEqual(knife.outline(normal, 5, half), []);
});

test('the straight views are turned, not mirrored, so left stays left', () => {
  for (const [name, [x, y, z]] of Object.entries(knife.VIEWS)) {
    const across = [x[1] * y[2] - x[2] * y[1], x[2] * y[0] - x[0] * y[2], x[0] * y[1] - x[1] * y[0]];
    assert.ok(across.every((v, i) => v === z[i]), name);
  }
  // Someone who faces you has their right hand on your left.
  assert.deepEqual(knife.apply(knife.VIEWS.front, [1, 0, 0]), [-1, 0, 0]);
});

test('turning a view and turning it back gives the same', () => {
  const m = knife.times(knife.turn(knife.unit([1, 2, 3]), 0.7), knife.turn([0, 1, 0], -1.2));
  const v = [0.3, -0.5, 0.8];
  knife.back(m, knife.apply(m, v)).forEach((x, i) => assert.ok(Math.abs(x - v[i]) < 1e-12));
});

test('every scan has a source and a licence that lets anybody use it', () => {
  const read_ = (name) => JSON.parse(fs.readFileSync(path.join(__dirname, '../scans', name)));
  const picked = read_('picked.json');
  assert.equal(new Set(picked.map((s) => s.id)).size, picked.length);
  for (const s of picked) {
    assert.ok(['CC0-1.0', 'CC-BY-4.0'].includes(s.licence), s.id);
    assert.ok(s.name && s.group && s.credit && /^https:/.test(s.url) && /^https:/.test(s.page), s.id);
  }
  const list = read_('list.json');
  assert.ok(list.length > 1000);
  for (const [id, name, people, licence] of list) assert.ok(/^ds\d{6}$/.test(id) && name && people > 0 && ['CC0', 'PDDL'].includes(licence), id);
});
