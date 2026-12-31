// Records the points of your hands while you follow prompts, so the hand logic can be tested on real movements.
// Only points, sides, times and prompts are kept: no pictures, names, dates or device details. The video is kept only if you
// tick the box, in a file of its own that stays on your device.
(function (root) {
  'use strict';

  // One part of the recording: what to do and the cues in it, in ms from its start.
  // want: 'pinch' and 'open' are right answers at that moment. x and y are shares of the picture you see.
  const beat = (count, closed, open, more = {}) => ({
    ms: 600 + count * (closed + open),
    cues: Array.from({ length: count }, (_, i) => [
      { t: 600 + i * (closed + open), want: 'pinch', ...more.at?.(i) }, { t: 600 + i * (closed + open) + closed, want: 'open', ...more.to?.(i) },
    ]).flat(),
  });
  const SPOTS = [[0.3, 0.45], [0.7, 0.6], [0.5, 0.35], [0.25, 0.65], [0.75, 0.4], [0.5, 0.65], [0.35, 0.55], [0.65, 0.5]];
  const spot = (i) => ({ x: SPOTS[i % 8][0], y: SPOTS[i % 8][1] });
  const PARTS = [
    { id: 'right', say: 'Right hand: pinch thumb and index finger on the high tone', more: 'Open again on the low tone', ...beat(10, 900, 900) },
    { id: 'left', say: 'The same with your left hand', ...beat(6, 900, 900) },
    { id: 'both', say: 'Now both hands at the same time', ...beat(6, 900, 900) },
    { id: 'quick', say: 'One hand: quick, short pinches', ...beat(8, 300, 700) },
    { id: 'near', say: 'Hold your hand close to the camera and pinch', more: 'Keep the whole hand in the picture', ...beat(6, 800, 800) },
    { id: 'far', say: 'Lean back, hand far from the camera, and pinch', ...beat(6, 800, 800) },
    { id: 'aim', say: 'Pinch each dot', more: 'Go to the dot first, then pinch on the high tone', ...beat(8, 700, 1500, { at: spot, to: spot }) },
    { id: 'drag', say: 'Pinch the dot, move it to the ring, open', more: 'High tone: pinch. Low tone: open', ...beat(6, 1900, 1500, { at: spot, to: (i) => spot(i + 1) }) },
    { id: 'rest', say: 'Hold both hands up, relaxed. Do not pinch', ms: 15000 },
    { id: 'talk', say: 'Tell the camera about your day, using your hands', more: 'No pinching. Keep your hands in the picture', ms: 40000 },
    { id: 'wave', say: 'Wave, scratch your head, pick something up, move your hands in and out of the picture', more: 'No pinching', ms: 30000 },
    { id: 'flat', say: 'Hold one hand flat, like a knife. Tilt it and move it slowly', more: 'No pinching. Turn the palm to the camera, to the side and down', ms: 14000 },
    { id: 'reach', say: 'Move an open hand to each dot. Do not pinch', ms: 12000, cues: Array.from({ length: 8 }, (_, i) => ({ t: i * 1500, want: 'none', ...spot(i) })) },
    { id: 'flick', say: 'Flick a finger through the line on each tone', ms: 16600, line: [[0.5, 0.2], [0.5, 0.8]], cues: Array.from({ length: 16 }, (_, i) => ({ t: 600 + i * 1000, want: 'flick' })) },
    { id: 'drum', say: 'Hit the line from above on each tone, as if it is a drum', more: 'Left and right hand in turn', ms: 12600, line: [[0.25, 0.62], [0.75, 0.62]], cues: Array.from({ length: 16 }, (_, i) => ({ t: 600 + i * 750, want: 'hit' })) },
    { id: 'swing', say: 'Swing your open hand like a table tennis racket on each tone', ms: 12600, cues: Array.from({ length: 8 }, (_, i) => ({ t: 600 + i * 1500, want: 'swing' })) },
  ];
  const READ_MS = 4500; // to read what comes next

  if (typeof module !== 'undefined') { module.exports = { PARTS, READ_MS }; return; }

  const $ = (id) => document.getElementById(id);
  const [video, stage] = [$('video'), $('stage')];
  const onPhone = () => matchMedia('(pointer: coarse)').matches;
  const g = stage.getContext('2d');
  const TAU = Math.PI * 2;
  let [width, height, ratio] = [1280, 720, 1];
  let parts = []; // finished parts: { id, view, box, cues, frames }
  let part = null; // the running one, also { index, from, heard }
  let hands = [];
  let audio = null;
  let stream = null;
  let camera = null; // the size of its picture
  let film = null; // the video, if you asked for it: { recorder, from, chunks, done }

  function resize() {
    ratio = Math.max(innerWidth, innerHeight) / 1280;
    [width, height] = [innerWidth / ratio, innerHeight / ratio];
    [stage.width, stage.height] = [innerWidth * devicePixelRatio, innerHeight * devicePixelRatio];
    if (part) begin(part.index); // the dots moved, so this part starts again
  }

  // Where the mirrored camera picture sits, as in app.js.
  function cover() {
    const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
    const [w, h] = [video.videoWidth * scale, video.videoHeight * scale];
    return { x: (width - w) / 2, y: (height - h) / 2, w, h };
  }

  function say(text, more = '') {
    $('say').replaceChildren(text);
    if (more) $('say').append(Object.assign(document.createElement('small'), { textContent: more }));
  }

  function tone(freq) {
    const o = new OscillatorNode(audio, { frequency: freq });
    const v = new GainNode(audio, { gain: 0.25 });
    o.connect(v).connect(audio.destination);
    v.gain.setTargetAtTime(0, audio.currentTime + 0.08, 0.03);
    o.start();
    o.stop(audio.currentTime + 0.3);
  }

  function begin(index) {
    const { id, cues = [] } = PARTS[index];
    const box = cover();
    const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, Math.round(v)]));
    part = {
      index, from: performance.now() + READ_MS, heard: 0,
      out: { id, began: Math.round(performance.now() + READ_MS), ms: PARTS[index].ms, view: round({ width, height }), box: round(box), cues: cues.map((c) => (c.x === undefined ? c : { ...c, x: Math.round(c.x * width), y: Math.round(c.y * height) })), frames: [] },
    };
    say(PARTS[index].say, PARTS[index].more);
    $('again').hidden = false;
  }

  // Whole numbers keep the file small: points in 1/10000 of the picture, 3D points in 1/10 mm.
  function keep(found, seen, late) {
    if (!part) return;
    const t = Math.round(seen - part.from);
    if (t < 0) return;
    part.out.frames.push({
      t, late: Math.round(late),
      hands: found.map(({ side, points, world }) => ({
        side, points: points.flatMap((p) => [Math.round(p.x * 1e4), Math.round(p.y * 1e4)]), world: world.flatMap((p) => [p.x, p.y, p.z].map((v) => Math.round(v * 1e4))),
      })),
    });
  }

  async function watch(tracker) {
    let taken = null;
    // currentTime runs on between two camera pictures, so counting pictures is the only way to see each one once.
    let pictures = 0;
    video.requestVideoFrameCallback?.(function next(now, info) { taken = info.captureTime ?? null; pictures++; video.requestVideoFrameCallback(next); });
    const newest = () => (video.requestVideoFrameCallback ? pictures : video.currentTime);
    let last = 0;
    while (stream) {
      if (newest() === last) { await new Promise((r) => setTimeout(r, 2)); continue; }
      last = newest();
      const seen = performance.now();
      const at = taken > seen - 200 && taken < seen ? taken : seen;
      // The size the game gives the tracker, so that the points tremble the same.
      const scale = Math.min(1, 640 / Math.max(video.videoWidth, video.videoHeight));
      const picture = await createImageBitmap(video, { resizeWidth: Math.round(video.videoWidth * scale), resizeHeight: Math.round(video.videoHeight * scale) });
      const { hands: found } = await tracker.detect(picture, false);
      hands = found;
      keep(found, seen, performance.now() - at);
    }
  }

  // The video goes in a file of its own. `from` is when it began, on the clock of the parts, so that both can be laid side by side.
  function startFilm() {
    const type = ['video/mp4;codecs=avc1.640028', 'video/mp4', 'video/webm'].find((t) => MediaRecorder.isTypeSupported(t)) ?? ''; // or what the browser picks itself
    // On a phone about 60 MB: to save a file, the browser there first puts all of it in memory.
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: onPhone() ? 2e6 : 5e6 });
    film = { recorder, from: 0, chunks: [], type };
    recorder.ondataavailable = (e) => film.chunks.push(e.data);
    recorder.onstart = () => { film.from = performance.now(); };
    film.done = new Promise((resolve) => { recorder.onstop = resolve; });
    recorder.start(1000);
  }

  function dot(p, r, colour, share = 1, filled = true) {
    g.beginPath();
    g.arc(p.x, p.y, r, -TAU / 4, -TAU / 4 + TAU * share);
    if (filled) { g.fillStyle = colour; g.fill(); return; }
    g.lineWidth = 7;
    g.strokeStyle = colour;
    g.stroke();
  }

  function draw() {
    requestAnimationFrame(draw);
    g.setTransform(devicePixelRatio * ratio, 0, 0, devicePixelRatio * ratio, 0, 0);
    g.clearRect(0, 0, width, height);
    if (!video.videoWidth || !stream) return;
    const box = cover();
    for (const { points } of hands) for (const p of points) dot({ x: box.x + (1 - p.x) * box.w, y: box.y + p.y * box.h }, 4, '#fff');
    if (!part) return;
    const { index, out } = part;
    const t = performance.now() - part.from;
    const middle = { x: width / 2, y: height - 90 };
    if (t < 0) return dot(middle, 34, '#f2c94c', -t / READ_MS, false);
    if (PARTS[index].line) { g.lineWidth = 5; g.strokeStyle = '#f2c94c'; g.beginPath(); for (const [x, y] of PARTS[index].line) g.lineTo(x * width, y * height); g.stroke(); }
    const { cues } = out;
    while (part.heard < cues.length && cues[part.heard].t <= t) tone({ open: 330, none: 440 }[cues[part.heard++].want] ?? 880);
    const now = cues[part.heard - 1];
    const next = cues[part.heard];
    // A ring that fills up to the next tone, so you can be on time.
    if (next) dot(middle, 34, next.want === 'open' ? '#d9dfdd' : '#f2c94c', Math.min(1, 1 - (next.t - t) / (next.t - (now?.t ?? 0))), false);
    if (now?.want === 'pinch') dot(middle, 20, '#f2c94c');
    if (next?.x !== undefined && next.want === 'pinch') dot(next, 24, '#f2c94c');
    if (now?.x !== undefined && now.want === 'none') dot(now, 24, '#d9dfdd');
    if (now?.want === 'pinch' && now.x !== undefined) {
      const k = Math.min(1, Math.max(0, (t - now.t - 250) / (next.t - now.t - 600)));
      dot(next, 34, '#d9dfdd', 1, false);
      dot({ x: now.x + (next.x - now.x) * k, y: now.y + (next.y - now.y) * k }, 24, '#f2c94c');
    }
    if (t < out.ms) return;
    parts[index] = out;
    if (index + 1 < PARTS.length) return begin(index + 1);
    done();
  }

  // One file per tap, because a phone can run out of memory with both at once.
  function saveButton(made) {
    const button = Object.assign(document.createElement('button'), { className: 'primary', textContent: made.name.endsWith('.json') ? 'Save the hand points' : 'Save the video' });
    let share = onPhone() && navigator.canShare?.({ files: [made] });
    button.onclick = async () => {
      if (share) {
        say('One moment…');
        try {
          await navigator.share({ files: [made] });
          return say('Done');
        } catch (e) {
          console.error(e);
          share = false; // Cancel and a file it could not read give the same error, so the next tap takes the other way
          return say('Not saved yet', 'Tap the button again to put the file in the downloads of your browser');
        }
      }
      const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(made), download: made.name, hidden: true });
      document.body.append(link); // Firefox on iOS only sees a click on a link that is in the page
      link.click();
      link.remove();
      return say('Look in the downloads of your browser', 'Keep this page open until the file is there');
    };
    return button;
  }

  const file = () => new File(
    [JSON.stringify({ version: 1, kind: onPhone() ? 'phone' : 'computer', camera, film: film ? Math.round(film.from) : undefined, parts })],
    'midair-hands.json', { type: 'application/json' });

  async function done() {
    part = null;
    if (film) { film.recorder.stop(); await film.done; }
    stream.getTracks().forEach((t) => t.stop());
    stream = null;
    document.body.dataset.mode = 'start';
    $('again').hidden = true;
    say('');
    document.querySelector('main').hidden = false;
    $('about').textContent = `Done, thank you. Save the ${film ? 'two files, one by one' : 'file'}. On a phone you can send ${film ? 'them' : 'it'} to your computer from the share menu.`;
    $('how').hidden = true;
    $('film').hidden = true;
    const files = [file()];
    if (film) files.push(new File(film.chunks, `midair-video.${film.type.includes('mp4') ? 'mp4' : 'webm'}`, { type: film.type.split(';')[0] }));
    $('go').replaceWith(...files.map(saveButton));
  }

  $('again').onclick = () => part && begin(part.index);
  $('go').onclick = async () => {
    $('go').disabled = true;
    try {
      audio = new AudioContext();
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
      video.srcObject = stream;
      await video.play();
      document.body.dataset.mode = 'camera';
      document.querySelector('main').hidden = true;
      say('Loading hand tracking…');
      const tracker = await root.AirTracker.createTracker();
      navigator.wakeLock?.request('screen').catch(() => {});
      camera = { width: video.videoWidth, height: video.videoHeight };
      if ($('video-too').checked) startFilm();
      watch(tracker).catch((e) => { console.error(e); part = null; say('Hand tracking stopped. Reload the page to try again.'); });
      begin(0);
    } catch (error) {
      console.error(error);
      stream?.getTracks().forEach((t) => t.stop());
      stream = null;
      document.body.dataset.mode = 'start';
      document.querySelector('main').hidden = false;
      say(error.name === 'NotAllowedError' ? 'The camera is blocked. Allow it for this page and try again.' : 'That did not start. Check your camera and connection, then try again.');
      $('go').disabled = false;
    }
  };
  addEventListener('resize', resize);
  resize();
  requestAnimationFrame(draw);
})(globalThis);
