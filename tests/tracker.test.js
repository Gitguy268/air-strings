const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { engine, orElse } = require('../tracker.js');
const { hand, seeded } = require('./hand.js');

globalThis.OffscreenCanvas ??= class {};
const FAKE = pathToFileURL(path.join(__dirname, 'fake')).href;
const random = seeded(1);
const at = (x, palm = 100) => hand(random, { x, y: 300, palm }).points.map((p) => ({ x: p.x / 1280, y: p.y / 720 }));

// Shows pictures 33 ms apart; every one is a list of hands. Returns for each how many were found and which tracker looked.
async function watch(pictures) {
  const { looks } = await import(`${FAKE}/vision_bundle.mjs`);
  const real = performance.now;
  let now = 1000;
  performance.now = () => now;
  try {
    const tracker = engine(FAKE, '', '', 'GPU');
    await tracker.load();
    await new Promise((done) => setTimeout(done));
    return pictures.map(({ hands, blind }) => {
      now += 33;
      looks.length = 0;
      const { hands: found } = tracker.detect({ hands, blind, width: 1280, height: 720 }, false);
      return { found: found.length, looks: [...looks] };
    });
  } finally { performance.now = real; }
}

test('one hand is followed by the quick tracker, and a second hand is found within a third of a second', async () => {
  const alone = Array(60).fill({ hands: [at(300)] });
  const both = Array(30).fill({ hands: [at(300), at(900)] });
  const seen = await watch([...alone, ...both]);
  const quick = seen.slice(30, 60).filter(({ looks }) => looks.length === 1 && looks[0] === 1).length;
  assert.ok(quick >= 26, `${quick} of 30`);
  const first = seen.findIndex(({ found }) => found === 2) - 60;
  assert.ok(first >= 0 && first <= 10, `after ${first} pictures`);
  assert.ok(seen.slice(60 + first).every(({ found }) => found === 2));
});

test('when the quick tracker loses the hand, the same picture is searched again', async () => {
  const seen = await watch([...Array(40).fill({ hands: [at(300)] }), { hands: [at(300)], blind: true }]);
  assert.equal(seen.at(-1).found, 1);
});

test('the same hand found twice counts once, two hands close together count twice', async () => {
  const [twice] = await watch([{ hands: [at(300), at(330, 60)] }]);
  const [touching] = await watch([{ hands: [at(300), at(470)] }]);
  assert.equal(twice.found, 1);
  assert.equal(touching.found, 2);
});

test('a graphics chip that never answers makes way for the processor, one that does stays', async () => {
  let closed = 0;
  let spares = 0;
  const silent = { place: 'worker', detect: () => new Promise(() => {}), close() { closed++; } };
  const good = (name) => ({ place: name, detect: async (picture) => ({ hands: [picture], delegate: name }), close() {} });
  const tracker = orElse(silent, async () => { spares++; return good('CPU'); }, 20);
  // Two at once, as when the camera goes off and on again meanwhile.
  const [a, b] = await Promise.all([tracker.detect(1), tracker.detect(2)]);
  assert.deepEqual([a.hands, b.hands, closed, spares], [[], [], 1, 1]);
  assert.deepEqual(await tracker.detect(3), { hands: [3], delegate: 'CPU' });
  const fine = orElse(good('GPU'), () => assert.fail('no spare needed'), 20);
  assert.equal((await fine.detect(1)).delegate, 'GPU');
  assert.equal((await fine.detect(2)).delegate, 'GPU');
});
