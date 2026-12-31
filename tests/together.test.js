const test = require('node:test');
const assert = require('node:assert/strict');
const { pack, unpack, read, createSync, packHand, unpackHand } = require('../together.js');
const { createAir, noteAt, NOTES } = require('../strings.js');
const { hand, seeded } = require('./hand.js');

const print = Array.from({ length: 32 }, (_, i) => (i * 7 % 256).toString(16).padStart(2, '0').toUpperCase()).join(':');
const sdp = ['v=0', 'o=- 46117 2 IN IP4 127.0.0.1', 's=-', 't=0 0', 'm=application 51000 UDP/DTLS/SCTP webrtc-datachannel', 'c=IN IP4 192.168.1.20',
  'a=candidate:1 1 udp 2113937151 192.168.1.20 51000 typ host generation 0', 'a=candidate:2 1 udp 2113939711 fd00::1c2 51001 typ host', 'a=candidate:3 1 tcp 1518280447 192.168.1.20 9 typ host tcptype active',
  'a=candidate:4 1 UDP 2113937151 1f2e3d4c-0000-4a5b-8c7d-123456789abc.local 51002 typ host', 'a=ice-ufrag:aB+/', 'a=ice-pwd:0123456789abcdefABCDEF+/', `a=fingerprint:sha-256 ${print}`, 'a=setup:actpass', 'a=mid:0', ''].join('\r\n');

test('a pairing code is short and holds everything that a connection needs', () => {
  const code = pack({ type: 'offer', sdp });
  assert.ok(code.length < 260, `${code.length}`);
  for (const text of [code, `https://example.com/midair/#with=${code}`]) {
    const { type, sdp: made } = unpack(text);
    assert.equal(type, 'offer');
    for (const line of ['a=ice-ufrag:aB+/', 'a=ice-pwd:0123456789abcdefABCDEF+/', `a=fingerprint:sha-256 ${print}`, 'a=setup:actpass']) assert.ok(made.includes(`${line}\r\n`), line);
    assert.equal(made.match(/a=candidate/g).length, 3);
    assert.ok(made.includes('192.168.1.20 51000') && made.includes('fd00::1c2 51001') && !made.includes('tcp '));
  }
  assert.ok(unpack(pack({ type: 'answer', sdp })).sdp.includes('a=setup:active'));
});

test('a code that is not exactly right is refused, so nothing strange gets into the connection', () => {
  const good = pack({ type: 'offer', sdp });
  assert.doesNotThrow(() => unpack(good));
  const parts = good.split('~');
  const swap = (i, v) => parts.map((p, k) => (k === i ? v : p)).join('~');
  for (const bad of ['', 'hello', 'https://example.com', swap(0, '9o'), swap(1, 'a\r\na=x:1'), swap(1, ''), swap(2, 'a b c d e'), swap(3, 'ABC'), swap(4, '1.2.3.4,99999'), swap(4, 'evil.example.com,80'), swap(4, '1.2.3.4,80\r\na=x'), swap(4, '1.2.3.4,80,9'), `${good}${'~1.2.3.4,80'.repeat(20)}`, parts.slice(0, 4).join('~')]) {
    assert.throws(() => unpack(bad), /not a code from Midair/, bad);
  }
});

test('only messages that fit come in', () => {
  const row = ['a-1', 0.1, 0.2, 0.3, 0.4, 60, null, null];
  assert.equal(read('{'), null);
  assert.equal(read('null'), null);
  assert.equal(read(new ArrayBuffer(4)), null);
  assert.equal(read(`"${'x'.repeat(70000)}"`), null);
  assert.deepEqual(read(JSON.stringify({ strings: [row] })).strings, [row]);
  const bad = [['<b>', ...row.slice(1)], ['a-1', 9, ...row.slice(2)], row.slice(1), [...row, 1], ['a-1', '0.1', ...row.slice(2)], [...row.slice(0, 5), 5000, null, null], 'text', null, { length: 8 }];
  assert.deepEqual(read(JSON.stringify({ strings: bad, gone: [1, 'a b'], notes: [['a-1', 60, 7, 0, 0, 'harp']], scale: 'x', hands: [[1, 2]] })), { strings: [], gone: [], notes: [], bows: [], still: [], drums: [], basses: [], scale: null, hands: [] });
  assert.equal(read(JSON.stringify({ strings: Array(500).fill(row) })).strings.length, 40);
});

// Two devices with screens of another shape. `talk` sends what changed back and forth until nobody has news.
function two() {
  const side = (width, height) => { const air = createAir(); return { air, sync: createSync(air, { size: () => ({ width, height }), notes: NOTES, noteAt, scale: () => 'hirajoshi' }) }; };
  const [a, b] = [side(1280, 600), side(560, 1100)];
  const talk = () => {
    for (let turn = 1; turn < 10; turn++) {
      const [x, y] = [a.sync.changes(), b.sync.changes()];
      if (!x && !y) return turn;
      if (x) b.sync.apply(read(JSON.stringify(x)));
      if (y) a.sync.apply(read(JSON.stringify(y)));
    }
    throw new Error('they never agree');
  };
  const notes = ({ air }) => air.strings.map((s) => s.note.midi).sort();
  return { a, b, talk, notes };
}

test('both sides get the same strings with the same notes, on screens of any shape', () => {
  const { a, b, talk, notes } = two();
  a.air.harp(1280, 600);
  b.air.add({ x: 100, y: 200 }, { x: 100, y: 900 });
  assert.ok(talk() <= 4);
  assert.equal(a.air.strings.length, b.air.strings.length);
  assert.deepEqual(notes(a), notes(b));
  // Moved by the side that did not make it.
  const theirs = a.air.strings.at(-1);
  a.air.change(theirs, [{ x: 300, y: 100 }, { x: 500, y: 200 }]);
  talk();
  assert.deepEqual(notes(a), notes(b));
  a.air.strings[0].bend = { x: 640, y: 300 };
  talk();
  assert.deepEqual(b.air.strings.find((s) => s.uid === a.air.strings[0].uid).bend, { x: 280, y: 550 });
  b.air.clear();
  talk();
  assert.equal(a.air.strings.length, 0);
});

test('what you hold is not pulled out of your hand, and nobody can flood you with strings', () => {
  const { a, b, talk } = two();
  a.air.add({ x: 200, y: 100 }, { x: 200, y: 500 });
  talk();
  const [mine] = b.air.strings;
  b.air.down(1, { ...mine.a });
  assert.ok(b.air.holds(mine));
  const before = { ...mine.a };
  a.air.change(a.air.strings[0], [{ x: 900, y: 100 }, { x: 900, y: 500 }]);
  b.sync.apply(read(JSON.stringify(a.sync.changes())));
  assert.deepEqual(mine.a, before);
  for (let k = 0; k < 5; k++) b.sync.apply(read(JSON.stringify({ strings: Array.from({ length: 40 }, (_, i) => [`x${k}-${i}`, 0.1, 0.1, 0.2, 0.9, 60, null, null]) })));
  assert.equal(b.air.strings.length, 40);
});

test('a hand arrives in the same place and is not squashed', () => {
  const { points } = hand(seeded(1), { x: 640, y: 300, noise: 0 });
  const text = JSON.stringify({ hands: [packHand({ points, palm: 100, gap: 0.8, pinched: true, held: false }, { width: 1280, height: 600 })] });
  const got = unpackHand(read(text).hands[0], { width: 560, height: 1100 });
  assert.ok(Math.abs(got.points[9].x / 560 - points[9].x / 1280) < 1e-3 && Math.abs(got.points[9].y / 1100 - points[9].y / 600) < 1e-3);
  const long = (p) => Math.hypot(p[0].x - p[12].x, p[0].y - p[12].y);
  assert.ok(Math.abs(long(got.points) - long(points)) < 1);
  assert.deepEqual([got.pinched, got.held, got.theirs], [true, false, true]);
});
