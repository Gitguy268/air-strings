// The Music buttons: chords, a loop pedal, a band and MIDI out. It loads when you press one of them. What to play when is
// decided in band.js; this file knows the page, the clock of the sound and the buttons.
(function (root) {
  'use strict';
  const { STYLES, chordOn, tempoOf, createClock, createLoop, band, bassNote } = AirBand;
  const { noteOf } = AirStrings;

  const AHEAD = 0.15; // seconds of sound that are always planned
  const EVERY = 40; // ms
  const LOOP_SAYS = { empty: 'Loop', first: 'Close the loop', play: 'Add a layer', over: 'Layer done' };

  // ring(key, note, force, along, seconds from now, sound), drum(name, force, delay), bass(midi, force, delay) and
  // light(midi, force) make it heard and seen; onLayer(undo) is for the Undo button.
  function create({ $, tell, audio, scale, ring, drum, bass, light, onLayer, midiTo, script }) {
    const clock = createClock();
    const loop = createLoop();
    const played = []; // when you played the last notes
    const keys = new Map(); // sound and note → what the loop rings
    let style = null;
    let running = false;
    let done = 0; // the beat up to which everything is planned
    let root = 48;
    let timer = 0;
    let bar = 0;

    const now = () => audio().ctx.currentTime;
    const yourTempo = () => {
      const since = now() - 8;
      return tempoOf(played.filter((t) => t > since), clock.bpm);
    };

    function run(at) {
      if (running) return;
      running = true;
      clock.start(at);
      done = 0;
      bar = 0;
      timer = setInterval(plan, EVERY);
    }
    function rest() {
      if (style || loop.state !== 'empty') return;
      clearInterval(timer);
      running = false;
    }

    function plan() {
      const t = now();
      // The tab was away or the sound was asleep: go on from here and do not catch up.
      if (clock.time(done) < t - 0.05) done = clock.beat(t);
      const to = clock.beat(t + AHEAD);
      if (to <= done) return;
      const wait = (at) => Math.max(0, clock.time(at) - t);
      if (style) {
        const pure = chordOn(root, scale()).some((n) => (n - root) % 12 === 7);
        for (const e of band(style, done, to)) {
          if (e.drum) drum(e.drum, e.force, wait(e.at));
          else bass(bassNote(root, e.bass === 7 && !pure ? 0 : e.bass), e.force, wait(e.at));
        }
      }
      for (const e of loop.due(done, to)) {
        if (e.drum) { drum(e.drum, e.force, wait(e.at) + e.delay); continue; }
        const name = `${e.sound} ${e.midi}`;
        if (!keys.has(name)) keys.set(name, { a: { x: e.x, y: 0 }, b: { x: e.x, y: 0 }, bend: null, note: noteOf(e.midi) });
        ring(keys.get(name), e.force, e.along, wait(e.at) + e.delay, e.sound);
        setTimeout(light, (wait(e.at) + e.delay) * 1000, e.string, e.force);
      }
      done = to;
      follow();
      $('loop').style.setProperty('--at', loop.state === 'play' || loop.state === 'over' ? loop.place(clock.beat(t)) : 0);
    }

    // While the band plays without a loop it goes along when you speed up or slow down: at most 4% a bar.
    function follow() {
      const next = Math.floor(done / 4);
      if (next === bar) return;
      bar = next;
      if (!style || loop.state !== 'empty' || $('tempo').value !== 'mine') return;
      const { bpm, sure } = yourTempo();
      const change = bpm / clock.bpm;
      if (sure > 0.85 && Math.abs(change - 1) < 0.15) clock.setTempo(clock.bpm * Math.min(1.04, Math.max(0.96, change)), clock.time(done));
    }

    function show() {
      $('loop').textContent = loop.state === 'play' && loop.layers > 1 ? `Add a layer (${loop.layers})` : LOOP_SAYS[loop.state];
      $('loop').ariaPressed = String(loop.state === 'first' || loop.state === 'over');
      $('loop-stop').hidden = loop.state === 'empty';
    }

    function pressLoop() {
      const t = now();
      const free = loop.state === 'first' && !style;
      if (free && loop.taken.length) {
        // Nobody gave a tempo, so it comes from what you played.
        const times = loop.taken.map((e) => e.t);
        const { bpm, sure } = tempoOf(times);
        if (sure > 0.75) clock.setTempo(bpm, t);
        else {
          // No beat in it: the loop is exactly as long as you played, and nothing is pulled.
          let beats = 4;
          while (beats * 60 / (t - times[0]) < 70) beats *= 2;
          clock.setTempo(beats * 60 / (t - times[0]), t);
        }
        loop.loose = sure <= 0.75;
        clock.start(times[0]);
        loop.retime((e) => clock.beat(e.t));
      } else if (style) loop.loose = false;
      const before = loop.layers;
      const was = loop.state;
      const state = loop.press(clock.beat(t));
      if (state === 'play' && !running) { run(clock.time(0)); done = clock.beat(t); }
      if (loop.layers > before) onLayer(() => loop.layers === before + 1 && (loop.undo(), show(), rest(), true));
      const says = { first: 'Play something. Press again at the end and it repeats.', play: was === 'first' ? 'It repeats. Press Add a layer to play something over it.' : '', over: 'Play over it. Press again when the layer is done.', empty: 'You played nothing, so there is no loop.' };
      tell(says[state], true);
      show();
    }

    function setStyle(name) {
      if (name === 'off') { style = null; return rest(); }
      const fresh = !running;
      style = name;
      if (!fresh) return;
      const mine = $('tempo').value === 'mine';
      const { bpm, sure } = yourTempo();
      clock.setTempo(mine ? (sure > 0.8 ? bpm : clock.bpm) : Number($('tempo').value), now());
      // It falls in on your beat.
      const beat = 60 / clock.bpm;
      const last = mine && sure > 0.8 ? played.at(-1) : now() + 0.1;
      run(last + Math.max(0, Math.ceil((now() + 0.08 - last) / beat)) * beat);
    }

    function stop() {
      style = null;
      loop.clear();
      $('style').value = 'off';
      show();
      rest();
    }

    async function setMidi(id) {
      midiTo(null);
      if (id === 'off') return;
      try {
        const access = await navigator.requestMIDIAccess();
        const list = $('midi');
        const found = [...access.outputs.values()];
        [...list.options].slice(1).forEach((o) => o.remove());
        for (const { id: value, name } of found) list.append(new Option(name, value));
        const output = access.outputs.get(id) ?? found[0];
        if (!output) {
          list.append(new Option('Look again', 'find'));
          list.value = 'off';
          return tell('No program or instrument to send to. On a Mac, turn on the IAC Driver in Audio MIDI Setup and pick this again.');
        }
        await script('midi.js');
        list.value = output.id;
        midiTo(AirMidi.createMidi(output));
        tell(`What you play goes to ${output.name}.`, true);
      } catch (error) {
        console.error(error);
        $('midi').value = 'off';
        tell('This browser does not let the page use MIDI. Allow it for this page and pick it again.');
      }
    }

    for (const [id, { name }] of Object.entries(STYLES)) $('style').append(new Option(name, id));
    for (let bpm = 60; bpm <= 160; bpm += 10) $('tempo').append(new Option(bpm, bpm));
    $('midi').closest('label').hidden = !navigator.requestMIDIAccess;
    $('style').onchange = () => setStyle($('style').value);
    $('tempo').onchange = () => { if ($('tempo').value !== 'mine') clock.setTempo(Number($('tempo').value), running ? clock.time(done) : now()); };
    $('midi').onchange = () => setMidi($('midi').value);
    $('loop').onclick = pressLoop;
    $('loop-stop').onclick = () => { loop.clear(); show(); rest(); };
    show();

    return {
      stop,
      get chords() { return $('chords').value === 'chords'; },
      // A string or a drum that you play: { midi, string, sound, x, along } or { drum }, and force and delay. `late` is how
      // many seconds ago you moved: a loop has to put the note where you meant it.
      heard(notes, late) {
        const t = now() - late;
        if (!played.length || t - played.at(-1) > 0.06) played.push(t);
        if (played.length > 12) played.shift();
        if (notes[0].midi) root = Math.min(...notes.map((n) => n.midi));
        for (const note of notes) loop.hear({ ...note, t, at: clock.beat(t) });
      },
    };
  }

  root.AirMusic = { create };
})(globalThis);
