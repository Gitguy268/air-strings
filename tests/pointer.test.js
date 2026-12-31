const test = require('node:test');
const assert = require('node:assert/strict');
const { createAir } = require('../strings.js');
const { createFit } = require('../pointer.js');
const { hand, seeded } = require('./hand.js');

const FRAME = 1000 / 30;

// Shows hands picture by picture. A pose is { x, y, gap }, where x, y is the point between thumb and index.
function setup(seed = 1) {
  const log = [];
  const air = createAir((e) => log.push({ ...e, at: s.t }));
  const random = seeded(seed);
  const pose = ({ x, y, gap = 1, ...more }) => hand(random, { gap, curl: [12, 16, 20], ...more, x, y, mid: true });
  const s = {
    air, log, t: 0,
    count: (type) => log.filter((e) => e.type === type).length,
    show(...poses) { s.t += FRAME; air.track(poses.map(pose), s.t); },
    hold(n, ...poses) { for (let i = 0; i < n; i++) s.show(...poses); },
    // Closes or opens over four pictures, as a hand does.
    pinch(at) { for (const gap of [0.8, 0.55, 0.3, 0.12]) s.show({ ...at, gap }); },
    open(at) { for (const gap of [0.3, 0.6, 0.9, 1]) s.show({ ...at, gap }); },
    go(from, to, n = 12, more = {}) { for (let i = 1; i <= n; i++) s.show({ x: from.x + (to.x - from.x) * i / n, y: from.y + (to.y - from.y) * i / n, gap: 0.12, ...more }); },
  };
  return s;
}
const [A, B] = [{ x: 300, y: 300 }, { x: 686, y: 300 }];
const near = (p, q, most) => assert.ok(Math.hypot(p.x - q.x, p.y - q.y) < most, `${JSON.stringify(p)} is not near ${JSON.stringify(q)}`);

test('one hand pulls a string: pinch, move, open', () => {
  const s = setup();
  s.hold(8, A);
  s.pinch(A);
  assert.equal(s.air.strings.length, 0);
  s.go(A, B);
  s.hold(4, { ...B, gap: 0.12 });
  s.open(B);
  assert.equal(s.air.strings.length, 1);
  near(s.air.strings[0].a, A, 25);
  near(s.air.strings[0].b, B, 25);
});

test('two hands pull a string, whichever comes first and however late the second is', () => {
  for (const late of [0, 3, 40]) {
    const s = setup();
    s.hold(8, A, B);
    for (const gap of [0.6, 0.12]) s.show({ ...A, gap }, B);
    s.hold(late, { ...A, gap: 0.12 }, B);
    for (const gap of [0.6, 0.12]) s.show({ ...A, gap: 0.12 }, { ...B, gap });
    assert.equal(s.air.strings.length, 1, `${late} pictures late`);
    near(s.air.strings[0].a, A, 25);
    near(s.air.strings[0].b, B, 25);
  }
});

test('the second hand can take the loose end of a string that one hand is pulling', () => {
  const s = setup();
  const C = { x: 200, y: 560 };
  s.hold(8, A, C);
  for (const gap of [0.6, 0.12]) s.show({ ...A, gap }, C);
  for (let i = 1; i <= 10; i++) s.show({ x: A.x + 38 * i, y: A.y, gap: 0.12 }, C);
  assert.equal(s.air.strings.length, 1);
  for (const gap of [0.6, 0.12, 0.12]) s.show({ ...B, gap: 0.12 }, { ...C, gap });
  assert.equal(s.air.strings.length, 1);
  near(s.air.strings[0].a, C, 25);
});

test('a quick pinch and release in an empty spot leaves nothing behind', () => {
  const s = setup();
  s.hold(8, A);
  for (let i = 0; i < 5; i++) { s.pinch(A); s.open(A); }
  assert.equal(s.count('pinch'), 5);
  assert.equal(s.air.strings.length, 0);
});

test('a pinch takes what was aimed at, though closing the fingers moves the point, and what lit up is what you get', () => {
  let wrong = 0;
  for (let seed = 1; seed <= 40; seed++) {
    const s = setup(seed);
    const at = { x: 640, y: 300 };
    s.air.add({ x: 640, y: 300 }, { x: 640, y: 700 });
    // Another end lies where the fingers slide to.
    s.air.add({ x: 700, y: 330 }, { x: 900, y: 700 });
    s.hold(8, at);
    const lit = s.air.targetAt(s.air.hands[0].point, 55);
    [0.8, 0.55, 0.3, 0.12].forEach((gap, i) => s.show({ x: at.x + 11 * (i + 1), y: at.y + 6 * (i + 1), gap }));
    let taken = null;
    const before = s.air.save();
    s.go({ x: 684, y: 324 }, { x: 684, y: 100 });
    s.air.save().forEach((string, i) => { if (Math.abs(string.a.y - before[i].a.y) > 100) taken = `${s.air.strings[i].id} a`; });
    if (taken !== lit.key || taken !== '1 a') wrong++;
  }
  assert.equal(wrong, 0);
});

test('opening the fingers does not drag the thing along', () => {
  const s = setup();
  const string = s.air.add(A, B);
  s.hold(8, B);
  s.pinch(B);
  const C = { x: 800, y: 420 };
  s.go(B, C);
  s.hold(6, { ...C, gap: 0.12 });
  const held = { ...string.b };
  [0.3, 0.6, 0.9, 1].forEach((gap, i) => s.show({ x: C.x - 10 * (i + 1), y: C.y + 8 * (i + 1), gap }));
  near(string.b, held, 6);
});

test('out of sight for less than a second: it waits where it is and goes on', () => {
  const s = setup();
  const string = s.air.add(A, B);
  s.hold(8, B);
  s.pinch(B);
  s.go(B, { x: 700, y: 400 }, 6);
  const at = { ...string.b };
  for (let i = 0; i < 24; i++) { s.show(); s.air.glide(s.t + 16); }
  assert.deepEqual(string.b, at);
  s.hold(6, { x: 760, y: 420, gap: 0.12 });
  assert.ok(string.b.x > at.x + 30, 'it follows the hand again');
  assert.equal(s.count('let-go'), 0);
});

test('opened while out of sight, or gone for good: it stays where it was last seen', () => {
  for (const back of [true, false]) {
    const s = setup();
    const string = s.air.add(A, B);
    s.hold(8, B);
    s.pinch(B);
    s.go(B, { x: 700, y: 400 }, 6);
    const at = { ...string.b };
    s.hold(12);
    if (back) s.hold(4, { x: 800, y: 480, gap: 1 }); else s.hold(30);
    near(string.b, at, 1);
    assert.equal(s.count('let-go'), 1);
  }
});

test('a hand that comes into view pinched or for a moment only takes nothing', () => {
  const s = setup();
  s.air.add(A, B);
  s.go(B, { x: 900, y: 500 }, 10); // pinched from the first picture
  assert.equal(s.count('let-go'), 0);
  assert.deepEqual(s.air.save()[0].b, B);
  s.hold(40);
  s.show(B);
  s.show({ ...B, gap: 0.1 }); // flashes up
  s.go(B, { x: 900, y: 500 }, 10);
  assert.deepEqual(s.air.save()[0].b, B);
});

test('a mode or a button can take the hands over from the strings', () => {
  const s = setup();
  const got = [];
  s.air.setTaker({ down: (id, p, { reach }) => got.push(['down', reach]), move: () => {}, up: () => got.push(['up']) });
  s.hold(8, A);
  s.pinch(A);
  s.go(A, B);
  s.open(B);
  assert.equal(s.air.strings.length, 0);
  assert.deepEqual(got.map((g) => g[0]), ['down', 'up']);
  assert.ok(got[0][1] >= 40 && got[0][1] <= 80);
});

test('three pinches teach the page how your pinch looks', () => {
  // Somebody whose fingers never come closer than 0.38 in the picture, and somebody with a tight pinch.
  for (const [closed, open] of [[0.38, 1.3], [0.08, 1]]) {
    const learn = createFit();
    let last = null;
    for (let k = 0; k < 4; k++) for (let i = 0; i < 20; i++) last = learn(i < 10 ? open : closed + (i % 2) * 0.02);
    assert.equal(last.done, 3);
    assert.ok(last.fit.on > closed && last.fit.on < open * 0.6, JSON.stringify(last.fit));
    assert.ok(last.fit.off > last.fit.on && last.fit.off < open);
  }
  const learn = createFit();
  let last = null;
  for (let i = 0; i < 100; i++) last = learn(1 + 0.1 * Math.sin(i));
  assert.equal(last.done, 0);
});

test('on a slow phone a hand is not lost between two answers, only when they stop', () => {
  const { createHands } = require('../pointer.js');
  const { hand, seeded } = require('./hand.js');
  const hands = createHands({ to: { down() {}, move() {}, up() {} } });
  // An answer every 84 ms, each about a picture of 156 ms ago, as measured on an iPhone.
  for (let i = 0; i < 20; i++) {
    hands.track([hand(seeded(i), { x: 300 + i, y: 300 })], i * 84, 156);
    for (const later of [0, 40, 83]) { hands.glide(i * 84 + 156 + later); assert.equal(hands.list[0].lost, false); }
  }
  hands.glide(19 * 84 + 156 + 200);
  assert.equal(hands.list[0].lost, true);
});

test('in step: a hand is drawn where it was in the picture that is shown, and the picture never runs ahead of the answers', () => {
  const { createStep, createHands } = require('../pointer.js');
  const random = seeded(9);
  const hands = createHands({ to: { down() {}, move() {}, up() {} } });
  const step = createStep();
  const place = (t) => 300 + 250 * Math.sin(t / 90);
  let [seen, shown, worst] = [0, 0, 0];
  for (let now = 100; now < 4000; now += 16) {
    if (now - seen > 90) { // an answer every 50 ms, about a picture of 45 ms ago
      seen = now - 45;
      step.answer(now, seen);
      hands.track([hand(random, { x: place(seen), y: 300, noise: 0 })], seen, 45);
    }
    const at = step.at(now);
    if (at === null || now < 1000) continue;
    assert.ok(at <= seen && at >= shown);
    shown = at;
    hands.glide(now, at);
    worst = Math.max(worst, Math.abs(hands.list[0].points[8].x - place(at)));
  }
  assert.ok(worst < 40, `off by ${worst}`);
  assert.ok(4000 - shown < 200, `${4000 - shown} ms old`);
});
