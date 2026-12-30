// The instruments. `notes` are the MIDI notes that were recorded: sounds/<id>/<note>.m4a,
// made by scripts/make-sounds.py from the Versilian Community Sample Library (CC0).
(function (root) {
  'use strict';

  const SOUNDS = {
    string: { name: 'Air string', group: 'Made by the page' },
    harp: { name: 'Concert harp', group: 'Plucked', notes: [35, 41, 45, 52, 59, 65, 69, 76, 83, 89, 93] },
    'dan-tranh': { name: 'Dan tranh', group: 'Plucked', notes: [47, 51, 56, 61, 66, 71, 75, 80] },
    strumstick: { name: 'Strumstick', group: 'Plucked', notes: [50, 54, 59, 64, 69, 73, 78] },
    psaltery: { name: 'Psaltery', group: 'Plucked', notes: [70, 74, 78, 82, 86, 90] },
    piano: { name: 'Grand piano', group: 'Keys and mallets', notes: [34, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92] },
    'fm-piano': { name: 'FM piano', group: 'Keys and mallets', notes: [36, 40, 44, 48, 52, 56, 60, 64, 68, 72, 76, 80, 84, 88, 92] },
    vibraphone: { name: 'Vibraphone', group: 'Keys and mallets', notes: [53, 57, 64, 71, 77, 81, 88] },
    marimba: { name: 'Marimba', group: 'Keys and mallets', notes: [41, 48, 55, 59, 65, 72, 79, 83, 89] },
    kalimba: { name: 'Kalimba', group: 'Bells', notes: [59, 63, 68, 73, 78, 83] },
    'hand-chimes': { name: 'Hand chimes', group: 'Bells', notes: [60, 64, 68, 72, 76, 80, 84, 88, 92] },
    'tubular-bells': { name: 'Tubular bells', group: 'Bells', notes: [60, 64, 68, 72, 76] },
    'bowed-psaltery': { name: 'Bowed psaltery', group: 'Bowed', bowed: true, notes: [70, 74, 78, 82, 86, 90] },
    'bowed-vibraphone': { name: 'Bowed vibraphone', group: 'Bowed', bowed: true, notes: [57, 64, 74, 81, 88] },
  };

  // A recording can be stretched this many half tones past the ends of the instrument.
  const STRETCH = 5;

  // Which recording plays a note, and how fast. Notes the instrument cannot reach move by whole octaves.
  function recordingFor(notes, midi) {
    let want = midi;
    while (want < notes[0] - STRETCH) want += 12;
    while (want > notes.at(-1) + STRETCH) want -= 12;
    const note = notes.reduce((best, n) => (Math.abs(n - want) < Math.abs(best - want) ? n : best));
    return { note, rate: 2 ** ((want - note) / 12) };
  }

  const api = { SOUNDS, recordingFor };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirSounds = api;
})(globalThis);
