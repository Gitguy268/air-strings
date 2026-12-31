const test = require('node:test');
const assert = require('node:assert/strict');
const { createFollower, squareOf, into, outOf, crop, cutOf, half } = require('../fast.js').engine();

const [W, H] = [320, 240];
// A hand in shares of the picture, as MediaPipe gives it, and a picture that needs no pixels.
const hand = (x = 0, side = 'Right') => ({ side, world: [], points: Array.from({ length: 21 }, (_, i) => ({ x: 0.4 + x + 0.01 * (i % 5) + 0.002 * i, y: 0.7 - 0.02 * i })) });
const picture = (t) => ({ t, grey: new Uint8Array(W * H).fill(90), width: W, height: H });
const say = (doubt, move = 0) => async (crops, points, n) => Float32Array.from({ length: n * 63 }, (_, i) => (i % 63 < 42 ? (i % 63 % 2 ? 0 : move) : Math.log(doubt)));
const near = (a, b, by = 1e-4) => assert.ok(Math.abs(a - b) < by, `${a} is not ${b}`);

test('points go into the square around a hand and back', () => {
  const p = Float32Array.from(hand().points.flatMap(({ x, y }) => [x * W, y * H]));
  const s = squareOf(p);
  outOf(into(p, s), s).forEach((v, i) => near(v, p[i], 1e-3));
  // Fingers up: the wrist lies below the middle finger.
  const q = into(p, s);
  assert.ok(q[1] > q[19]);
});

test('a crop shows what is there, and black outside the picture', () => {
  const grey = Uint8Array.from({ length: W * H }, (_, i) => (i % W) * 255 / W);
  const s = { x: 160, y: 120, rx: 40, ry: 0, dx: 0, dy: 40 };
  near(crop({ grey, width: W, height: H }, s)[0], 120 / W, 0.01);
  assert.equal(crop({ grey, width: W, height: H }, { ...s, x: -100 })[0], 0);
});

test('thumb and index finger are cut out exactly as for training', () => {
  const [width, height] = [200, 150];
  const grey = Uint8Array.from({ length: width * height }, (_, i) => { const [x, y] = [i % width, Math.floor(i / width)]; return x * 7 + y * 13 + Math.floor(x * y / 9); });
  const p = Float32Array.from({ length: 42 }, (_, k) => { const i = k >> 1; return k % 2 ? 120 - i * 29 % 83 + 0.2 * i : 60 + i * 37 % 71 + 0.3 * i; });
  const cut = cutOf({ grey, width, height }, p);
  // What cut() in scripts/prepare-touch.py makes of the same picture.
  [[0, 0, 149], [5, 40, 62], [20, 20, 221], [31, 32, 204], [50, 10, 106], [63, 63, 38]].forEach(([j, i, want]) => near(cut[j * 64 + i] * 255, want, 3));
});

test('a picture of half the size is the mean of four', () => {
  assert.deepEqual([...half({ grey: Uint8Array.from([0, 4, 10, 10, 4, 8, 10, 14]), width: 4, height: 2 }).grey], [4, 11]);
});

test('every hand gets a touch from three moments, once for each picture, and keeps it when a new answer comes', async () => {
  const fed = [];
  const feel = async (cuts, n) => { fed.push([0, 1, 2].map((k) => Math.round(cuts[k * 4096 + 2080] * 255))); return Array.from({ length: n }, () => fed.length / 100); };
  const f = createFollower(say(0.05), feel);
  // Every picture is a little brighter, so its brightness tells when it was made.
  const film = (t) => { const [width, height] = [W * 2, H * 2]; const fine = { grey: new Uint8Array(width * height).fill(t / 4 + 10), width, height }; return { t, ...half(fine), fine }; };
  const light = (t) => Math.round(t / 4 + 10);
  await f.picture(film(0));
  let got = await f.answer([hand()], 0);
  assert.deepEqual(fed, [[light(0), light(0), light(0)]]); // nothing older yet
  for (const t of [32, 64, 96, 128, 160]) got = await f.picture(film(t));
  assert.deepEqual(fed.at(-1), [light(160), light(96), light(32)]);
  assert.equal(got.hands[0].touch, 0.06);
  got = await f.answer([hand()], 128);
  assert.equal(fed.length, 6);
  assert.equal(got.hands[0].touch, 0.06);
});

test('a touch that was seen decides about the pinch, and the shape of the fingers does not', () => {
  const { createHands } = require('../pointer.js');
  const scripted = require('./hand.js');
  const log = [];
  const hands = createHands({ to: { down: (id, p, { t }) => log.push(['down', t]), move() {}, up: (id, p, { t }) => log.push(['up', t]) } });
  // Fingers that look closed all the time, and touch from picture 20 to 30.
  for (let i = 0; i < 50; i++) hands.track([{ side: 'Right', points: scripted.hand(scripted.seeded(3), { x: 400, y: 300, gap: 0.2, mid: true, noise: 0 }).points, touch: i >= 20 && i < 30 ? 0.97 : 0.03 }], i * 33);
  assert.equal(log.length, 2);
  assert.ok(log[0][1] <= 22 * 33 && log[1][1] >= 30 * 33 && log[1][1] <= 34 * 33, JSON.stringify(log));
});

test('fingers that are wide apart let go though the touch is in doubt, and narrow ones hold on', () => {
  const { createHands } = require('../pointer.js');
  const scripted = require('./hand.js');
  const lets = (gap) => {
    const events = [];
    const hands = createHands({ to: { down() {}, move() {}, up() {} }, emit: (e) => events.push(e.type) });
    for (let i = 0; i < 50; i++) {
      const open = i >= 30;
      hands.track([{ side: 'Right', points: scripted.hand(scripted.seeded(3), { x: 400, y: 300, gap: open ? gap : 0.2, mid: true, noise: 0 }).points, touch: i < 20 ? 0 : open ? 0.55 : 0.97 }], i * 33);
    }
    return events.at(-1) === 'unpinch';
  };
  assert.equal(lets(1.1), true);
  assert.equal(lets(0.5), false);
});

test('a late answer catches up with the newest picture', async () => {
  let runs = 0;
  const f = createFollower((...all) => { runs++; return say(0.05, 0.1)(...all); });
  for (const t of [0, 33, 66, 100]) assert.equal(await f.picture(picture(t)), null);
  const got = await f.answer([hand()], 0);
  assert.equal(runs, 3);
  assert.equal(got.t, 100);
  assert.ok(got.hands[0].points[8].x > hand().points[8].x + 0.01);
  assert.equal((await f.picture(picture(133))).t, 133);
  // Whether it pinches is decided by the answer itself.
  assert.equal(got.hands[0].shape.t, 0);
  assert.deepEqual(got.hands[0].shape.points, hand().points);
});

test('an unsure network leaves it to MediaPipe', async () => {
  const f = createFollower(say(0.6));
  await f.picture(picture(0));
  await f.picture(picture(33));
  assert.equal(await f.answer([hand()], 0), null);
});

test('it never goes back in time, and lets go when no answer comes', async () => {
  const f = createFollower(say(0.05));
  for (const t of [0, 33, 66]) await f.picture(picture(t));
  await f.answer([hand()], 33);
  assert.equal(await f.answer([hand(0.2)], 0), null);
  assert.equal(await f.picture(picture(50)), null);
  assert.equal(await f.answer([hand()], 40), null); // a picture it never saw
  assert.equal((await f.picture(picture(99))).hands.length, 1);
  assert.equal(await f.picture(picture(900)), null);
});

test('two hands stay two hands', async () => {
  const f = createFollower(say(0.05));
  await f.picture(picture(0));
  const got = await f.answer([hand(0, 'Left'), hand(0.3)], 0);
  assert.deepEqual(got.hands.map((h) => h.side), ['Left', 'Right']);
});

test('when MediaPipe loses a hand it holds on for a moment, but only while it is sure', async () => {
  for (const [doubt, kept] of [[0.05, true], [0.25, false]]) {
    const f = createFollower(say(doubt));
    await f.picture(picture(0));
    await f.answer([hand()], 0);
    await f.picture(picture(33));
    assert.equal((await f.answer([], 33)).hands.length, 1);
    assert.equal(Boolean(await f.picture(picture(66))), kept);
    if (!kept) assert.deepEqual((await f.answer([], 66)).hands, []);
    assert.equal(await f.picture(picture(600)), null);
  }
});

test('with fast tracking the last answer decides about the pinch, and the points about the place', () => {
  const { createHands } = require('../pointer.js');
  const { momentOf } = require('../clips.js');
  const scripted = require('./hand.js');
  const random = scripted.seeded(3);
  const at = (x, gap) => scripted.hand(random, { x, y: 300, gap, mid: true, noise: 0 }).points;
  const run = (gapOf) => {
    const log = [];
    const hands = createHands({ to: { down: (id, p, { t }) => log.push(['down', t]), move() {}, up: (id, p, { t }) => log.push(['up', t]) } });
    // Pictures every 33 ms, an answer about every third one. The hand itself seems to close all the time.
    for (let i = 0; i < 40; i++) {
      const base = Math.max(0, i - i % 3 - 3);
      hands.track([{ side: 'Right', points: at(400 + i * 5, 0.05), shape: { t: base * 33, points: at(400 + base * 5, gapOf(base)) } }], i * 33);
    }
    return { log, x: hands.list[0].steady[8].x, moment: momentOf(hands.list[0].past.at(-1).points) };
  };
  const open = run(() => 1);
  assert.deepEqual(open.log, []);
  assert.equal(open.moment, 1); // Time reads the fingers from the answer too
  const { log, x } = run((base) => (base > 14 ? 0.05 : 1));
  assert.deepEqual(log.map(([what]) => what), ['down']);
  assert.ok(x > 560); // where the points are, not where the answer was
});

test('with fast tracking a string that you pinch, pull a little and let go sounds, though the pinch is seen late', () => {
  const { createAir } = require('../strings.js');
  const scripted = require('./hand.js');
  let notes = 0;
  const air = createAir((e) => { if (e.type === 'play') notes++; });
  const string = air.add({ x: 400, y: 100 }, { x: 400, y: 500 });
  // Fingers close on the string at picture 30, pull it 20 px aside at once and open at picture 60.
  const xOf = (i) => 400 + 4 * Math.min(5, Math.max(0, i - 30));
  const shut = (i) => i >= 30 && i < 60;
  const at = (i, gap) => scripted.hand(scripted.seeded(3), { x: xOf(i), y: 300, gap, mid: true, noise: 0 }).points;
  // 60 pictures per second, an answer about every fifth one that comes five later. The network hardly sees the fingers move.
  for (let i = 0; i < 90; i++) {
    const base = Math.max(0, i - i % 5 - 5);
    air.track([{ side: 'Right', points: at(i, shut(i) ? 0.5 : 0.6), shape: { t: base * 1000 / 60, points: at(base, shut(base) ? 0.05 : 0.9) } }], i * 1000 / 60);
  }
  assert.equal(notes, 1);
  assert.deepEqual([air.strings.length, string.a.x, string.b.x], [1, 400, 400]);
});

test('a short pinch on a string plucks it, and holding it still for a while does not', () => {
  const { createAir } = require('../strings.js');
  const scripted = require('./hand.js');
  for (const [pictures, notes] of [[8, 1], [40, 0]]) {
    let played = 0;
    const air = createAir((e) => { if (e.type === 'play') played++; });
    air.add({ x: 400, y: 100 }, { x: 400, y: 500 });
    for (let i = 0; i < 80; i++) air.track([{ side: 'Right', points: scripted.hand(scripted.seeded(3), { x: 400, y: 300, gap: 0.2, mid: true, noise: 0 }).points, touch: i >= 20 && i < 20 + pictures ? 0.97 : 0.03 }], i * 33);
    assert.equal(played, notes, `${pictures} pictures`);
  }
});
