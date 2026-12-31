// Chords, tempo, loops and a band, without the page: everything here counts in beats and knows nothing about sound.
(function (root) {
  'use strict';

  const BAR = 4; // beats
  const SLOWEST = 60;
  const FASTEST = 170;

  // --- Chords --------------------------------------------------------------------
  // The scales have five notes. These are the seven-note scales around them, from which the chords are taken.
  const AROUND = {
    hirajoshi: [0, 2, 3, 5, 7, 8, 10],
    major: [0, 2, 4, 5, 7, 9, 11],
    minor: [0, 2, 3, 5, 7, 8, 10],
    suspended: [0, 2, 4, 5, 7, 9, 10],
  };

  // The notes that a string on `midi` plays, low to high. Every scale here starts on C.
  function chordOn(midi, scale) {
    let low = midi;
    while (low > 72) low -= 12;
    const around = AROUND[scale];
    const step = around.indexOf(low % 12);
    const up = (n) => around[(step + n) % 7] - around[step] + 12 * Math.floor((step + n) / 7);
    // Where the scale has no pure fifth, the chord rests on another note of its neighbour instead of sounding sour.
    const [third, fifth] = [up(2), up(4) === 7 ? 7 : up(5)];
    // Low notes close together growl, so there the third goes up an octave.
    return (low < 55 ? [0, fifth, 12, 12 + third] : [0, third, fifth, 12]).map((n) => low + n);
  }

  // --- Tempo ---------------------------------------------------------------------

  // The beats per minute that fit the moments (in seconds) best, and how well: 1 is like a machine, 0 is no beat at all.
  function tempoOf(times, like = 100) {
    if (times.length < 4) return { bpm: like, sure: 0 };
    let best = { bpm: like, sure: 0, score: 0 };
    for (let bpm = SLOWEST; bpm <= FASTEST; bpm += 0.5) {
      // Half beats are as good as whole ones, so a moment may lie on either.
      const turn = (n) => {
        const w = 2 * Math.PI * n * bpm / 60;
        return Math.hypot(times.reduce((s, t) => s + Math.cos(w * t), 0), times.reduce((s, t) => s + Math.sin(w * t), 0)) / times.length;
      };
      const [whole, half] = [turn(1), turn(2)];
      const sure = Math.max(whole, half * 0.9);
      // Of a tempo and its double both fit; the one closest to what was there wins.
      const score = sure - 0.12 * Math.abs(Math.log2(bpm / like));
      if (score > best.score) best = { bpm, sure, score };
    }
    return { bpm: best.bpm, sure: best.sure };
  }

  // Beats as a function of time. A new tempo goes on from the beat that it is.
  function createClock(bpm = 100) {
    let [t0, b0] = [0, 0];
    return {
      get bpm() { return bpm; },
      beat: (t) => b0 + (t - t0) * bpm / 60,
      time: (beat) => t0 + (beat - b0) * 60 / bpm,
      start(t) { [t0, b0] = [t, 0]; },
      setTempo(next, t) { [t0, b0] = [t, b0 + (t - t0) * bpm / 60]; bpm = next; },
    };
  }

  // --- The loop pedal ------------------------------------------------------------
  // 'empty' → press → 'first' → press → 'play' ⇄ 'over'. What is played goes in as { at: beat, ...anything }.

  const GRID = 0.25;
  const PULL = 0.85; // how far a note is pulled to the nearest quarter of a beat

  function createLoop() {
    let layers = [];
    let state = 'empty';
    let length = 0;
    let start = 0;
    let taken = [];
    let loose = false; // played without a beat, so there is nothing to pull it to
    const straight = (beat) => beat + (loose ? 0 : (Math.round(beat / GRID) * GRID - beat) * PULL);
    const wrap = (beat) => ((beat % length) + length) % length;

    return {
      get state() { return state; },
      get length() { return length; },
      set loose(on) { loose = on; },
      get layers() { return layers.length; },
      // `beat` is now. Returns the new state. The first layer is as many whole bars as you played.
      press(beat) {
        if (state === 'empty') { taken = []; state = 'first'; }
        else if (state === 'first') {
          if (!taken.length) { state = 'empty'; return state; }
          // It starts on the bar of the first note: nobody presses exactly on the beat.
          start = Math.floor((taken[0].at + 0.5) / BAR) * BAR;
          length = Math.max(1, Math.round((beat - start) / BAR)) * BAR;
          layers = [taken.map((e) => ({ ...e, at: wrap(straight(e.at) - start) }))];
          state = 'play';
        } else if (state === 'play') { taken = []; state = 'over'; }
        else {
          if (taken.length) layers.push(taken.map((e) => ({ ...e, at: wrap(straight(e.at) - start) })));
          state = 'play';
        }
        return state;
      },
      hear(event) {
        if (state !== 'first' && state !== 'over') return;
        taken.push(event);
      },
      // The first layer was played before there was a tempo: put it on the beats of the one that was found.
      retime(change) { taken = taken.map((e) => ({ ...e, at: change(e) })); },
      get taken() { return taken; },
      // Everything from one beat up to another, with the beat on which it sounds.
      due(from, to) {
        const out = [];
        if (!length || state === 'empty' || state === 'first') return out;
        for (const layer of layers) {
          for (const e of layer) {
            for (let at = start + e.at + Math.ceil((from - start - e.at) / length) * length; at < to; at += length) out.push({ ...e, at });
          }
        }
        return out;
      },
      undo() {
        if (state === 'over' && taken.length) { taken = []; state = 'play'; return; }
        layers.pop();
        if (!layers.length) this.clear();
      },
      clear() { layers = []; taken = []; state = 'empty'; length = 0; },
      place: (beat) => (length ? wrap(beat - start) / length : 0), // from 0 to 1
    };
  }

  // --- The band --------------------------------------------------------------------
  // Sixteen steps to a bar: X loud, x normal, o soft. The bass has steps with the note of the chord: 1, 5 or 8.

  const STYLES = {
    pop: {
      name: 'Pop', swing: 0,
      drums: { kick: 'X.....x.X.......', snare: '....X.......X...', hat: 'x.o.x.o.x.o.x.o.' },
      fill: { kick: 'X.....x.X.......', snare: '....X.....x.X.xX', hat: 'x.o.x.o.x.......' },
      bass: '1.....1.1...5...',
    },
    slow: {
      name: 'Slow', swing: 0,
      drums: { kick: 'X.........x.....', rim: '........X.......', hat: 'x...o...x...o...', shaker: '..o...o...o...o.' },
      fill: { kick: 'X.........x.....', rim: '........X.......', low: '............x...', high: '..........x.....', hat: 'x...o...x.......' },
      bass: '1.........5.....',
    },
    shuffle: {
      name: 'Shuffle', swing: 0.33,
      drums: { kick: 'X.......X.x.....', snare: '....X.......X...', hat: 'x.o.x.o.x.o.x.o.' },
      fill: { kick: 'X.......X.......', snare: '....X...o.x.X.X.', hat: 'x.o.x.o.x.......' },
      bass: '1...5...8...5...',
    },
    bossa: {
      name: 'Bossa', swing: 0,
      drums: { kick: 'X.....xxX.....xx', rim: 'x..x..x...x..x..', shaker: 'xoxoxoxoxoxoxoxo' },
      fill: { kick: 'X.....xxX.....xx', rim: 'x..x..x...x..x..', high: '............x.x.', shaker: 'xoxoxoxoxoxo....' },
      bass: '1.....5.5.....1.',
    },
  };
  const LOUD = { X: 0.9, x: 0.65, o: 0.32 };

  // What the band plays from one beat up to another: { at, drum, force } and { at, bass: half tones above the root, long }.
  function band(style, from, to) {
    const { drums, fill, bass, swing } = STYLES[style];
    const out = [];
    for (let step = Math.ceil(from / GRID - 1); step * GRID < to; step++) {
      if (step < 0) continue;
      const [bar, k] = [Math.floor(step / 16), step % 16];
      // In a swinging style the step between two half beats comes late.
      const at = step * GRID + (k % 4 === 2 ? swing * GRID * 2 * 0.5 : 0);
      if (at < from || at >= to) continue;
      for (const [drum, line] of Object.entries(bar % 4 === 3 ? fill : drums)) if (LOUD[line[k]]) out.push({ at, drum, force: LOUD[line[k]] });
      if (k === 0 && bar % 8 === 0 && bar) out.push({ at, drum: 'crash', force: 0.5 });
      const tone = { 1: 0, 5: 7, 8: 12 }[bass[k]];
      if (tone !== undefined) out.push({ at, bass: tone, force: k ? 0.5 : 0.7 });
    }
    return out;
  }

  // The bass plays the root in its own octave, where a small speaker still gives it.
  function bassNote(root, tone = 0) {
    const low = 33 + ((root - 33) % 12 + 12) % 12;
    return low + tone > 52 ? low + tone - 12 : low + tone;
  }

  const api = { BAR, SLOWEST, FASTEST, AROUND, STYLES, chordOn, tempoOf, createClock, createLoop, band, bassNote };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirBand = api;
})(globalThis);
