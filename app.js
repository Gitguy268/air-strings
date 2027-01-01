(() => {
  'use strict';
  const { LONG_EDGE, REMOVE_BELOW, pointAt, bendRatio, noteAt, noteOf, createAir, pluck } = AirStrings;
  const { reachOf, createFit, createStep } = AirPointer;
  const { SOUNDS, recordingFor } = AirSounds;
  // Opened by double-click, a page may not read the files next to it, so it asks the live site.
  const FILES = location.protocol === 'file:' ? 'https://gitguy268.github.io/midair/' : '';
  const BONES = [
    [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17],
  ];
  const TIPS = [4, 8, 12, 16, 20];
  const RING_MS = 4000;

  const flat = (name) => name.replace('b', '♭');
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const video = $('video');
  const g = stage.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  // --- Looks ------------------------------------------------------------------
  // `layers` paints one string from the bottom up: width, colour, opacity, sideways shift, dashes.
  // `tones` has one colour per step of the scale, the same in every octave.

  const thick = (string) => 5.4 - 4 * string.note.index / 23;
  const LOOKS = {
    // Wound bronze, gut and steel, with the coloured ball ends that string makers use to tell strings apart.
    real: {
      tones: ['#d0a23f', '#cf3f35', '#3f9d63', '#8759b3', '#d3d9db'],
      page: '#1c4642',
      layers(string) {
        const w = thick(string);
        const [dark, body, shine] = string.note.index < 8 ? ['#5f3a17', '#b97f42', '#f3cf96']
          : string.note.index < 16 ? ['#7c6a41', '#dcc894', '#fff6d8'] : ['#4f585d', '#b9c4ca', '#ffffff'];
        const layers = [[w + 1, '#000', 0.26, w * 0.6 + 2], [w + 1, dark, 1, 0], [w, body, 1, 0]];
        if (string.note.index < 8) layers.push([w, dark, 0.55, 0, [1.2, 1.8]]);
        layers.push([w * 0.3, shine, 0.9, -w * 0.2]);
        return layers;
      },
      ghost: 0.28, end: 'ball', hand: 'rings', ink: '#fff', edge: 'rgba(0, 0, 0, 0.55)', font: '600 17px Anybody, system-ui, sans-serif',
    },
    songbook: {
      tones: Array(5).fill('#202b57'),
      page: '#e2e6da',
      fade: 0.62,
      layers: (string) => [[thick(string) * 0.75, '#202b57', 1, 0]],
      ghost: 0.3, end: 'dot', hand: 'dots', ink: '#202b57', edge: '#e2e6da', label: (name) => name.replace(/\d/, ''), font: '24px "Goudy Bookletter 1911", Georgia, serif',
    },
    hifi: {
      tones: Array(5).fill('#d5dadb'),
      page: '#282b2d',
      layers(string) {
        const w = 1 + thick(string) * 0.45;
        return [[w + 2, '#000', 0.45, 0], [w, '#d5dadb', 1, 0]];
      },
      ghost: 0.35, end: 'post', hand: 'rings', ink: '#f4f5f1', edge: 'rgba(0, 0, 0, 0.7)', font: '500 15px Anybody, system-ui, sans-serif',
    },
    // The look of the video that started this.
    video: {
      tones: ['#ff7f9c', '#ff9d4d', '#5fe0b0', '#ffdf5a', '#a78bff'],
      page: '#234272',
      layers(string, loud) {
        const colour = colourOf(string);
        return [[16, '#000', 0.25, 0], [22, colour, 0.16 + 0.2 * loud, 0], [9 + 4 * loud, colour, 0.85, 0], [2.5 + 2 * loud, '#fff', 1, 0]];
      },
      ghost: 0.5, end: 'circle', hand: 'bones', sparks: true, log: true, ink: '#fff', edge: 'rgba(0, 0, 0, 0.55)', font: '700 17px system-ui, sans-serif',
    },
  };
  let look = LOOKS.real;
  const colourOf = (string) => look.tones[string.note.index % 5];

  let width = LONG_EDGE;
  let height = 720;
  let ratio = 1; // css pixels per frame unit

  const air = createAir(onEvent);

  // --- Sound ---------------------------------------------------------------

  let audio = null;
  const voices = new Map(); // string → the note it is sounding
  let recordings = null; // Map of MIDI note → { buffer, from }, or null for the string the page makes itself
  const instruments = new Map(); // id → its recordings: a layer of a loop keeps its own sound
  let music = null; // chords, loop and band, once you use them: music.js
  let together = null; // the other device, once you connect one: together.js
  let hearing = false; // while the other device plays here, so that it does not go back
  let midi = null; // what you play also goes to another program: midi.js

  function wakeAudio() {
    if (audio) {
      if (audio.ctx.state !== 'running') audio.ctx.resume();
      return;
    }
    const ctx = new AudioContext({ latencyHint: 'interactive' });
    const input = ctx.createGain();
    input.gain.value = 0.8;
    // Three broad resonances stand in for a wooden body.
    const body = [[110, 4, 1.2], [230, 3, 1.4], [2600, -4, 0.7]].reduce((from, [f, gain, q]) => {
      const filter = new BiquadFilterNode(ctx, { type: 'peaking', frequency: f, gain, Q: q });
      from.connect(filter);
      return filter;
    }, input);
    const room = new ConvolverNode(ctx, { buffer: roomEcho(ctx) });
    const wet = new GainNode(ctx, { gain: 0.35 });
    const limiter = new DynamicsCompressorNode(ctx, { threshold: -14, ratio: 6, attack: 0.002, release: 0.2 });
    body.connect(limiter);
    body.connect(room).connect(wet).connect(limiter);
    // The limiter lets the first milliseconds of a big strum through, so leave room above it.
    const out = new GainNode(ctx, { gain: 0.72 });
    limiter.connect(out).connect(ctx.destination);
    // A song is loud already. This only catches the peaks when several strings sound at once.
    const songs = new DynamicsCompressorNode(ctx, { threshold: -8, knee: 6, ratio: 20, attack: 0.002, release: 0.15 });
    songs.connect(out);
    audio = { ctx, input, songs, out };
    loadSound();
  }

  function roomEcho(ctx) {
    const seconds = 2.2;
    const buffer = ctx.createBuffer(2, ctx.sampleRate * seconds, ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = buffer.getChannelData(c);
      let low = 0;
      for (let i = 0; i < data.length; i++) {
        const left = 1 - i / data.length;
        // High tones die out first, as they do in a real room.
        low += (Math.random() * 2 - 1 - low) * (0.08 + 0.5 * left ** 3);
        data[i] = low * left ** 4;
      }
    }
    return buffer;
  }

  async function loadSound() {
    const id = $('sound').value;
    showSong();
    recordings = null;
    air.setBowed(false);
    silence();
    if (id === 'song') { if (!song && !extra) tell('Choose a song from this device. It is not uploaded.'); return; }
    const { notes, bowed, name } = SOUNDS[id];
    if ($('status').textContent.includes('air string')) tell('');
    if (!notes || !audio) return;
    tell(`Loading ${name.toLowerCase()}…`);
    try {
      const loaded = await loadInstrument(id);
      if ($('sound').value !== id) return;
      recordings = loaded;
      air.setBowed(Boolean(bowed));
      if (bowed) tell('Move a finger slowly through a string and back to bow it.', true);
      else if ($('status').textContent.startsWith('Loading')) tell('');
    } catch (error) {
      console.error(error);
      if ($('sound').value === id) tell(`${name} did not load, so you hear the air string. Check your connection and pick it again.`);
    }
  }

  // The recordings of an instrument, which may be one that only the other device plays.
  const loading = {};
  const loadInstrument = (id) => (loading[id] ??= (async () => {
    const { notes, bowed } = SOUNDS[id];
    const loaded = new Map(await Promise.all(notes.map(async (note) => {
        const answer = await fetch(`${FILES}sounds/${id}/${note}.m4a`);
        if (!answer.ok) throw new Error(`${answer.status} for ${id} ${note}`);
        const buffer = await audio.ctx.decodeAudioData(await answer.arrayBuffer());
        // Skip the encoder's silence and the finger touching the string. A bow also needs time to speak.
        const data = buffer.getChannelData(0);
        const peak = data.reduce((m, v) => Math.max(m, Math.abs(v)), 0);
        const first = data.findIndex((v) => Math.abs(v) > peak * (bowed ? 0.25 : 0.1));
        return [note, { buffer, from: Math.max(0, first / buffer.sampleRate - 0.003) }];
    })));
    instruments.set(id, loaded);
    return loaded;
  })().catch((error) => { delete loading[id]; throw error; }));

  // Plucks of the air string, kept so that a repeated note costs nothing.
  const plucked = new Map();
  function pluckedBuffer(note, force, along) {
    const { ctx } = audio;
    const [f, u] = [Math.round(force * 4) / 4, Math.round(Math.min(along, 1 - along) * 8) / 8];
    const key = `${note.midi} ${f} ${u}`;
    if (!plucked.has(key)) {
      const { samples, rate } = pluck(note.freq, f, u, ctx.sampleRate);
      const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
      buffer.copyToChannel(samples, 0);
      if (plucked.size >= 40) plucked.delete(plucked.keys().next().value);
      plucked.set(key, { buffer, rate, from: 0 });
    }
    return plucked.get(key);
  }

  function startVoice(string, { buffer, rate, from }, level, along, start, cutoff, input = audio.input) {
    const { ctx } = audio;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * bendRatio(string) });
    const gain = new GainNode(ctx, { gain: level });
    const pan = new StereoPannerNode(ctx, { pan: Math.max(-1, Math.min(1, (pointAt(string, along).x / width - 0.5) * 1.2)) });
    const tone = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: Math.min(cutoff, ctx.sampleRate * 0.49), Q: 0.3 });
    source.connect(tone).connect(gain).connect(pan).connect(input);
    source.start(start, from);
    hush(string, start);
    const voice = { source, gain, rate, freq: (string.main ?? string).note.freq, pitch: bendRatio(string) };
    voices.set(string, voice);
    source.onended = () => { if (voices.get(string) === voice) voices.delete(string); };
    return voice;
  }

  function recorded(note, instrument = recordings) {
    const { note: from, rate } = recordingFor([...instrument.keys()], note.midi);
    return { ...instrument.get(from), rate };
  }

  // What sounds when you play a string: itself, or the four notes of its chord. Those bend and slide along with it.
  function strands(string) {
    if (!music?.chords || extra) return [string];
    const { midi: low } = string.note;
    const scale = $('scale').value;
    if (string.chord?.root !== low || string.chord.scale !== scale) {
      (string.chord?.strands ?? []).forEach((s) => hush(s));
      string.chord = { root: low, scale, strands: AirBand.chordOn(low, scale).map((n) => Object.assign(Object.create(string), { main: string, note: noteOf(n) })) };
    }
    return string.chord.strands;
  }

  // One note. `id` is the sound: the one you chose, or that of a layer of the loop.
  function ring(string, force, along, delay, id = $('sound').value) {
    const instrument = instruments.get(id);
    const what = instrument ? recorded(string.note, instrument) : pluckedBuffer(string.note, force, along);
    // A soft touch has fewer overtones. The page's own string already has that built in.
    const cutoff = instrument ? Math.max(string.note.freq * 3, 1000 * 2 ** (force * 5)) : Infinity;
    // Recordings are fuller than the page's own string, and fifteen at once must not distort.
    startVoice(string, what, (0.12 + 0.88 * force) * (instrument ? 0.65 : 1), along, audio.ctx.currentTime + delay, cutoff);
    midi?.on(0, string.note.midi, 0.12 + 0.88 * force, delay);
    if (!hearing) together?.say('notes', string.main ?? string, string.note.midi, force, along, delay, id);
  }

  function sound(string, speed, along, delay, way = 1) {
    if (!audio || audio.ctx.state !== 'running') return;
    const force = Math.min(1, Math.max(0, (speed - 200) / 4000)) ** 0.6;
    if (song && $('sound').value === 'song' && air.strings.includes(string)) return sing(string, force, along, delay);
    const all = strands(string);
    // A chord is strummed the way you go, and faster when you hit it harder.
    const step = 0.03 - 0.018 * force;
    const notes = all.map((s, i) => ({ s, late: delay + (way > 0 ? i : all.length - 1 - i) * step, force: force * (all.length > 1 ? 0.75 : 1) }));
    for (const { s, late, force: f } of notes) ring(s, f, along, late);
    music?.heard(notes.map(({ s, late, force: f }) => ({ midi: s.note.midi, string: string.note.midi, sound: $('sound').value, x: pointAt(string, along).x, along, force: f, delay: late })), lag());
  }

  // How long ago you did what the page now sees, apart from what is already made up for.
  const lag = () => (mode === 'camera' ? Math.min(0.15, Math.max(0, speed.delay - 40) / 1000) : 0) + (audio.ctx.outputLatency || 0);

  // The drums of the band, and later those of your own.
  const drums = {};
  const DRUMS = ['kick', 'snare', 'rim', 'hat', 'open', 'high', 'low', 'crash', 'shaker'];
  const loadDrum = (name) => (drums[name] ??= fetch(`${FILES}drums/${name}.m4a`).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(`drums/${name}: ${r.status}`)))).then((data) => audio.ctx.decodeAudioData(data)).then((buffer) => (drums[name] = buffer)));
  function drum(name, force, delay = 0) {
    const buffer = drums[name];
    if (!(buffer instanceof AudioBuffer)) return;
    const source = new AudioBufferSourceNode(audio.ctx, { buffer });
    source.connect(new GainNode(audio.ctx, { gain: force * force * 0.9 })).connect(audio.songs);
    source.start(audio.ctx.currentTime + delay);
    midi?.drum(name, force, delay);
    if (!hearing) together?.say('drums', name, force, delay);
  }

  const bassString = { a: { x: LONG_EDGE / 2, y: 0 }, b: { x: LONG_EDGE / 2, y: 0 }, bend: null };
  function bass(note, force, delay) {
    bassString.note = noteOf(note);
    startVoice(bassString, pluckedBuffer(bassString.note, 0.25, 0.4), force * 0.8, 0.4, audio.ctx.currentTime + delay, 900);
    midi?.on(1, note, force, delay, 0.5);
    if (!hearing) together?.say('basses', note, force, delay);
  }

  let openingTogether = null;
  const openTogether = () => (openingTogether ??= script('together.js').then(() => {
    const heard = (play) => (...all) => { if (audio?.ctx.state !== 'running') return; hearing = true; try { play(...all); } finally { hearing = false; } };
    const fetched = (id) => { if (!Object.hasOwn(SOUNDS, id)) return; if (SOUNDS[id].notes) loadInstrument(id).catch((e) => console.error(e)); return true; };
    const others = new Map(); // note → what rings when the string is not here (any more)
    return together = AirTogether.create({
      $, tell, script, FILES, video, air, notes: AirStrings.NOTES, noteAt, scale: () => $('scale').value,
      size: () => ({ width, height: height - barHeight() }),
      setScale(name) { $('scale').value = name; air.setScale(name); },
      start() { wakeAudio(); if (game !== 'strings') pick('strings'); if (mode === 'start') { setMode('touch'); air.clear(); } },
      onChange(on) { $('together').ariaPressed = String(on); $('together').textContent = on ? 'Stop together' : 'Together'; buttonsAt = -Infinity; },
      play: {
        note: heard((string, note, force, along, delay, sound_) => {
          if (!fetched(sound_)) return;
          if (!others.has(note)) others.set(note, { a: { x: LONG_EDGE / 2, y: 0 }, b: { x: LONG_EDGE / 2, y: 0 }, bend: null, note: noteOf(note) });
          ring(string?.note.midi === note ? string : others.get(note), force, along, delay, sound_);
          if (string) string.hit = { t: performance.now(), speed: 200 + 3800 * force, along };
        }),
        bow: heard((string, force, along, sound_) => { if (fetched(sound_) && instruments.has(sound_)) { bowString(string, force, along, instruments.get(sound_)); string.bow = { t: performance.now() }; } }),
        still: heard((string) => { string.bow = null; endBow(string); }),
        drum: heard((name, force, delay) => { if (!DRUMS.includes(name)) return; loadDrum(name); drum(name, force, delay); }),
        bass: heard(bass),
      },
    });
  }).catch((error) => { openingTogether = null; console.error(error); tell('Playing together did not load. Check your connection and try again.'); }));

  let openingMusic = null;
  const openMusic = () => (openingMusic ??= (async () => {
    wakeAudio();
    for (const file of ['band.js', 'music.js']) await script(file);
    await Promise.all(DRUMS.map(loadDrum));
    return music = AirMusic.create({
      $, tell, script, ring, bass, audio: () => audio,
      drum(name, force, delay) { drum(name, force, delay); extra?.struck?.(name, force, delay); }, scale: () => $('scale').value,
      light(note, force) {
        const string = air.strings.find((s) => s.note.midi === note);
        if (string) string.hit = { t: performance.now(), speed: 200 + 3000 * force, along: 0.4 };
      },
      onLayer(takeOff) { past.push(takeOff); },
      midiTo(next) { midi?.quiet(); midi = next; },
    });
  })().catch((error) => { openingMusic = null; console.error(error); tell('The band did not load. Check your connection and try again.'); }));

  const bowing = new Set(); // by you, and not by the other device
  function bow(string, speed, along) {
    if (!audio || audio.ctx.state !== 'running' || !recordings) return;
    const force = Math.min(1, speed / 1800) ** 0.5;
    bowString(string, force, along, recordings);
    bowing.add(string);
    together?.say('bows', string, force, along, $('sound').value);
  }
  function bowString(string, force, along, instrument) {
    const now = audio.ctx.currentTime;
    const all = strands(string);
    for (const s of all) {
      let voice = voices.get(s);
      if (!voice) { voice = startVoice(s, recorded(s.note, instrument), 0, along, now, 12000); midi?.on(0, s.note.midi, 0.15 + 0.75 * force, 0, Infinity); }
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setTargetAtTime((0.15 + 0.75 * force) / Math.sqrt(all.length), now, 0.07);
    }
  }

  function endBow(string) {
    for (const s of string.chord?.strands ?? []) endBow(s);
    const voice = voices.get(string);
    if (!voice) return;
    voices.delete(string);
    voice.gain.gain.setTargetAtTime(0, audio.ctx.currentTime, 0.22);
    voice.source.stop(audio.ctx.currentTime + 1.4);
    midi?.off(0, string.note.midi);
    if (bowing.delete(string)) together?.say('still', string);
  }

  function hush(string, at = audio?.ctx.currentTime) {
    // The strands of a chord have a `main`, and would find themselves again through it.
    if (!string.main) for (const s of string.chord?.strands ?? []) hush(s, at);
    const voice = voices.get(string);
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(0, at, 0.008);
    voice.source.stop(at + 0.06);
    voices.delete(string);
  }

  // --- Your own song: song.js finds the beats and says which piece a flick plays.

  let song = null; // { name, buffer, plan, finder }
  let opening = null; // the song you picked last, while its beats are being found
  let singer = null; // the piece that sounds when flicks play the song in order: { source, gain, string, pitch, end }

  function showSong() {
    const on = $('sound').value === 'song';
    const own = $('way').value === 'own';
    $('song-file').hidden = !on;
    $('song-file').textContent = song ? 'Song…' : 'Choose a song';
    $('way').hidden = !on || !song;
    $('song-again').hidden = !on || !song || own;
    $('song-part').hidden = !on || !song || !own;
    // A song has its own beat, chords and band.
    if (on) music?.stop();
    if (on) together?.end();
    $('loop').hidden = $('together').hidden = $('music').hidden = on;
    $('band').hidden = on || $('music').ariaExpanded !== 'true';
    if (on) $('loop-stop').hidden = true;
    buttonsAt = -Infinity;
  }

  const songHint = () => ($('way').value === 'own' ? 'Every string has its own beat of the song. Next part gives them other ones.'
    : 'Every flick plays the next beat. Keep the rhythm and the song plays on.');

  async function openSong(file) {
    wakeAudio();
    const name = file.name.replace(/\.[^.]+$/, '');
    if (file.size > 150e6) return tell('This file is too large. Pick a song of up to 150 MB.');
    tell(`Opening ${name}…`);
    let buffer;
    try {
      const [data] = await Promise.all([file.arrayBuffer(), script('song.js')]);
      buffer = await audio.ctx.decodeAudioData(data);
    } catch (error) {
      console.error(error);
      return tell(`${file.name} cannot be played here. Try an mp3, m4a or wav file. Songs from Apple Music are protected.`);
    }
    if (buffer.duration < 2 || buffer.duration > 1200) return tell('Pick a song between 2 seconds and 20 minutes long.');
    opening?.finder?.close();
    stopSinging();
    const small = new OfflineAudioContext(1, Math.ceil(buffer.duration * AirSong.RATE), AirSong.RATE);
    const source = new AudioBufferSourceNode(small, { buffer });
    source.connect(small.destination);
    source.start();
    tell(`Finding the beat of ${name}…`);
    const mine = opening = { name, buffer, plan: AirSong.createSong(buffer.duration) };
    const samples = (await small.startRendering()).getChannelData(0).slice();
    if (opening !== mine) return; // you picked another one
    mine.finder = AirSong.findBeats(samples, new URL(`${FILES}models/beats.onnx`, location.href).href, {
      onBeats(beats, bars, sure) {
        mine.plan.setBeats(beats, bars);
        if (song === mine || sure) return;
        song = mine;
        showSong();
        if ($('sound').value === 'song') tell(songHint(), true);
      },
      onFail(error) {
        // The first guess is already there, so you can play. Without that there are even steps.
        console.warn('Beats without the network:', error);
        if (song !== mine) { song = mine; showSong(); }
        if ($('sound').value === 'song') tell(songHint(), true);
      },
    });
    if ($('sound').value !== 'song') { $('sound').value = 'song'; $('sound').onchange(); }
  }

  function stopSinging(at = audio?.ctx.currentTime) {
    if (!singer) return;
    singer.gain.gain.cancelScheduledValues(at);
    singer.gain.gain.setTargetAtTime(0, at, 0.005);
    singer.source.stop(at + 0.06);
    singer = null;
  }

  function sing(string, force, along, delay) {
    const { ctx, songs } = audio;
    const now = ctx.currentTime;
    const level = 0.4 + 0.4 * force;
    if ($('way').value === 'own') {
      const { from, length } = song.plan.own(air.strings.indexOf(string));
      const { gain, source } = startVoice(string, { buffer: song.buffer, rate: 1, from }, level, along, now + delay, Infinity, songs);
      gain.gain.setTargetAtTime(0, now + delay + length, 0.015);
      source.stop(now + delay + length + 0.2);
      return;
    }
    const piece = song.plan.flick(now);
    if (!piece) return;
    if (piece.goOn && singer) {
      singer.gain.gain.cancelScheduledValues(now);
      singer.gain.gain.setTargetAtTime(level, now, 0.02);
    } else {
      stopSinging();
      const source = new AudioBufferSourceNode(ctx, { buffer: song.buffer });
      const gain = new GainNode(ctx, { gain: 0 });
      source.connect(gain).connect(songs);
      gain.gain.setTargetAtTime(level, now, 0.002);
      source.start(now, piece.from);
      singer = { source, gain, pitch: 1 };
    }
    singer.gain.gain.setTargetAtTime(0, piece.end, 0.02);
    Object.assign(singer, { string, end: piece.end });
  }

  // A string that is retuned or bent while it rings slides to its new pitch.
  function slide() {
    if (singer && audio.ctx.currentTime > singer.end + 0.3) stopSinging();
    if (singer && bendRatio(singer.string) !== singer.pitch) {
      singer.pitch = bendRatio(singer.string);
      singer.source.playbackRate.setTargetAtTime(singer.pitch, audio.ctx.currentTime, 0.015);
      song.plan.lose();
    }
    for (const [string, v] of voices) {
      const pitch = (string.main ?? string).note.freq / v.freq * bendRatio(string);
      if (pitch === v.pitch) continue;
      midi?.bend(0, pitch);
      v.pitch = pitch;
      v.source.playbackRate.setTargetAtTime(v.rate * pitch, audio.ctx.currentTime, 0.015);
    }
  }

  // --- What happened, for the log and the ears ------------------------------

  const log = [];
  const say = (left, right, colour) => {
    log.push({ left, right, colour });
    if (log.length > 9) log.shift();
  };

  function onEvent(e) {
    extra?.onEvent?.(e);
    switch (e.type) {
      case 'play':
        understood();
        practice.on('play');
        sound(e.string, e.speed, e.along, e.delay, e.way);
        spark(e.string, e.speed, e.along);
        say(`flick ${Math.round(e.speed)} px/s`, `play ${flat(e.string.note.name)}`, colourOf(e.string));
        break;
      case 'bow':
        bow(e.string, e.speed, e.along);
        if (!e.string.hit || performance.now() - e.string.hit.t > 250) e.string.hit = { t: performance.now(), speed: 900, along: e.along };
        break;
      case 'bow-end':
        understood();
        endBow(e.string);
        break;
      case 'pull':
        say('pinch and move', 'pull a string', '#ff8a73');
        break;
      case 'let-go':
        say(`let go, ${Math.round(e.length)} px`, `string ${e.string.id} is ${flat(e.string.note.name)}`, colourOf(e.string));
        understood();
        break;
      case 'remove':
        hush(e.string);
        say('squeezed to nothing', `string ${e.string.id} is gone`, '#ff8a73');
        break;
      case 'pinch':
        say(`fingers touch, gap ${e.hand.gap.toFixed(2)}`, 'pinch', '#7fd4ff');
        break;
      case 'new-hand':
        say('new hand, 21 points', 'follow it', '#9dff5c');
        break;
      case 'lost-hand':
        say('hand left the picture', 'let it go', '#ff8a73');
        break;
    }
  }

  // --- Camera and hand tracking ---------------------------------------------

  let mode = 'start';
  let tracker = null;
  let stream = null;
  let cameraWanted = false;
  let lastTip = 0;
  let awake = null;
  const speed = { fps: 0, gap: 100, ms: 0, at: 0, delay: 0, delegate: '', get: 0, real: 0 };
  let fast = null; // follows the hands between two answers of the tracker, or null for Normal
  let loadingFast = null;
  const fastMs = []; // how long it took over the last pictures
  let fastOff = ''; // why it stopped by itself, for ?fps

  const stringsHint = () => (mode === 'camera' ? 'Pinch thumb and index finger, pull, and open them: a string. Flick a finger through it to play.'
    : matchMedia('(pointer: coarse)').matches ? 'Swipe across the strings. Put down two fingers to pull a new one.'
      : 'Move across the strings to play. Drag to pull a new one.');

  // A hint goes away once you play; anything else stays until there is something newer to say.
  let hinting = false;
  function tell(text, hint = false) {
    $('status').textContent = text;
    hinting = hint;
  }
  function understood() { if (hinting) tell(''); }

  function setMode(next) {
    mode = next;
    if (next !== 'camera') { practice.end(); $('sight').textContent = ''; }
    document.body.dataset.mode = next;
    $('camera').ariaPressed = String(next === 'camera');
  }

  const cameraProblem = {
    NotAllowedError: 'The camera is blocked. Allow it for this page in your browser’s address bar, then try again.',
    NotFoundError: 'No camera found. Connect one, or play with mouse or touch.',
    NotReadableError: 'Another app is using the camera. Close it, then try again.',
  };

  async function openCamera() {
    if (!navigator.mediaDevices) throw new DOMException('', 'InsecureContext');
    const opened = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } },
    });
    if (!cameraWanted) return opened.getTracks().forEach((t) => t.stop());
    stream = opened;
    stream.getVideoTracks()[0].onended = () => { stopCamera(); tell('The camera was disconnected.'); };
    video.srcObject = stream;
    await video.play();
    // You see yourself at once, also while hand tracking is still loading.
    document.body.classList.add('seen');
    // Nobody touches the screen while playing in the air, so a phone would switch it off.
    awake = await navigator.wakeLock?.request('screen').catch(() => null);
    watchCamera(stream);
  }

  async function startCamera() {
    if (cameraWanted) return;
    cameraWanted = true;
    const buttons = [$('with-camera'), $('camera')];
    buttons.forEach((b) => { b.disabled = true; });
    try {
      tell('Allow the camera to start.');
      await openCamera();
      tell('Loading hand tracking…');
      try {
        tracker ??= await AirTracker.createTracker();
      } catch (error) {
        console.error(error);
        stopCamera();
        tell('Hand tracking did not load. Check your connection and try again.');
        return;
      }
      if (!cameraWanted) return;
      if (!extra) air.clear();
      setMode('camera');
      useTracking();
      useGrills();
      if (game !== 'strings') enter();
      else { tell(stringsHint(), true); practice.begin(game); }
    } catch (error) {
      stopCamera();
      tell(cameraProblem[error.name] ?? 'The camera did not start. Open this page over https or localhost, then try again.');
    } finally {
      buttons.forEach((b) => { b.disabled = false; });
    }
  }

  function closeStream() {
    stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    stream = null;
    video.srcObject = null;
    document.body.classList.remove('seen');
    awake?.release().catch(() => {});
    awake = null;
    fast?.forget();
    air.forgetHands(performance.now());
  }

  // --- Fast hand tracking: the default, in fast.js. It loads once the camera is on, and until then Normal does the work.

  function normalTracking(why) {
    fast?.close();
    fast = null;
    $('tracking').value = 'normal';
    fastOff = why;
    // Who never chose Fast has nothing to do with this; ?fps shows it.
    if (kept('tracking') === 'fast') tell(`${why} Hand tracking is back to Normal.`);
  }

  async function useTracking() {
    if ($('tracking').value !== 'fast') { fast?.close(); fast = null; return; }
    if (fast || loadingFast || mode !== 'camera') return;
    fastMs.length = 0;
    fastOff = '';
    try {
      loadingFast = script('fast.js').then(() => AirFast.createFast(...['fast-hands', 'touch'].map((name) => new URL(`${FILES}models/${name}.onnx`, location.href).href), {
        onHands: (found) => onFast?.(found),
        onFail(error) { console.error(error); normalTracking('Fast hand tracking stopped.'); },
      }));
      const made_ = await loadingFast;
      // You may have changed your mind while it was loading.
      if ($('tracking').value === 'fast') fast = made_; else made_.close();
    } catch (error) {
      console.error(error);
      normalTracking('Fast hand tracking did not load.');
    } finally {
      loadingFast = null;
    }
  }
  let onFast = null; // what the running camera does with its answers

  // --- Grills: titanium on your teeth, in grills.js. It loads when you ask for it and the camera is on.

  let grills = null;
  let loadingGrills = false;
  async function useGrills() {
    if (!$('grills').checked) { grills?.close(); grills = null; return; }
    if (grills || loadingGrills || mode !== 'camera') return;
    loadingGrills = true;
    const failed = (error) => {
      console.error(error);
      grills = null;
      $('grills').checked = false;
      tell('Grills did not load. Check your connection and turn it on again.');
    };
    try {
      await script('gl.js');
      await script('grills.js');
      const made_ = await AirGrills.createGrills(kit, failed);
      // You may have changed your mind while it was loading.
      if ($('grills').checked) grills = made_; else made_.close();
    } catch (error) {
      failed(error);
    } finally {
      loadingGrills = false;
    }
  }

  function stopCamera() {
    cameraWanted = false;
    closeStream();
    if (mode === 'camera') setMode('touch');
  }

  // Where the mirrored camera picture sits so that it covers the whole stage.
  function cover() {
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const w = video.videoWidth * scale;
    const h = video.videoHeight * scale;
    return { x: (width - w) / 2, y: (height - h) / 2, w, h };
  }

  // --- Picture in step with your hands: an option. The page keeps the last camera pictures and shows the one that the
  // tracker has already seen, so the hands are drawn exactly where they are in it.

  const inStep = () => $('picture').value === 'step' && mode === 'camera' && !extra;
  let step = createStep();
  let film = []; // { canvas, t }, oldest first
  function keepPicture(t) {
    const canvas = film.length < 14 ? document.createElement('canvas') : film.shift().canvas;
    const [w, h] = [video.videoWidth, video.videoHeight];
    if (canvas.width !== w || canvas.height !== h) Object.assign(canvas, { width: w, height: h });
    canvas.getContext('2d', { alpha: false }).drawImage(video, 0, 0);
    film.push({ canvas, t });
  }
  function pictureFor(now) {
    if (!inStep()) return null;
    const at = step.at(now);
    return at === null ? null : film.findLast((f) => f.t <= at) ?? film[0] ?? null;
  }

  // One picture is with the tracker at a time. When it comes back, the newest one goes next.
  function watchCamera(mine) {
    let busy = false;
    let waiting = null;
    let shown = -Infinity; // the newest picture of which the hands were shown
    const times = new Map(); // of the pictures that fast tracking has: when they were made
    const plain = new Map(); // the tracker's own answers, for when fast tracking is unsure
    step = createStep();
    film = [];
    function show(hands, seen, when, for_ = extra) {
      if (seen <= shown) return; // a late correction of a picture already shown counts from the next one
      shown = seen;
      if (inStep()) step.answer(performance.now(), seen);
      followHands(hands, seen, when);
      if (extra === for_) extra?.track?.(air.hands, seen, when);
    }
    onFast = ({ t, hands, answered, ms }) => {
      if (stream !== mine || !fast) return;
      if (hands) show(hands, t, times.get(t) ?? t);
      else if (answered) { const mp = plain.get(t); if (mp) show(mp, t, times.get(t) ?? t); }
      for (const list of [times, plain]) for (const old of list.keys()) if (old < t - 1000) list.delete(old);
      if (answered) return;
      fastMs.push(ms);
      if (fastMs.length > 90) fastMs.shift();
      if (fastMs.length === 90 && [...fastMs].sort((a, b) => a - b)[45] > 25) normalTracking('Fast hand tracking is too slow on this device.');
    };
    const whenOf = ({ seen, taken }) => (taken > seen - 200 && taken < seen ? taken : seen);
    async function hurry(at) {
      const began = performance.now();
      const picture = await shrink(AirFast.LONG);
      speed.get += (performance.now() - began - speed.get) * 0.1;
      if (stream !== mine || !fast) return picture.close();
      times.set(at.seen, whenOf(at));
      return fast.picture(picture, at.seen);
    }
    const tick = video.requestVideoFrameCallback
      ? (f) => video.requestVideoFrameCallback(f)
      : (f) => { let last = video.currentTime; requestAnimationFrame(function wait(now) { if (stream !== mine) return; if (video.currentTime === last) requestAnimationFrame(wait); else f(now, {}); }); };
    const next = (now, info) => {
      if (stream !== mine) return;
      tick(next);
      if (mode !== 'camera' || document.hidden) return;
      waiting = { seen: performance.now(), taken: info.captureTime };
      if (inStep()) keepPicture(waiting.seen);
      // In step the tracker's own answers are in time, and they are more exact.
      else if (fast?.free && !extra?.plain) waiting.sent = hurry(waiting).catch((e) => console.error(e));
      if (!busy) follow();
    };
    async function follow() {
      busy = true;
      try {
        while (waiting && stream === mine) {
          const { seen, sent } = waiting;
          const when = whenOf(waiting);
          waiting = null;
          const for_ = extra;
          for_?.taken?.(when);
          const picture = await shrink();
          const { hands, person, ms, delegate } = await tracker.detect(picture, Boolean(for_?.person));
          if (stream !== mine) return;
          await sent;
          speed.real += (performance.now() - when - speed.real) * 0.1;
          if (fast && times.has(seen) && !inStep()) { plain.set(seen, hands); fast.answer(hands, seen); }
          else show(hands, seen, when, for_);
          if (person && extra && extra === for_) extra.person(person);
          speed.ms += (ms - speed.ms) * 0.1;
          speed.delegate = delegate;
        }
      } catch (error) {
        console.error(error);
        tracker = null;
        stopCamera();
        tell('Hand tracking stopped. Turn the camera on to try again.');
      } finally {
        busy = false;
      }
    }
    tick(next);
  }

  // The tracker looks at 224 px around each hand, so 640 px across finds fingertips within 1 px of the full picture.
  function shrink(long = 640) {
    const scale = Math.min(1, long / Math.max(video.videoWidth, video.videoHeight));
    const size = { resizeWidth: Math.round(video.videoWidth * scale), resizeHeight: Math.round(video.videoHeight * scale) };
    return createImageBitmap(video, size).catch(() => createImageBitmap(video));
  }

  function followHands(found, seen, taken) {
    const now = performance.now();
    if (speed.at) speed.gap += (Math.min(1000, now - speed.at) - speed.gap) * 0.05;
    speed.fps = 1000 / speed.gap;
    speed.at = now;
    speed.delay += (now - taken - speed.delay) * 0.1;

    const box = cover();
    // Where the camera is only a small picture, small movements of your hand reach the whole screen.
    const zoom = extra?.zoom ?? 1;
    if (zoom !== 1) Object.assign(box, { x: width / 2 + (box.x - width / 2) * zoom, y: height / 2 + (box.y - height / 2) * zoom, w: box.w * zoom, h: box.h * zoom });
    checkSight(found, now);
    const placed = (points) => points.map((p) => ({ x: box.x + (1 - p.x) * box.w, y: box.y + p.y * box.h }));
    air.track(found.map(({ points, world, side, shape, touch }) => ({
      side, world, touch, points: placed(points), shape: shape && { t: shape.t, points: placed(shape.points) },
    })), seen, now - taken);
    const pointing = air.hands.find((h) => !h.pinched);
    if (pointing && now - lastTip > 700) {
      lastTip = now;
      const tip = pointing.points[8];
      say(`index tip ${(tip.x / width).toFixed(3)}, ${(tip.y / height).toFixed(3)}`, `gap ${pointing.gap.toFixed(2)}`, '#8f9aa5');
    }
  }

  // Tells you what to change when the page cannot see your hands well.
  const glance = Object.assign(document.createElement('canvas'), { width: 16, height: 9 }).getContext('2d', { willReadFrequently: true });
  const sight = { at: 0, problem: '', since: 0 };
  function checkSight(found, now) {
    if (now - sight.at < 1000) return;
    sight.at = now;
    glance.drawImage(video, 0, 0, 16, 9);
    const { data } = glance.getImageData(0, 0, 16, 9);
    const light = data.reduce((sum, v, i) => sum + (i % 4 === 3 ? 0 : v), 0) / (16 * 9 * 3);
    const outside = ({ points }) => [0, 5, 17].some((i) => points[i].x < 0 || points[i].x > 1 || points[i].y < 0 || points[i].y > 1);
    const palm = ({ points }) => AirPointer.palmOf(points.map((p) => ({ x: p.x * video.videoWidth, y: p.y * video.videoHeight }))) / Math.max(video.videoWidth, video.videoHeight);
    const problem = light < 45 ? 'It is dark. Turn on a light in front of you.'
      : found.some(outside) ? 'Keep your whole hand in the picture.'
        : found.length && Math.max(...found.map(palm)) < 0.035 ? 'Come a little closer.' : '';
    if (problem !== sight.problem) Object.assign(sight, { problem, since: now });
    // Only when it lasts, so that a hand passing the edge says nothing.
    if (!problem || now - sight.since > 1500) $('sight').textContent = problem;
  }

  // --- Undo --------------------------------------------------------------------
  // Whatever is on the stage can be saved as plain values: the strings, or what the mode made.

  const past = [];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  // Call before anything changes. Nothing changed after all? Then undo skips it.
  function remember() {
    const stage_ = extra ?? air;
    if (!stage_.save) return;
    const now = stage_.save();
    if (past.length && same(past.at(-1), now)) return;
    past.push(now);
    if (past.length > 40) past.shift();
  }
  function undo() {
    const stage_ = extra ?? air;
    while (past.length) {
      const before = past.pop();
      if (typeof before === 'function') { if (before()) return tell('The last layer of the loop is gone.', true); continue; }
      if (same(before, stage_.save())) continue;
      silence();
      stage_.load(before);
      return tell('');
    }
    return tell('Nothing to undo.', true);
  }

  // --- Hands -------------------------------------------------------------------
  // A pinch is a press: on a button of the page, or on what is in the air.

  const onButton = new Set(); // hands that pressed a button and have not opened since
  let buttons = [];
  let buttonsAt = -Infinity;
  function buttonAt(p, now) {
    if (now - buttonsAt > 300) {
      buttonsAt = now;
      // Not the camera button: without a camera your hands could not press it again.
      buttons = [...document.querySelectorAll('#tools :is(button, select, input), #controls :is(button:not(#camera), select, input)')]
        .map((element) => ({ element, box: (element.closest('label') ?? element).getBoundingClientRect() })).filter(({ element, box }) => box.width && !element.disabled);
    }
    const [x, y] = [p.x * ratio, p.y * ratio];
    const off = ({ box }) => Math.hypot(Math.max(box.left - x, 0, x - box.right), Math.max(box.top - y, 0, y - box.bottom));
    const best = buttons.reduce((a, b) => (!a || off(b) < off(a) ? b : a), null);
    return best && off(best) < 14 ? best.element : null;
  }
  function press(element) {
    if (element.tagName === 'SELECT') {
      element.selectedIndex = (element.selectedIndex + 1) % element.length;
      element.dispatchEvent(new Event('change'));
    } else element.click();
    element.classList.add('pressed');
    setTimeout(() => element.classList.remove('pressed'), 250);
    buttonsAt = -Infinity;
  }

  const asEvent = (id, { t, aim, reach, hand }) => ({ pointerId: `hand ${id}`, pointerType: 'hand', timeStamp: t, aim, reach, hand });
  air.setTaker({
    down(id, p, more) {
      const button = buttonAt(more.aim, more.t);
      if (button) { onButton.add(id); return press(button); }
      if (practice.takes) return;
      remember();
      if (extra) extra.pointer?.('down', p, asEvent(id, more)); else air.mine.down(id, p, more);
      practice.on('down', more.aim);
    },
    move(id, p, more) {
      if (onButton.has(id)) return;
      if (extra) extra.pointer?.('move', p, asEvent(id, more)); else air.mine.move(id, p, more);
      practice.on('move', p);
    },
    up(id, p, more) {
      if (onButton.delete(id)) return;
      const held = extra ? extra.pointer?.('up', p, asEvent(id, more)) : air.mine.up(id, p, more);
      practice.on('up', p);
      return held;
    },
  });

  // --- Mouse, touch and keys -------------------------------------------------

  const pointers = new Map();
  const spot = (e) => ({ x: e.clientX / ratio, y: e.clientY / ratio });

  stage.addEventListener('pointerdown', (e) => {
    wakeAudio();
    remember();
    const p = spot(e);
    stage.setPointerCapture(e.pointerId);
    if (extra) return extra.pointer?.('down', p, e);
    // Dragging a mouse pulls a string. A finger on the screen plays; two fingers pull.
    air.down(e.pointerId, p, { pull: e.pointerType === 'mouse' ? 12 : Infinity });
    pointers.set(e.pointerId, { p, t: e.timeStamp, pressed: true, marks: new WeakMap() });
  });

  stage.addEventListener('pointermove', (e) => {
    const p = spot(e);
    if (extra) return extra.pointer?.('move', p, e);
    const pointer = pointers.get(e.pointerId);
    if (!pointer) {
      pointers.set(e.pointerId, { p, t: e.timeStamp, pressed: false, marks: new WeakMap() });
      return;
    }
    const busy = pointer.pressed && (air.move(e.pointerId, p) || e.pointerType === 'mouse');
    if (!busy) air.path(pointer.p, p, e.timeStamp - pointer.t, performance.now(), { marks: pointer.marks });
    pointer.p = p;
    pointer.t = e.timeStamp;
  });

  function pointerUp(e) {
    if (extra) return extra.pointer?.('up', spot(e), e);
    air.up(e.pointerId, spot(e), { t: performance.now() });
    pointers.delete(e.pointerId);
  }
  stage.addEventListener('pointerup', pointerUp);
  stage.addEventListener('pointercancel', pointerUp);
  stage.addEventListener('pointerleave', pointerUp);

  addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && e.key.toLowerCase() === 'z' && mode !== 'start') { e.preventDefault(); return undo(); }
    if ((e.repeat && !extra?.keepsGoing) || e.metaKey || e.ctrlKey || e.altKey || e.target.tagName === 'SELECT') return;
    if (extra?.key && (!['BUTTON', 'INPUT'].includes(e.target.tagName) || (e.target.tagName === 'BUTTON' && /^\d$/.test(e.key)))) {
      wakeAudio();
      if (extra.key(e.key)) e.preventDefault();
    }
    if (!/^\d$/.test(e.key)) return;
    const string = [...air.strings].sort((a, b) => a.a.x + a.b.x - b.a.x - b.b.x)[(Number(e.key) + 9) % 10];
    if (!string) return;
    wakeAudio();
    air.play(string, 2200, 0.3, performance.now());
  });

  // --- Drawing ----------------------------------------------------------------

  let density = Math.min(devicePixelRatio, 2);

  function resize() {
    ratio = Math.max(innerWidth, innerHeight) / LONG_EDGE;
    width = innerWidth / ratio;
    height = innerHeight / ratio;
    stage.width = innerWidth * density;
    stage.height = innerHeight * density;
    if (mode === 'start') fillHarp();
  }

  // The strip along the bottom that belongs to the buttons.
  const barHeight = () => $('controls').offsetHeight / ratio;
  function fillHarp() { air.harp(width, height - barHeight()); }

  // The page behind the canvas shows the camera or a plain colour. A recording needs them in the canvas itself.
  function drawBackground(picture = video) {
    g.fillStyle = look.page;
    if (mode !== 'camera' || !video.videoWidth) return g.fillRect(0, 0, width, height);
    const { x, y, w, h } = cover();
    g.save();
    g.translate(width, 0);
    g.scale(-1, 1);
    g.drawImage(picture, x, y, w, h);
    g.restore();
    if (!look.fade) return;
    g.save();
    g.globalCompositeOperation = 'saturation';
    g.fillStyle = '#888';
    g.fillRect(0, 0, width, height);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = look.fade;
    g.fillStyle = look.page;
    g.fillRect(0, 0, width, height);
    g.restore();
  }

  // A plucked string is a sum of standing waves, each fading faster than the one below it.
  const STEPS = 32;
  const WAVES = Array.from({ length: 6 }, (_, n) => Array.from({ length: STEPS + 1 }, (_, i) => Math.sin((n + 1) * Math.PI * i / STEPS)));

  function shapeOf(string, age) {
    const { hit, a, b, bend } = string;
    const path = new Path2D();
    path.moveTo(a.x, a.y);
    if (age > RING_MS || bend || calm.matches) {
      if (bend) path.lineTo(bend.x, bend.y);
      path.lineTo(b.x, b.y);
      return path;
    }
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const size = Math.min(34, long * 0.1) * Math.min(1, 0.25 + hit.speed / 3500);
    const share = WAVES.map((_, k) => Math.sin((k + 1) * Math.PI * hit.along) / (k + 1) ** 2 * Math.cos(age * 0.06 * (k + 1)) * Math.exp(-age * (k + 1) / 1100));
    for (let i = 1; i <= STEPS; i++) {
      let y = 0;
      for (let k = 0; k < 6; k++) y += WAVES[k][i] * share[k];
      const u = i / STEPS;
      path.lineTo(a.x + (b.x - a.x) * u - (b.y - a.y) / long * y * size, a.y + (b.y - a.y) * u + (b.x - a.x) / long * y * size);
    }
    return path;
  }

  function drawString(string, now) {
    const { a, b, hit } = string;
    const age = hit ? now - hit.t : Infinity;
    const loud = Math.exp(-age / 700);
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    // Sideways, always to the lower right, so that all shadows fall the same way.
    const turn = b.y - a.y < 0 || (b.y === a.y && b.x > a.x) ? -1 : 1;
    const side = { x: (b.y - a.y) / long * turn, y: -(b.x - a.x) / long * turn };

    g.lineJoin = 'round';
    g.lineCap = 'butt';
    const shape = shapeOf(string, age);
    // Moments just before and after this one: to the eye a ringing string is a blur, not a line.
    if (age < RING_MS && !string.bend && !calm.matches) {
      g.strokeStyle = colourOf(string);
      g.lineWidth = 1.4;
      g.globalAlpha = look.ghost * 2 * Math.exp(-age / 1000);
      for (const shift of [-34, 17, 40]) g.stroke(shapeOf(string, Math.max(0, age + shift)));
    }
    for (const [w, colour, alpha, shift, dashes] of look.layers(string, loud)) {
      g.globalAlpha = alpha;
      g.strokeStyle = colour;
      g.lineWidth = w;
      g.setLineDash(dashes ?? []);
      g.translate(side.x * shift, side.y * shift);
      g.stroke(shape);
      g.translate(-side.x * shift, -side.y * shift);
    }
    g.setLineDash([]);
    g.globalAlpha = 1;
    if (string.plain) return;
    drawEnd(a, string);
    drawEnd(b, string);

    const label = long < (string.least ?? REMOVE_BELOW) ? 'remove' : look.label?.(string.note.name) ?? flat(string.note.name);
    const top = a.y < b.y ? a : b;
    g.font = look.font;
    g.textAlign = 'center';
    g.lineWidth = 4;
    g.strokeStyle = look.edge;
    g.strokeText(label, top.x, top.y - 14);
    g.fillStyle = look.ink;
    g.fillText(label, top.x, top.y - 14);
  }

  function drawEnd({ x, y }, string) {
    const disc = (r, colour) => {
      g.fillStyle = colour;
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fill();
    };
    if (look.end === 'ball') {
      disc(8, 'rgba(0, 0, 0, 0.35)');
      disc(6.5, colourOf(string));
      disc(2.4, '#1a1a1a');
    } else if (look.end === 'dot') {
      disc(4.5, look.ink);
    } else if (look.end === 'post') {
      disc(7.5, '#15171a');
      disc(6, '#8d9497');
      g.fillStyle = '#2b2e30';
      g.fillRect(x - 5, y - 0.9, 10, 1.8);
    } else {
      g.strokeStyle = '#fff';
      g.lineWidth = 2;
      g.beginPath();
      g.arc(x, y, 6, 0, 7);
      g.stroke();
    }
  }

  // Sparks fly off where the string was hit, along the way the string swings.
  let sparks = [];
  function spark(string, speed, along) {
    if (calm.matches || !look.sparks) return;
    const from = pointAt(string, along);
    const angle = Math.atan2(string.b.y - string.a.y, string.b.x - string.a.x) + Math.PI / 2;
    const count = 8 + Math.min(26, speed / 130);
    for (let i = 0; i < count; i++) {
      const way = angle + (Math.random() - 0.5) * 2.2 + (i % 2) * Math.PI;
      const v = (0.05 + Math.random() ** 2 * 0.4) * Math.min(1.4, 0.5 + speed / 3000);
      sparks.push({ ...from, vx: Math.cos(way) * v, vy: Math.sin(way) * v, life: 1, fade: 0.0009 + Math.random() * 0.002, colour: i % 3 ? '#fff' : colourOf(string) });
    }
    if (sparks.length > 600) sparks = sparks.slice(-600);
  }

  function drawSparks(dt) {
    g.lineWidth = 2;
    g.lineCap = 'round';
    for (const p of sparks) {
      p.vy += 0.0004 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= p.fade * dt;
      if (p.life <= 0) continue;
      g.globalAlpha = p.life;
      g.strokeStyle = p.colour;
      g.beginPath();
      g.moveTo(p.x, p.y);
      g.lineTo(p.x - p.vx * 22, p.y - p.vy * 22);
      g.stroke();
    }
    g.globalAlpha = 1;
    sparks = sparks.filter((p) => p.life > 0);
  }

  // The ring around thumb and index closes as they do, and fills up on a pinch.
  function drawHand(hand, now) {
    const circle = (p, r, share = 1) => {
      g.beginPath();
      g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
    };
    // Not while the hand flies past: you are playing then, and everything would flash.
    const calmHand = Math.hypot(...hand.drift ?? [0, 0]) * 1000 < 2.5 * hand.palm;
    const button = hand.held || hand.theirs || !calmHand ? null : buttonAt(hand.point, now);
    if (button) near.add(button);
    if (extra?.ownHands && !button) return;
    const target = hand.held || hand.theirs || button || hand.lost || !calmHand ? null : (extra ?? air).targetAt?.(hand.point, reachOf(hand.palm));
    if (target) drawTarget(target);
    const style = $('hands').value !== 'look' ? $('hands').value : look.hand === 'bones' ? 'lines' : extra ? 'ring' : 'dots';
    if (AirHands[style]) AirHands[style](g, hand, { now, closed: air.closed(hand), calm: calm.matches });
    else if (style === 'lines') drawBones(hand);
    else if (style === 'dots') {
      for (const tip of hand.pinched ? TIPS.slice(2) : TIPS) {
        circle(hand.points[tip], 5);
        g.globalAlpha = 0.7;
        g.fillStyle = look.ink;
        g.fill();
      }
      g.globalAlpha = 1;
    }
    const closed = air.closed(hand);
    const r = 24 - 8 * closed;
    g.lineCap = 'round';
    if (hand.held && !hand.lost) {
      circle(hand.point, r);
      g.globalAlpha = 0.55;
      g.fillStyle = look.ink;
      g.fill();
      g.globalAlpha = 1;
    }
    // Lost for a moment: the ring is dashed and everything waits.
    if (hand.lost) g.setLineDash([5, 9]);
    for (const [w, colour, alpha, share] of [[7, look.edge, 0.9, 1], [2, look.ink, 0.45, 1], [4.5, look.ink, 1, closed]]) {
      circle(hand.point, r, share);
      g.globalAlpha = alpha;
      g.lineWidth = w;
      g.strokeStyle = colour;
      g.stroke();
    }
    g.globalAlpha = 1;
    g.setLineDash([]);
  }

  // How far you are in your song.
  function drawSong() {
    const y = height - barHeight() - 3;
    for (const [colour, alpha, share] of [[look.edge, 0.6, 1], [look.ink, 0.9, song.plan.share]]) {
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.fillRect(0, y, width * share, 3);
    }
    g.globalAlpha = 1;
  }

  // Lights up what a pinch would take now: a point, a line or an outline.
  function drawTarget({ line, closed, r = 17 }) {
    g.beginPath();
    if (line.length === 1) g.arc(line[0].x, line[0].y, r, 0, 7);
    else line.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    if (closed) g.closePath();
    g.lineJoin = g.lineCap = 'round';
    for (const [w, colour, alpha] of [[13, '#ffd866', 0.35], [4, '#ffd866', 1]]) {
      g.lineWidth = w;
      g.strokeStyle = colour;
      g.globalAlpha = alpha;
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  let near = new Set(); // buttons under a hand
  let wasNear = near;
  function markButtons() {
    for (const b of wasNear) if (!near.has(b)) b.classList.remove('near');
    for (const b of near) b.classList.add('near');
    wasNear = near;
    near = new Set();
  }

  function drawBones(hand) {
    g.strokeStyle = '#ff3b1f';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    g.beginPath();
    for (const chain of BONES) chain.forEach((i, k) => g[k ? 'lineTo' : 'moveTo'](hand.points[i].x, hand.points[i].y));
    g.stroke();
    g.fillStyle = '#8df23c';
    g.beginPath();
    for (const p of hand.points) {
      g.moveTo(p.x, p.y);
      g.arc(p.x, p.y, 5, 0, 7);
    }
    g.fill();
  }

  function drawPanel() {
    const narrow = width < 800;
    const w = Math.min(420, width - 24);
    const rows = narrow ? log.slice(-4) : log;
    const h = 62 + (narrow ? 4 : 9) * 18;
    const x = width - w - (narrow ? 12 : 0);
    const y = narrow ? kit.top + 12 : height - barHeight() - h;
    const row = (left, right, colour, at) => {
      g.fillStyle = colour;
      g.textAlign = 'left';
      g.fillText(left, x + 12, at, w * 0.56);
      if (left[0] === '>') g.fillStyle = '#fff';
      g.fillText(right, x + w * 0.62, at, w * 0.36);
    };
    g.fillStyle = 'rgba(0, 0, 0, 0.82)';
    g.fillRect(x, y, w, h);
    g.font = '14px ui-monospace, Menlo, Consolas, monospace';
    row('live tracking', `${Math.round(speed.fps)} fps  ${Math.round(speed.ms)} ms`, '#fff', y + 20);
    row(`hands ${air.hands.length}  points ${air.hands.length * 21}`, `strings ${air.strings.length}`, '#ffb84d', y + 42);
    rows.forEach((r, i) => row(`> ${r.left}`, `→ ${r.right}`, r.colour, y + 64 + i * 18));
  }

  let recorder = null;
  let drawnAt = performance.now();
  function draw(now, picture, dt) {
    g.setTransform(density * ratio, 0, 0, density * ratio, 0, 0);
    const metal = mode === 'camera' && !extra?.opaque ? grills : null;
    // The video behind the canvas may be a picture further than the metal, so then the canvas paints both.
    if (picture || metal?.showing || (recorder && !extra?.opaque)) drawBackground(picture?.canvas);
    else g.clearRect(0, 0, width, height);
    metal?.draw(g, picture?.canvas ?? video, now, picture?.t);
    extra?.draw(g, now, dt);
    for (const string of air.strings) drawString(string, now);
    practice.draw(g);
    for (const hand of air.hands) drawHand(hand, now);
    if (together && !extra) for (const hand of together.hands) drawHand(hand, now);
    if (song && $('sound').value === 'song' && !extra) drawSong();
    markButtons();
    if (sparks.length) drawSparks(dt);
    if (mode === 'camera' && look.log && !extra) drawPanel();
  }

  // Fewer pixels when a phone cannot keep up. If that does not help, something else is
  // slow (or the phone saves power at 30 fps), and the sharp picture comes back.
  const pace = { frames: 0, late: 0, fps: 60, since: performance.now(), steps: [1.5, 1].filter((d) => d < density), full: density, before: 0 };
  function keepPace(now) {
    const took = now - drawnAt;
    drawnAt = now;
    if (took > 250) return Object.assign(pace, { frames: 0, late: 0, since: now }); // the tab was away
    pace.frames++;
    if (took > 21) pace.late++;
    if (pace.frames < 90) return;
    pace.fps = pace.frames / (now - pace.since) * 1000;
    const share = pace.late / pace.frames;
    Object.assign(pace, { frames: 0, late: 0, since: now });
    if (meter) showMeter(share);
    // Fewer pixels did not help and it is exactly half: that is what an iPhone does to save power.
    if (!pace.steps && !pace.told && mode === 'camera' && share > 0.9 && Math.abs(pace.fps - 30) < 1.5 && matchMedia('(pointer: coarse)').matches) {
      pace.told = true;
      tell('This phone draws only 30 pictures a second. If Low Power Mode is on, turn it off and everything moves twice as smoothly.', true);
    }
    if (share < 0.08 || recorder || !pace.steps) return;
    const next = pace.steps.shift();
    if (!next) pace.steps = null;
    density = next ?? (share > pace.before * 0.7 ? pace.full : density);
    pace.before ||= share;
    resize();
  }

  // Open the page with ?fps to see how a phone copes.
  const meter = new URLSearchParams(location.search).has('fps');
  $('meter').hidden = !meter;
  function showMeter(late) {
    $('meter').style.top = `${$('tools').getBoundingClientRect().bottom + 8}px`; // under the buttons, which would cover it
    const camera = stream?.getVideoTracks()[0].getSettings();
    $('meter').textContent = [
      `drawing ${Math.round(pace.fps)} fps, ${Math.round(late * 100)}% late, sharpness ${density}`,
      camera && `camera ${camera.width} x ${camera.height}, ${Math.round(camera.frameRate) || '?'} fps`,
      camera && `hands ${Math.round(speed.fps)} per s, ${Math.round(speed.ms)} ms on ${speed.delegate} (${tracker?.place}), ${Math.round(speed.delay)} ms behind (tracker ${Math.round(speed.real)} ms)`,
      inStep() && film.length && `picture in step, ${Math.round(performance.now() - (pictureFor(performance.now())?.t ?? performance.now()))} ms old`,
      camera && (fast || fastOff) && `fast tracking ${fastMs.length ? Math.round(fastMs.reduce((a, b) => a + b, 0) / fastMs.length * 10) / 10 : '-'} ms, ${Math.round(speed.get)} ms to get a picture`,
      camera && fastOff,
    ].filter(Boolean).join('\n');
  }

  function frame() {
    const now = performance.now();
    const picture = pictureFor(now);
    air.glide(now, picture?.t);
    if (audio) slide();
    const dt = Math.min(50, now - drawnAt); // keepPace() starts counting again
    keepPace(now); // before drawing: a change of sharpness empties the canvas
    draw(now, picture, dt);
    requestAnimationFrame(frame);
  }

  // --- Modes -------------------------------------------------------------------
  // Everything but Strings is in modes/<name>.js and loads when it is first picked. Each file adds a function to
  // AirModes that takes `kit` and returns { start, stop, draw(g, now, dt) } and what it needs of
  //   plain        it needs the tracker's own answers, also with fast tracking
  //   keepsGoing   a key that you hold down counts again and again
  //   opaque       it paints the whole picture itself, ownHands: and the hands too
  //   person(mask) where the person is, for every camera picture; taken() runs when that picture is made
  //   track(hands, t, when the picture was made), onEvent(event), pointer('down' | 'move' | 'up', point, event), key(key), clear()

  const GAMES = {
    strings: { files: [] },
    panes: { files: ['gestures.js', 'gl.js', 'modes/panes.js'], camera: true },
    vanish: { files: ['gestures.js', 'gl.js', 'strokes.js', 'modes/vanish.js'], camera: true },
    tree: { files: ['gestures.js', 'modes/tree.js'] },
    pong: { files: ['gestures.js', 'pong-physics.js', 'markers.js', 'modes/pong.js'] },
    scans: { files: ['gestures.js', 'gl.js', 'nifti.js', 'knife.js', 'modes/scans.js'] },
    rain: { files: ['gestures.js', 'gl.js', 'depth.js', 'fire.js', 'modes/rain.js'], camera: true },
    time: { files: ['clips.js', 'modes/time.js'] },
    drums: { files: ['sticks.js', 'modes/drums.js'] },
    pottery: { files: ['clay.js', 'modes/pottery.js'] },
    planets: { files: ['gl.js', 'orbits.js', 'crash.js', 'modes/planets.js'] },
  };
  globalThis.AirModes = {};
  const THREE_JS = 'https://cdn.jsdelivr.net/npm/three@0.188.0/build/three.module.min.js';
  const made = {};
  let game = 'strings';
  let extra = null; // the running mode, or null for Strings
  let shelf = []; // the strings that wait while another mode runs

  const scripts = {};
  const script = (src) => (scripts[src] ??= new Promise((resolve, reject) => {
    const tag = Object.assign(document.createElement('script'), { src, onload: resolve });
    tag.onerror = () => { delete scripts[src]; tag.remove(); reject(new Error(`${src} did not load`)); };
    document.head.append(tag);
  }));

  const kit = {
    FILES, air, video, stage, calm, tell, understood, cover, remember, undo,
    three: () => import(THREE_JS),
    get width() { return width; },
    get height() { return height; },
    get floor() { return height - barHeight(); },
    get top() { return $('tools').offsetHeight / innerHeight * height; }, // below the mode's own buttons
    get look() { return look; },
    get lookName() { return $('look').value; },
    get scale() { return $('scale').value; },
    get camera() { return mode === 'camera' && video.videoWidth > 0; },
    get slow() { return density < pace.full; },
    // Claps, hearts and other special gestures only count when you ask for them.
    get shortcuts() { return $('shortcuts').checked; },
    // Plays a note at a place in the picture. Change `note.freq` of what comes back to bend it while it rings.
    play(note, { x, y }, force = 0.5, delay = 0) {
      const at = { note: { ...note }, a: { x, y }, b: { x, y }, bend: null };
      sound(at, 200 + 4000 * force, 0.4, delay);
      return at;
    },
    step: (index) => noteAt(index, $('scale').value),
    // A drum that you play yourself: the loop hears it too.
    drum(name, force, delay = 0) {
      if (audio?.ctx.state !== 'running') return;
      drum(name, force, delay);
      music?.heard([{ drum: name, force, delay }], 0);
    },
    loadDrums() { if (audio) for (const name of DRUMS) Promise.resolve(loadDrum(name)).catch((e) => { delete drums[name]; console.error(e); tell('The drums did not load. Check your connection and pick this mode again.'); }); },
    get latency() { return audio?.ctx.outputLatency || 0; }, // seconds between playing and hearing
    get clock() { return audio?.ctx.state === 'running' ? audio.ctx.currentTime : 0; },
    get audio() { return audio; },
    // The camera picture, small, for modes that paint over it.
    inset(g) {
      if (!kit.camera) return null;
      const w = Math.min(230, width * 0.26);
      const h = w * video.videoHeight / video.videoWidth;
      const x = width - w - 14;
      const strip = $('tools').getBoundingClientRect(); // on a phone the picture goes below the buttons
      const y = strip.right / innerWidth * width > x - 8 ? kit.top + 14 : 14;
      g.save();
      g.translate(x + w, y);
      g.scale(-1, 1);
      g.drawImage(video, 0, 0, w, h);
      g.restore();
      g.strokeStyle = look.ink;
      g.lineWidth = 1.5;
      g.strokeRect(x, y, w, h);
      return { x, y, w, h };
    },
    save(blob, name) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = name;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
    },
    // A button or a list in the strip that belongs to the mode.
    button(text, onclick, attributes = {}) {
      const button = Object.assign(document.createElement('button'), { textContent: text, onclick() { wakeAudio(); onclick(button); } });
      Object.assign(button, attributes);
      $('own').append(button);
      return button;
    },
    choice(text, key, options, use) {
      const label = Object.assign(document.createElement('label'), { textContent: `${text} ` });
      const list = document.createElement('select');
      for (const [value, name] of Object.entries(options)) list.append(new Option(name, value));
      if (kept(key) in options) list.value = kept(key);
      list.onchange = () => { keep(key, list.value); use(list.value); };
      label.append(list);
      $('own').append(label);
      use(list.value);
      return list;
    },
  };

  function leave() {
    if (!extra) return;
    practice.end();
    extra.stop();
    extra = null;
    $('own').replaceChildren();
    silence();
    air.clear();
  }

  async function enter() {
    const name = game;
    if (extra && extra === made[name]) {
      tell(extra.hint?.() ?? '', true);
      if (mode === 'camera') practice.begin(name);
      return;
    }
    const { files, camera } = GAMES[name];
    try {
      if (!made[name]) {
        tell('Loading…');
        for (const file of files) await script(file);
        made[name] ??= await AirModes[name](kit);
      }
    } catch (error) {
      console.error(error);
      if (game === name) { pick('strings'); tell('This mode did not load. Check your connection and pick it again.'); }
      return;
    }
    if (game !== name || extra) return;
    extra = made[name];
    air.clear();
    extra.start();
    tell(extra.hint?.() ?? '', true);
    if (camera && mode !== 'camera') startCamera();
    else if (mode === 'camera') practice.begin(name);
  }

  function pick(name) {
    if (name === game) return;
    if (!extra && game === 'strings' && mode !== 'start') shelf = air.strings.map(({ a, b }) => [{ ...a }, { ...b }]);
    leave();
    practice.end();
    past.length = 0;
    game = name;
    $('game').value = name;
    document.body.dataset.game = name;
    try { history.replaceState(null, '', name === 'strings' ? location.pathname + location.search : `#${name}`); } catch { /* some file:// pages refuse */ }
    describe();
    if (mode === 'start') return;
    silence();
    music?.stop();
    if (name !== 'strings') together?.end();
    air.clear();
    tell('');
    if (name !== 'strings') return enter();
    shelf.forEach(([a, b]) => air.add(a, b));
    tell(stringsHint(), true);
    if (mode === 'camera') practice.begin(name);
  }

  function describe() {
    for (const choice of document.querySelectorAll('#games input')) choice.checked = choice.value === game;
    for (const text of document.querySelectorAll('#intro [data-for]')) text.hidden = text.dataset.for !== game;
    $('without-camera').hidden = Boolean(GAMES[game].camera);
  }

  // The first time in a mode you practise it on the real thing. The very first time the page also learns your pinch.
  const practice = AirPractice.create({
    createFit, tell, undo, hands: () => air.hands, size: () => ({ width, height: height - barHeight() }), top: () => kit.top,
    known: (key) => kept(key) !== null, keep: (key, value) => keep(key, value), setFit: (fit) => air.setFit(fit),
    onChange(on) { $('skip').hidden = !on; buttonsAt = -Infinity; if (!on && mode === 'camera') tell(extra?.hint?.() ?? '', true); },
  });

  // --- Recording ---------------------------------------------------------------

  function record() {
    if (recorder) return recorder.stop();
    wakeAudio();
    const picture = stage.captureStream(30);
    const ears = audio.ctx.createMediaStreamDestination();
    audio.out.connect(ears);
    const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const parts = [];
    recorder = new MediaRecorder(new MediaStream([...picture.getTracks(), ...ears.stream.getTracks()]), { mimeType: type, videoBitsPerSecond: 8e6 });
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = () => {
      picture.getTracks().forEach((t) => t.stop());
      audio.out.disconnect(ears);
      recorder = null;
      $('record').textContent = 'Record';
      $('record').ariaPressed = 'false';
      kit.save(new Blob(parts, { type }), `midair.${type.includes('mp4') ? 'mp4' : 'webm'}`);
      tell('Saved to your downloads.');
      setTimeout(() => { if ($('status').textContent.startsWith('Saved')) tell(''); }, 4000);
    };
    recorder.start();
    $('record').textContent = 'Stop and save';
    $('record').ariaPressed = 'true';
  }
  if (!('MediaRecorder' in window) || !stage.captureStream) $('record').hidden = true;

  // --- Buttons -------------------------------------------------------------------

  function silence() { [...voices.keys()].forEach((s) => hush(s)); stopSinging(); }

  $('with-camera').onclick = () => { wakeAudio(); startCamera(); };
  $('without-camera').onclick = () => {
    wakeAudio();
    setMode('touch');
    if (game !== 'strings') { air.clear(); return enter(); }
    tell(stringsHint(), true);
  };
  $('camera').onclick = () => {
    wakeAudio();
    if (mode === 'camera') { stopCamera(); tell(''); } else startCamera();
  };
  $('harp').onclick = () => { remember(); silence(); understood(); fillHarp(); };
  $('clear').onclick = () => { remember(); silence(); if (extra) extra.clear?.(); else air.clear(); };
  $('undo').onclick = undo;
  $('together').onclick = async () => { if (together?.on) return together.end(); (await openTogether())?.open(); };
  $('music').onclick = async () => {
    const open = $('music').ariaExpanded !== 'true';
    $('music').ariaExpanded = String(open);
    $('band').hidden = !open;
    if (open) $('music').scrollIntoView({ inline: 'start', block: 'nearest' }); // on a phone the panel is past the edge
    buttonsAt = -Infinity;
    await openMusic();
  };
  // music.js takes this button over once it is there.
  $('loop').onclick = async () => { if (await openMusic()) $('loop').click(); };
  $('practise').onclick = () => { if (mode === 'camera') practice.begin(game, true); else tell('Practising needs the camera.', true); };
  $('skip').onclick = () => practice.end();
  $('record').onclick = record;
  $('more').onclick = () => { $('more').ariaExpanded = String($('more').ariaExpanded !== 'true'); };

  for (const [id, { name, group }] of Object.entries(SOUNDS)) {
    let list = $('sound').querySelector(`[label="${group}"]`);
    if (!list) $('sound').append(list = Object.assign(document.createElement('optgroup'), { label: group }));
    list.append(new Option(name, id));
  }
  $('sound').append(new Option('Your song…', 'song'));

  // Private windows and some file:// pages refuse storage; then choices last until the page closes.
  // Still under the old name of this page, or everybody would lose their settings and their pinch.
  const keep = (key, value) => { try { localStorage.setItem(`air-strings ${key}`, value); } catch { /* not kept */ } };
  const kept = (key) => { try { return localStorage.getItem(`air-strings ${key}`); } catch { return null; } };

  const choices = {
    sound() {
      const list = $('sound');
      $('knob').style.setProperty('--turn', `${list.selectedIndex / (list.length - 1) * 270 - 135}deg`);
      loadSound();
    },
    scale() { air.setScale($('scale').value); },
    look() {
      look = LOOKS[$('look').value];
      document.body.dataset.look = $('look').value;
      document.querySelector('meta[name=theme-color]').content = look.page;
      sparks = [];
      extra?.restyle?.();
    },
  };
  for (const [key, use] of Object.entries(choices)) {
    const list = $(key);
    const before = kept(key);
    if ([...list.options].some((o) => o.value === before)) list.value = before;
    // Your song is gone when the page closes, so next time the page starts with the sound before it.
    list.onchange = () => { if (list.value !== 'song') keep(key, list.value); use(); };
    use();
  }
  $('picture').value = kept('picture') === 'step' ? 'step' : 'live';
  $('picture').onchange = () => { keep('picture', $('picture').value); step = createStep(); film = []; };
  $('way').value = kept('way') === 'own' ? 'own' : 'next';
  $('way').onchange = () => { keep('way', $('way').value); silence(); song?.plan.restart(); showSong(); if (song) tell(songHint(), true); };
  $('song-file').onclick = () => {
    wakeAudio();
    if (navigator.userActivation?.isActive === false) return tell('Tap this button on the screen. Browsers do not open files for a hand in the air.');
    $('file').click();
  };
  $('file').onchange = () => { const [file] = $('file').files; $('file').value = ''; if (file) openSong(file); };
  $('song-again').onclick = () => { stopSinging(); song.plan.restart(); };
  $('song-part').onclick = () => song.plan.movePart(Math.max(4, 4 * Math.ceil(air.strings.length / 4)));
  addEventListener('dragover', (e) => e.preventDefault());
  addEventListener('drop', (e) => { e.preventDefault(); const [file] = e.dataTransfer.files; if (file) openSong(file); });
  if ([...$('hands').options].some((o) => o.value === kept('hands'))) $('hands').value = kept('hands');
  $('hands').onchange = () => keep('hands', $('hands').value);
  $('tracking').value = kept('tracking') === 'normal' ? 'normal' : 'fast';
  $('tracking').onchange = () => { keep('tracking', $('tracking').value); useTracking(); };
  $('shortcuts').checked = kept('shortcuts') === 'on';
  $('shortcuts').onchange = () => keep('shortcuts', $('shortcuts').checked ? 'on' : 'off');
  $('grills').checked = kept('grills') === 'on';
  $('grills').onchange = () => {
    keep('grills', $('grills').checked ? 'on' : 'off');
    useGrills();
    if ($('grills').checked) tell(mode === 'camera' ? 'Show your teeth.' : 'Turn the camera on and show your teeth.', true);
  };
  try { air.setFit(JSON.parse(kept('pinch'))); } catch { /* the usual pinch */ }
  $('game').onchange = () => { wakeAudio(); pick($('game').value); };
  for (const choice of document.querySelectorAll('#games input')) choice.onchange = () => pick(choice.value);
  const asked = location.hash.slice(1);
  // The link in the code that another device shows.
  const invited = () => { if (location.hash.startsWith('#with=')) { const code = location.hash; history.replaceState(null, '', location.pathname + location.search); openTogether().then((t) => t?.asked(code)); return true; } };
  if (!invited() && asked in GAMES) pick(asked);
  addEventListener('hashchange', () => { if (invited()) return; const name = location.hash.slice(1) || 'strings'; if (name in GAMES) pick(name); });

  $('knob').onclick = () => {
    const list = $('sound');
    wakeAudio();
    list.selectedIndex = (list.selectedIndex + 1) % list.length;
    list.onchange();
  };

  document.addEventListener('visibilitychange', async () => {
    if (mode !== 'camera') return;
    if (document.hidden) {
      closeStream();
    } else if (!stream) {
      try {
        await openCamera();
      } catch {
        stopCamera();
        tell('The camera did not come back. Turn it on again.');
      }
    }
  });

  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(frame);
})();
