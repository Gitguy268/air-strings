const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SOUNDS, recordingFor } = require('../sounds.js');
const { noteFor, lengthFor, SCALES } = require('../strings.js');

const folder = path.join(__dirname, '../sounds');

test('the list and the files agree', () => {
  const listed = Object.entries(SOUNDS).flatMap(([id, { notes = [] }]) => notes.map((n) => `${id}/${n}.m4a`));
  const files = fs.readdirSync(folder, { recursive: true }).filter((f) => f.endsWith('.m4a') && !path.basename(f).startsWith('._'));
  assert.deepEqual(files.sort(), listed.sort());
});

test('every note of every scale is the right note, or that note in another octave', () => {
  for (const { notes, name } of Object.values(SOUNDS)) {
    if (!notes) continue;
    for (const scale of Object.keys(SCALES)) {
      for (let i = 0; i < 24; i++) {
        const { midi } = noteFor(lengthFor(i), scale);
        const { note, rate } = recordingFor(notes, midi);
        const sounding = note + 12 * Math.log2(rate);
        const octaves = (sounding - midi) / 12;
        assert.ok(notes.includes(note), name);
        assert.ok(Math.abs(octaves - Math.round(octaves)) < 1e-9, `${name} plays ${sounding} for ${midi}`);
        assert.ok(Math.abs(sounding - note) <= 5.01, `${name} stretches ${note} to ${sounding}`);
      }
    }
  }
});

test('no instrument is a large download', () => {
  for (const [id, { notes = [] }] of Object.entries(SOUNDS)) {
    const bytes = notes.reduce((sum, n) => sum + fs.statSync(path.join(folder, id, `${n}.m4a`)).size, 0);
    assert.ok(bytes <= 510_000, `${id}: ${bytes}`);
  }
});
