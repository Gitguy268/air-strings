// Time: the gap between thumb and index is the moment you see. Close them and the video runs back, open them and it goes on.
AirModes.time = async (kit) => {
  'use strict';
  const { momentOf, unpack } = AirClips;
  const MOST = matchMedia('(pointer: coarse)').matches ? 24 : 64; // unpacked pictures of 3.5 MB each
  const FEW = 8; // one in so many always stays unpacked, so that a sudden jump has something to show
  const STEPS = 16; // notes from the beginning to the end
  const answer = await fetch(`${kit.FILES}clips/list.json`);
  if (!answer.ok) throw new Error(`clips/list.json: ${answer.status}`);
  const clips = await answer.json();

  let clip = null; // { name, by, licence, pictures: packed, open: Map of number → ImageBitmap, busy }
  let wanted = null;
  let at = 0; // the moment on the screen, 0 to 1
  let want = 0; // the moment you ask for
  let speed = 0;
  let touched = false; // until then it plays once by itself
  let who = null; // the hand that turns the time
  let held = null; // { id, x }: the mouse or finger that drags
  let noted = 0;
  let quiet = 0;
  const seen = { low: 1, high: 0 }; // how much of the time you have turned: most of it, and the hint can go
  const knows = () => seen.high - seen.low > 0.7;

  function close(old) {
    if (!old) return;
    old.closed = true;
    old.open.forEach((picture) => picture.close());
  }

  async function show(id) {
    wanted = id;
    const about = clips.find((c) => c.id === id);
    kit.tell(`Loading ${about.name}…`);
    try {
      const file = await fetch(`${kit.FILES}clips/${id}.bin`);
      if (!file.ok) throw new Error(`${file.status}`);
      const pictures = unpack(await file.arrayBuffer());
      if (wanted !== id) return;
      close(clip);
      clip = { ...about, pictures, open: new Map(), busy: new Set(), closed: false };
      at = want = speed = noted = 0;
      touched = false;
      kit.tell(knows() ? '' : hint(), true);
    } catch (error) {
      console.error(error);
      if (wanted === id) kit.tell('This video did not load. Check your connection and pick it again.', true);
    }
  }

  // --- Pictures -------------------------------------------------------------------------

  async function open(i) {
    const mine = clip;
    if (i < 0 || i >= mine.pictures.length || mine.open.has(i) || mine.busy.has(i) || mine.busy.size >= 6) return;
    mine.busy.add(i);
    try {
      const picture = await createImageBitmap(new Blob([mine.pictures[i]], { type: 'image/webp' }));
      if (mine.closed) picture.close(); else mine.open.set(i, picture);
    } catch (error) { console.error(error); } finally { mine.busy.delete(i); }
  }

  function prepare(now) {
    const way = want < at ? -1 : 1;
    const middle = Math.floor(now);
    open(middle);
    open(middle + 1);
    for (let i = 0; i < clip.pictures.length; i += FEW) open(i);
    for (let i = 1; i <= 12; i++) open(middle + i * way);
    for (let i = 1; i <= 6; i++) open(middle - i * way);
    const extra = [...clip.open.keys()].filter((i) => i % FEW).sort((a, b) => Math.abs(b - now) - Math.abs(a - now));
    for (const i of extra.slice(0, Math.max(0, clip.open.size - MOST))) { clip.open.get(i).close(); clip.open.delete(i); }
  }

  function paint(g, now) {
    const { open: ready } = clip;
    const low = Math.floor(now);
    const nearest = ready.has(low) ? low : [...ready.keys()].reduce((a, b) => (a === null || Math.abs(b - now) < Math.abs(a - now) ? b : a), null);
    if (nearest === null) return;
    const first = ready.get(nearest);
    // Fills the screen, but on a tall phone it never cuts off more than about a third.
    const [across, down] = [kit.width / first.width, kit.floor / first.height];
    const scale = Math.min(Math.max(across, down), Math.min(across, down) * 1.5);
    const [w, h] = [first.width * scale, first.height * scale];
    const place = [(kit.width - w) / 2, (kit.floor - h) / 2, w, h];
    g.drawImage(first, ...place);
    // Between two pictures one fades into the other, so slow fingers do not make it stutter.
    if (nearest !== low || !ready.has(low + 1) || now === low) return;
    g.globalAlpha = now - low;
    g.drawImage(ready.get(low + 1), ...place);
    g.globalAlpha = 1;
  }

  // --- Your fingers ------------------------------------------------------------------------

  function turn(dt) {
    const hands = kit.air.hands.filter((h) => !h.lost);
    const hand = hands.find((h) => h.id === who) ?? hands[0];
    who = hand?.id ?? null;
    // The newest of `past` is the tracker's own answer: the points of Fast are worse at how far the fingers are apart.
    if (hand) { want = momentOf(hand.past.at(-1).points); touched = true; }
    if (touched) { seen.low = Math.min(seen.low, at); seen.high = Math.max(seen.high, at); if (knows()) kit.understood(); }
    else if (!touched && !kit.calm.matches) want = Math.min(1, want + dt / 7000);
    const before = at;
    at += (want - at) * (1 - Math.exp(-dt / 90));
    if (Math.abs(want - at) < 1e-4) at = want;
    speed += ((at - before) / Math.max(1, dt) * 1000 - speed) * Math.min(1, dt / 120);
    return hand;
  }

  function sing(now, hand) {
    const step = Math.round(at * STEPS);
    if (step === noted || now < quiet) return;
    noted = step;
    quiet = now + 70;
    if (touched) kit.play(kit.step(4 + step), hand?.point ?? { x: kit.width * at, y: kit.floor }, 0.08 + Math.min(0.3, Math.abs(speed) * 0.12));
  }

  function bar(g) {
    const [left, right, y] = [24, kit.width - 24, kit.floor - 22];
    const x = left + (right - left) * at;
    const shade = g.createLinearGradient(0, y - 60, 0, kit.floor);
    shade.addColorStop(0, 'rgba(0, 0, 0, 0)');
    shade.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
    g.fillStyle = shade;
    g.fillRect(0, y - 60, kit.width, kit.floor - y + 60);
    g.lineCap = 'round';
    g.lineWidth = 3;
    for (const [colour, to] of [['rgba(255, 255, 255, 0.45)', right], ['#fff', x]]) {
      g.strokeStyle = colour;
      g.beginPath();
      g.moveTo(left, y);
      g.lineTo(to, y);
      g.stroke();
    }
    g.fillStyle = '#fff';
    g.beginPath();
    g.arc(x, y, 7, 0, 7);
    g.fill();
    // Two arrows say which way time goes.
    const way = Math.sign(speed);
    g.globalAlpha = Math.min(1, Math.max(0, Math.abs(speed) * 6 - 0.2));
    g.lineWidth = 3;
    for (const far of [16, 25]) {
      g.beginPath();
      g.moveTo(x + way * far, y - 6);
      g.lineTo(x + way * (far + 6), y);
      g.lineTo(x + way * far, y + 6);
      g.stroke();
    }
    g.globalAlpha = 1;
    g.font = '14px Anybody, system-ui, sans-serif';
    g.textAlign = 'left';
    g.fillText(`${clip.name}. ${clip.by}, ${clip.licence}`, left, y - 16, right - left);
  }

  function draw(g, now, dt) {
    g.fillStyle = '#000';
    g.fillRect(0, 0, kit.width, kit.height);
    if (!clip) return;
    const hand = turn(dt);
    const place = at * (clip.pictures.length - 1);
    prepare(place);
    paint(g, place);
    sing(now, hand);
    kit.inset(g);
    bar(g);
    if (!hand) return;
    const [thumb, index] = [hand.points[4], hand.points[8]];
    g.lineWidth = 2;
    g.strokeStyle = '#fff';
    g.setLineDash([2, 7]);
    g.beginPath();
    g.moveTo(thumb.x, thumb.y);
    g.lineTo(index.x, index.y);
    g.stroke();
    g.setLineDash([]);
  }

  // --- Mouse, touch and keys --------------------------------------------------------------------

  const move = (by) => { want = Math.min(1, Math.max(0, want + by)); touched = true; };
  function pointer(type, p, e) {
    if (e.hand) return false; // a hand turns the time by itself
    if (type === 'down') { held = { id: e.pointerId, x: p.x }; touched = true; return; }
    if (held?.id !== e.pointerId) return;
    move((p.x - held.x) / (kit.width * 0.6));
    held = type === 'up' ? null : { ...held, x: p.x };
  }
  function key(name) {
    const way = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[name];
    if (way) move(way * 0.02);
    return Boolean(way);
  }

  const hint = () => (kit.camera ? 'Close thumb and index finger and time runs back. Open them and it goes on.' : 'Drag to the left and time runs back. Drag to the right and it goes on.');

  return {
    opaque: true,
    keepsGoing: true,
    start() {
      const list = kit.choice('Video', 'clip', Object.fromEntries(clips.map(({ id, name }) => [id, name])), show);
      kit.button('Next video', () => { list.selectedIndex = (list.selectedIndex + 1) % list.length; list.onchange(); });
    },
    stop() { wanted = null; close(clip); clip = null; who = held = null; },
    hint, draw, pointer, key,
    get state() { return { clip, at, want, speed }; },
  };
};
