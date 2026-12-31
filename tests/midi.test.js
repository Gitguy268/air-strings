const test = require('node:test');
const assert = require('node:assert/strict');
const { bendBytes, createMidi, DRUMS } = require('../midi.js');
const { STYLES } = require('../band.js');

const listen = () => {
  const sent = [];
  return { sent, midi: createMidi({ send: (bytes, at) => sent.push([...bytes, at]) }, () => 1000) };
};

test('a note goes on after its delay and off again', () => {
  const { sent, midi } = listen();
  midi.on(0, 60, 0.5, 0.02, 1);
  assert.deepEqual(sent, [[0x90, 60, 64, 1020], [0x80, 60, 0, 2020]]);
});

test('a bowed note lasts until it is let go', () => {
  const { sent, midi } = listen();
  midi.on(0, 60, 1, 0, Infinity);
  assert.equal(sent.length, 1);
  midi.off(0, 60);
  assert.deepEqual(sent[1], [0x80, 60, 0, 1000]);
});

test('a bend is right to a hundredth of a half tone, stays in range, and is gone for the next note', () => {
  const value = ([, low, high]) => low + high * 128;
  assert.equal(value(bendBytes(0, 1)), 8192);
  assert.ok(Math.abs(value(bendBytes(0, 2 ** (1 / 12))) - 12288) < 1);
  for (const ratio of [0.1, 0.5, 2, 9]) for (const byte of bendBytes(3, ratio).slice(1)) assert.ok(byte >= 0 && byte < 128);
  const { sent, midi } = listen();
  midi.bend(0, 1.05);
  midi.on(0, 62, 0.5);
  assert.deepEqual(sent[1].slice(0, 3), bendBytes(0, 1));
  sent.length = 0;
  midi.on(0, 62, 0.5);
  assert.equal(sent.length, 2);
});

test('every drum of the band has its place on the drum channel, and no hit is silent', () => {
  for (const { drums, fill } of Object.values(STYLES)) for (const name of [...Object.keys(drums), ...Object.keys(fill), 'crash']) assert.ok(DRUMS[name], name);
  const { sent, midi } = listen();
  midi.drum('kick', 0.001, 0);
  assert.deepEqual(sent[0].slice(0, 3), [0x99, 36, 1]);
});
