const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { momentOf, unpack } = require('../clips.js');
const styles = require('../hands.js');
const { read, handsOf } = require('./recordings.js');
const here = (...parts) => path.join(__dirname, '..', ...parts);

const pack = (...pictures) => {
  const head = new DataView(new ArrayBuffer(4 + 4 * pictures.length));
  head.setUint32(0, pictures.length, true);
  pictures.forEach((p, i) => head.setUint32(4 + 4 * i, p.length, true));
  return Uint8Array.from([...new Uint8Array(head.buffer), ...pictures.flat()]).buffer;
};

test('a clip gives back its pictures, and says so when a part is missing', () => {
  const file = pack([1, 2, 3], [4], [5, 6]);
  assert.deepEqual(unpack(file).map((p) => [...p]), [[1, 2, 3], [4], [5, 6]]);
  assert.throws(() => unpack(file.slice(0, -1)), /not complete/);
  assert.throws(() => unpack(pack()), /not complete/);
});

test('recorded hands reach both ends of the time, whatever their distance to the camera', () => {
  for (const { name, parts } of read()) {
    const moments = parts.filter((p) => ['right', 'both', 'far'].includes(p.id)).flatMap((p) => p.frames.flatMap((f) => handsOf(p, f).map(({ points }) => momentOf(points))));
    assert.ok(moments.filter((m) => m < 0.05).length > 15, `${name} hardly reaches the beginning`);
    assert.ok(moments.filter((m) => m > 0.95).length > 15, `${name} hardly reaches the end`);
  }
});

test('every clip is there, may be shared under a permissive licence and names its source', () => {
  const clips = JSON.parse(fs.readFileSync(here('clips/list.json')));
  const notice = fs.readFileSync(here('NOTICE'), 'utf8');
  assert.deepEqual(clips.map((c) => `${c.id}.bin`).sort(), fs.readdirSync(here('clips')).filter((f) => f.endsWith('.bin') && !f.startsWith('.')).sort());
  for (const { id, name, by, licence, page } of clips) {
    assert.ok(name && by, id);
    assert.match(licence, /^(public domain|CC0 1\.0|CC BY [234]\.0)$/, id);
    assert.ok(notice.includes(page), `${id} is not in NOTICE`);
    const file = fs.readFileSync(here('clips', `${id}.bin`));
    const pictures = unpack(file.buffer.slice(file.byteOffset, file.byteOffset + file.length));
    assert.ok(pictures.length >= 100, id);
    for (const p of pictures) assert.equal(Buffer.from(p.subarray(8, 12)).toString(), 'WEBP', id);
  }
});

test('every style of hand in the menu can be drawn', () => {
  const menu = fs.readFileSync(here('index.html'), 'utf8').match(/<select id="hands">([\s\S]*?)<\/select>/)[1];
  const names = [...menu.matchAll(/value="(\w+)"/g)].map((m) => m[1]);
  assert.deepEqual(names.filter((n) => !['look', 'dots', 'lines', 'ring'].includes(n)).sort(), Object.keys(styles).sort());
});
