// Sends what you play to another program on this computer, such as GarageBand or Ableton. Not in Safari and not on an iPhone.
(function (root) {
  'use strict';

  const DRUMS = { kick: 36, rim: 37, snare: 38, hat: 42, low: 45, open: 46, crash: 49, high: 50, shaker: 70 };
  const BENDS = 2; // half tones up and down: what every synthesizer does unless you tell it otherwise
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  // The three bytes that put a channel (0 to 15) at a ratio of its pitch.
  function bendBytes(channel, ratio) {
    const v = clamp(Math.round(8192 + 8192 * 12 * Math.log2(ratio) / BENDS), 0, 16383);
    return [0xe0 | channel, v & 127, v >> 7];
  }

  // `output` has send(bytes, time in ms), as a MIDIOutput does. Channels: 0 what you play, 1 the bass, 9 the drums.
  function createMidi(output, now = () => performance.now()) {
    const bent = new Set();
    const off = (channel, midi, at) => output.send([0x80 | channel, midi, 0], at);
    return {
      // It sounds after `delay` seconds and for `long` seconds, or until off() when that is Infinity.
      on(channel, midi, force, delay = 0, long = 1.5) {
        const at = now() + delay * 1000;
        if (bent.delete(channel)) output.send(bendBytes(channel, 1), at);
        output.send([0x90 | channel, midi, clamp(Math.round(force * 127), 1, 127)], at);
        if (long !== Infinity) off(channel, midi, at + long * 1000);
      },
      off: (channel, midi) => off(channel, midi, now()),
      drum(name, force, delay) { this.on(9, DRUMS[name], force, delay, 0.1); },
      bend(channel, ratio) { bent.add(channel); output.send(bendBytes(channel, ratio), now()); },
      // 123 is "all notes off".
      quiet() { output.clear?.(); for (const channel of [0, 1, 9]) output.send([0xb0 | channel, 123, 0]); },
    };
  }

  const api = { DRUMS, bendBytes, createMidi };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirMidi = api;
})(globalThis);
