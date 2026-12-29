(() => {
  'use strict';
  const { LONG_EDGE, REMOVE_BELOW, pointAt, bendRatio, createAir, pluck } = AirStrings;
  const TASKS = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.5.0';
  const MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
  const BONES = [
    [0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [0, 17, 18, 19, 20], [5, 9, 13, 17],
  ];

  // One colour per step of the scale, the same in every octave.
  const COLOURS = ['#ff7f9c', '#ff9d4d', '#5fe0b0', '#ffdf5a', '#a78bff'];
  const RING_MS = 4000;

  const colourOf = (string) => COLOURS[string.note.index % 5];
  const pretty = (name) => name.replace('b', '♭');
  const $ = (id) => document.getElementById(id);
  const stage = $('stage');
  const video = $('video');
  const g = stage.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  let width = LONG_EDGE;
  let height = 720;
  let ratio = 1; // css pixels per frame unit

  const air = createAir(onEvent);

  // --- Sound ---------------------------------------------------------------

  let audio = null;
  const voices = new Map(); // string → the note it is sounding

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
    limiter.connect(ctx.destination);
    audio = { ctx, input, limiter };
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

  function sound(string, speed, along, delay) {
    if (!audio || audio.ctx.state !== 'running') return;
    const { ctx, input } = audio;
    const force = Math.min(1, Math.max(0, (speed - 200) / 4000)) ** 0.6;
    const { samples, rate } = pluck(string.note.freq, force, along, ctx.sampleRate);
    const buffer = ctx.createBuffer(1, samples.length, ctx.sampleRate);
    buffer.copyToChannel(samples, 0);
    const start = ctx.currentTime + delay;
    const source = new AudioBufferSourceNode(ctx, { buffer, playbackRate: rate * bendRatio(string) });
    const gain = new GainNode(ctx, { gain: 0.12 + 0.88 * force });
    const pan = new StereoPannerNode(ctx, { pan: (pointAt(string, along).x / width - 0.5) * 1.2 });
    source.connect(gain).connect(pan).connect(input);
    source.start(start);
    hush(string, start);
    const voice = { source, gain, rate, freq: string.note.freq, pitch: bendRatio(string) };
    voices.set(string, voice);
    source.onended = () => { if (voices.get(string) === voice) voices.delete(string); };
  }

  function hush(string, at = audio?.ctx.currentTime) {
    const voice = voices.get(string);
    if (!voice) return;
    voice.gain.gain.setTargetAtTime(0, at, 0.008);
    voice.source.stop(at + 0.06);
    voices.delete(string);
  }

  // A string that is retuned or bent while it rings slides to its new pitch.
  function slide() {
    for (const [string, v] of voices) {
      const pitch = string.note.freq / v.freq * bendRatio(string);
      if (pitch === v.pitch) continue;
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
    switch (e.type) {
      case 'play':
        sound(e.string, e.speed, e.along, e.delay);
        spark(e.string, e.speed, e.along);
        say(`flick ${Math.round(e.speed)} px/s`, `play ${pretty(e.string.note.name)}`, colourOf(e.string));
        break;
      case 'pull':
        say('both hands pinch', 'pull a string', '#ff8a73');
        break;
      case 'let-go':
        say(`let go, ${Math.round(e.length)} px`, `string ${e.string.id} is ${pretty(e.string.note.name)}`, colourOf(e.string));
        if (mode !== 'start') tell('');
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
  let landmarker = null;
  let stream = null;
  let cameraWanted = false;
  let lastFrame = -1;
  let lastTip = 0;
  const speed = { fps: 0, ms: 0, at: 0 };

  function tell(text) { $('status').textContent = text; }

  function setMode(next) {
    mode = next;
    document.body.dataset.mode = next;
    $('camera').textContent = next === 'camera' ? 'Turn camera off' : 'Turn camera on';
  }

  async function loadTracker() {
    const { FilesetResolver, HandLandmarker } = await import(`${TASKS}/vision_bundle.mjs`);
    const files = await FilesetResolver.forVisionTasks(`${TASKS}/wasm`);
    const options = (delegate) => ({ baseOptions: { modelAssetPath: MODEL, delegate }, runningMode: 'VIDEO', numHands: 2 });
    try {
      return await HandLandmarker.createFromOptions(files, options('GPU'));
    } catch {
      return HandLandmarker.createFromOptions(files, options('CPU'));
    }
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
        landmarker ??= await loadTracker();
      } catch (error) {
        console.error(error);
        stopCamera();
        tell('Hand tracking did not load. Check your connection and try again.');
        return;
      }
      if (!cameraWanted) return;
      air.clear();
      setMode('camera');
      tell('Pinch thumb and index finger on both hands, then pull them apart.');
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
    air.forgetHands(performance.now());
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

  function followHands(now) {
    if (mode !== 'camera' || !stream || video.readyState < 2 || video.currentTime === lastFrame) return;
    lastFrame = video.currentTime;
    const began = performance.now();
    const { landmarks } = landmarker.detectForVideo(video, began);
    speed.ms += (performance.now() - began - speed.ms) * 0.1;
    if (speed.at) speed.fps += (1000 / (now - speed.at || 1) - speed.fps) * 0.1;
    speed.at = now;

    const box = cover();
    air.track(landmarks.map((hand) => hand.map((p) => ({ x: box.x + (1 - p.x) * box.w, y: box.y + p.y * box.h }))), now);
    const pointing = air.hands.find((h) => !h.pinched);
    if (pointing && now - lastTip > 700) {
      lastTip = now;
      const tip = pointing.points[8];
      say(`index tip ${(tip.x / width).toFixed(3)}, ${(tip.y / height).toFixed(3)}`, `gap ${pointing.gap.toFixed(2)}`, '#8f9aa5');
    }
  }

  // --- Mouse, touch and keys -------------------------------------------------

  const pointers = new Map();
  const spot = (e) => ({ x: e.clientX / ratio, y: e.clientY / ratio });

  stage.addEventListener('pointerdown', (e) => {
    wakeAudio();
    const p = spot(e);
    const pointer = { p, t: e.timeStamp, grip: air.grab(p), down: p };
    // A second finger pulls a string from the first, as two pinching hands do.
    const other = [...pointers.values()].find((o) => o.down && !o.grip);
    if (!pointer.grip && other) {
      const string = air.add(other.p, p);
      other.grip = { string, part: 'a' };
      pointer.grip = { string, part: 'b' };
    }
    pointers.set(e.pointerId, pointer);
    stage.setPointerCapture(e.pointerId);
  });

  stage.addEventListener('pointermove', (e) => {
    const p = spot(e);
    const pointer = pointers.get(e.pointerId);
    if (!pointer) {
      pointers.set(e.pointerId, { p, t: e.timeStamp, grip: null, down: null });
      return;
    }
    if (pointer.grip) {
      air.drag(pointer.grip, p);
    } else if (pointer.down && e.pointerType === 'mouse') {
      if (Math.hypot(p.x - pointer.down.x, p.y - pointer.down.y) > 12) {
        pointer.grip = { string: air.add(pointer.down, p), part: 'b' };
      }
    } else {
      air.path(pointer.p, p, e.timeStamp - pointer.t, performance.now());
    }
    pointer.p = p;
    pointer.t = e.timeStamp;
  });

  function pointerUp(e) {
    const pointer = pointers.get(e.pointerId);
    if (pointer?.grip) air.drop(pointer.grip, performance.now());
    pointers.delete(e.pointerId);
  }
  stage.addEventListener('pointerup', pointerUp);
  stage.addEventListener('pointercancel', pointerUp);
  stage.addEventListener('pointerleave', pointerUp);

  addEventListener('keydown', (e) => {
    if (e.repeat || e.metaKey || e.ctrlKey || e.altKey || !/^\d$/.test(e.key) || e.target.tagName === 'SELECT') return;
    const string = [...air.strings].sort((a, b) => a.a.x + a.b.x - b.a.x - b.b.x)[(Number(e.key) + 9) % 10];
    if (!string) return;
    wakeAudio();
    air.play(string, 2200, 0.3, performance.now());
  });

  // --- Drawing ----------------------------------------------------------------

  function resize() {
    ratio = Math.max(innerWidth, innerHeight) / LONG_EDGE;
    width = innerWidth / ratio;
    height = innerHeight / ratio;
    const density = Math.min(devicePixelRatio, 2);
    stage.width = innerWidth * density;
    stage.height = innerHeight * density;
    if (mode === 'start') air.harp(width, height);
  }

  function drawBackground() {
    if (mode === 'camera' && video.videoWidth) {
      const { x, y, w, h } = cover();
      g.save();
      g.translate(width, 0);
      g.scale(-1, 1);
      g.drawImage(video, x, y, w, h);
      g.restore();
      return;
    }
    const sky = g.createLinearGradient(0, 0, 0, height);
    sky.addColorStop(0, '#10244a');
    sky.addColorStop(1, '#40689a');
    g.fillStyle = sky;
    g.fillRect(0, 0, width, height);
  }

  // A plucked string is a sum of standing waves, each fading faster than the one below it.
  function trace(string, age, steps) {
    const { hit, a, b, bend } = string;
    g.beginPath();
    if (age > RING_MS || bend) {
      g.moveTo(a.x, a.y);
      if (bend) g.lineTo(bend.x, bend.y);
      g.lineTo(b.x, b.y);
      return;
    }
    const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    const nx = -(b.y - a.y) / long;
    const ny = (b.x - a.x) / long;
    const size = calm.matches ? 0 : Math.min(34, long * 0.1) * Math.min(1, 0.25 + hit.speed / 3500);
    for (let i = 0; i <= steps; i++) {
      const u = i / steps;
      let y = 0;
      for (let n = 1; n <= 6; n++) {
        y += Math.sin(n * Math.PI * u) * Math.sin(n * Math.PI * hit.along) / (n * n)
          * Math.cos(age * 0.06 * n) * Math.exp(-age * n / 1100);
      }
      const p = pointAt(string, u);
      g.lineTo(p.x + nx * y * size, p.y + ny * y * size);
    }
  }

  function drawString(string, now) {
    const { a, b, hit } = string;
    const age = hit ? now - hit.t : Infinity;
    const colour = colourOf(string);
    const loud = Math.exp(-age / 700);

    g.lineJoin = g.lineCap = 'round';
    // A dark bed keeps the string readable in front of a bright window.
    trace(string, age, 40);
    g.strokeStyle = 'rgba(0, 0, 0, 0.28)';
    g.lineWidth = 16;
    g.stroke();
    g.strokeStyle = colour;
    g.globalCompositeOperation = 'lighter';
    for (const [w, alpha] of [[46, 0.025], [38, 0.03], [31, 0.04], [24, 0.05], [18, 0.07]]) {
      g.globalAlpha = alpha * (1 + 2 * loud);
      g.lineWidth = w * (1 + 0.5 * loud);
      g.stroke();
    }
    g.globalCompositeOperation = 'source-over';
    // Earlier and later moments of the same swing read as motion blur.
    if (age < RING_MS && !string.bend) {
      g.lineWidth = 1.4;
      for (const shift of [-52, -34, -17, 17, 34, 52]) {
        g.globalAlpha = 0.7 * Math.exp(-age / 1000);
        trace(string, Math.max(0, age + shift), 32);
        g.stroke();
      }
      trace(string, age, 40);
    }
    g.globalAlpha = 0.85;
    g.lineWidth = 9 + 4 * loud;
    g.stroke();
    g.globalAlpha = 1;
    g.strokeStyle = '#fff';
    g.lineWidth = 2.5 + 2 * loud;
    g.stroke();

    g.lineWidth = 2;
    for (const end of [a, b]) {
      g.beginPath();
      g.arc(end.x, end.y, 6, 0, 7);
      g.stroke();
    }

    const long = Math.hypot(b.x - a.x, b.y - a.y);
    const label = long < REMOVE_BELOW ? 'remove' : pretty(string.note.name);
    const top = a.y < b.y ? a : b;
    g.font = `700 ${16 + 5 * loud}px system-ui, sans-serif`;
    g.textAlign = 'center';
    g.lineWidth = 4;
    g.strokeStyle = 'rgba(0, 0, 0, 0.55)';
    g.strokeText(label, top.x, top.y - 13);
    g.fillStyle = '#fff';
    g.fillText(label, top.x, top.y - 13);
  }

  // Sparks fly off where the string was hit, along the way the string swings.
  let sparks = [];
  function spark(string, speed, along) {
    if (calm.matches) return;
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

  function drawHand(hand) {
    g.strokeStyle = '#ff3b1f';
    g.lineWidth = 3;
    g.lineJoin = 'round';
    for (const chain of BONES) {
      g.beginPath();
      for (const i of chain) g.lineTo(hand.points[i].x, hand.points[i].y);
      g.stroke();
    }
    g.fillStyle = '#8df23c';
    for (const p of hand.points) {
      g.beginPath();
      g.arc(p.x, p.y, 5, 0, 7);
      g.fill();
    }
    if (hand.pinched) {
      g.strokeStyle = '#fff';
      g.beginPath();
      g.arc(hand.point.x, hand.point.y, 17, 0, 7);
      g.stroke();
    }
  }

  function drawPanel() {
    const narrow = width < 800;
    const w = Math.min(420, width - 24);
    const rows = narrow ? log.slice(-4) : log;
    const h = 62 + (narrow ? 4 : 9) * 18;
    const x = width - w - (narrow ? 12 : 0);
    const y = narrow ? 12 : height - h;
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

  let drawnAt = performance.now();
  function draw(now) {
    const density = stage.width / width;
    g.setTransform(density, 0, 0, density, 0, 0);
    drawBackground();
    for (const string of air.strings) drawString(string, now);
    for (const hand of air.hands) drawHand(hand);
    drawSparks(Math.min(50, now - drawnAt));
    drawnAt = now;
    if (mode === 'camera') drawPanel();
  }

  function frame() {
    const now = performance.now();
    followHands(now);
    if (audio) slide();
    draw(now);
    requestAnimationFrame(frame);
  }

  // --- Recording ---------------------------------------------------------------

  let recorder = null;

  function record() {
    if (recorder) return recorder.stop();
    wakeAudio();
    const picture = stage.captureStream(30);
    const ears = audio.ctx.createMediaStreamDestination();
    audio.limiter.connect(ears);
    const type = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t));
    const parts = [];
    recorder = new MediaRecorder(new MediaStream([...picture.getTracks(), ...ears.stream.getTracks()]), { mimeType: type, videoBitsPerSecond: 8e6 });
    recorder.ondataavailable = (e) => parts.push(e.data);
    recorder.onstop = () => {
      picture.getTracks().forEach((t) => t.stop());
      audio.limiter.disconnect(ears);
      recorder = null;
      $('record').textContent = 'Record';
      $('record').ariaPressed = 'false';
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob(parts, { type }));
      link.download = `air-strings.${type.includes('mp4') ? 'mp4' : 'webm'}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      tell('Saved to your downloads.');
      setTimeout(() => { if ($('status').textContent.startsWith('Saved')) tell(''); }, 4000);
    };
    recorder.start();
    $('record').textContent = 'Stop and save';
    $('record').ariaPressed = 'true';
  }
  if (!('MediaRecorder' in window) || !stage.captureStream) $('record').hidden = true;

  // --- Buttons -------------------------------------------------------------------

  function silence() { [...voices.keys()].forEach((s) => hush(s)); }

  $('with-camera').onclick = () => { wakeAudio(); startCamera(); };
  $('without-camera').onclick = () => {
    wakeAudio();
    setMode('touch');
    tell(matchMedia('(pointer: coarse)').matches
      ? 'Swipe across the strings. Put down two fingers to pull a new one.'
      : 'Move across the strings to play. Drag to pull a new one.');
  };
  $('camera').onclick = () => {
    wakeAudio();
    if (mode === 'camera') { stopCamera(); tell(''); } else startCamera();
  };
  $('harp').onclick = () => { silence(); air.harp(width, height); };
  $('clear').onclick = () => { silence(); air.clear(); };
  $('record').onclick = record;
  $('scale').onchange = (e) => air.setScale(e.target.value);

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
