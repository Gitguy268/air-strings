// Drums: six of them in the air, and a stick in each hand. sticks.js knows when you hit one; this file places and draws them.
AirModes.drums = (kit) => {
  'use strict';
  const { createSticks, tipOf } = AirSticks;
  const TAU = Math.PI * 2;
  // Places as shares of the picture, for a wide and a tall one. The two rows are next to each other and not above each
  // other, so a stick on its way down meets one drum.
  const PADS = [
    { name: 'hat', plate: true, wide: [0.12, 0.6, 0.1], tall: [0.17, 0.72, 0.16], tone: 0 },
    { name: 'high', wide: [0.33, 0.44, 0.1], tall: [0.3, 0.42, 0.2], tone: 1, deep: 0.75 },
    { name: 'snare', wide: [0.35, 0.78, 0.12], tall: [0.5, 0.86, 0.2], tone: 4, deep: 0.45 },
    { name: 'kick', wide: [0.61, 0.74, 0.13], tall: [0.5, 0.62, 0.2], tone: 3, deep: 0.8 },
    { name: 'crash', plate: true, wide: [0.64, 0.36, 0.13], tall: [0.76, 0.42, 0.22], tone: 0 },
    { name: 'low', wide: [0.87, 0.66, 0.11], tall: [0.83, 0.74, 0.16], tone: 2, deep: 0.9 },
  ].map((pad) => ({ ...pad, x: 0, y: 0, rx: 1, hit: null }));

  const sticks = createSticks();
  const tips = new Map(); // hand → the end of its stick, a little steadied, for the picture
  let taught = 0;

  function place() {
    const tall = kit.width < kit.floor;
    const room = kit.floor - kit.top;
    for (const pad of PADS) {
      const [x, y, r] = tall ? pad.tall : pad.wide;
      Object.assign(pad, { x: x * kit.width, y: kit.top + y * room, rx: r * kit.width });
    }
  }

  function strike(pad, force, delay = 0) {
    kit.drum(pad.name, force, delay / 1000);
    struck(pad.name, force, delay / 1000);
    if (++taught === 4) kit.understood();
  }
  function struck(name, force, delay = 0) {
    const pad = PADS.find((p) => p.name === (name === 'open' ? 'hat' : name === 'rim' ? 'snare' : name));
    if (pad) pad.hit = { t: performance.now() + delay * 1000, force };
  }

  function track(hands, seen, when) {
    place();
    const now = performance.now() + kit.latency * 1000;
    const here = hands.filter((h) => !h.lost && !h.held);
    sticks.forget(new Set(here.map((h) => h.id)));
    for (const hand of here) {
      const hit = sticks.move(hand.id, tipOf(hand.points), when, hand.palm, PADS, now);
      if (hit) strike(hit.pad, hit.force, hit.delay);
    }
  }

  // --- Drawing ----------------------------------------------------------------------------------

  const line = () => kit.lookName === 'songbook'; // that look is ink on paper
  const oval = (g, x, y, rx, ry, from = 0, to = TAU) => { g.beginPath(); g.ellipse(x, y, rx, ry, 0, from, to); };
  const across = (g, rx, stops) => { const f = g.createLinearGradient(-rx, 0, rx, 0); stops.forEach(([at, colour]) => f.addColorStop(at, colour)); return f; };

  // What is left of a hit: 1 at the hit and then fading.
  const left = (pad, now, ms) => (pad.hit && now >= pad.hit.t && !kit.calm.matches ? Math.exp((pad.hit.t - now) / ms) * pad.hit.force : 0);

  function drum(g, pad, now) {
    const { rx } = pad;
    const [ry, deep, look] = [rx * 0.27, rx * pad.deep, kit.look];
    const glow = left(pad, now, 130);
    const shell = (r, y) => { g.beginPath(); g.ellipse(0, 0, r, ry * r / rx, 0, Math.PI, 0, true); g.lineTo(r, y); g.ellipse(0, y, r, ry * r / rx, 0, 0, Math.PI); g.closePath(); };
    shell(rx * 0.96, deep);
    g.fillStyle = line() ? look.page : look.tones[pad.tone];
    g.fill();
    if (!line()) {
      g.fillStyle = across(g, rx, [[0, 'rgba(0,0,0,.65)'], [0.22, 'rgba(255,255,255,.28)'], [0.4, 'rgba(0,0,0,.05)'], [0.75, 'rgba(0,0,0,.3)'], [1, 'rgba(0,0,0,.72)']]);
      g.fill();
    }
    g.lineCap = 'butt';
    // Two hoops, and the rods that pull them together.
    for (const a of [2.75, 2.1, 1.57, 1.04, 0.39]) {
      const [x, y] = [Math.cos(a) * rx * 0.98, Math.sin(a) * ry];
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + deep);
      g.lineWidth = line() ? 1.5 : 3.5;
      g.strokeStyle = line() ? look.ink : '#dfe4e6';
      g.stroke();
    }
    oval(g, 0, deep, rx, ry, 0, Math.PI);
    g.lineWidth = line() ? 2.5 : 5;
    g.strokeStyle = line() ? look.ink : across(g, rx, [[0, '#70787c'], [0.25, '#fff'], [0.5, '#aab2b6'], [0.8, '#eef1f2'], [1, '#62696c']]);
    g.stroke();
    oval(g, 0, 0, rx, ry);
    const skin = g.createRadialGradient(-rx * 0.2, 0, rx * 0.05, 0, 0, rx);
    skin.addColorStop(0, '#fffdf6');
    skin.addColorStop(1, '#d9d2c1');
    g.fillStyle = line() ? look.page : skin;
    g.fill();
    g.stroke();
    // The skin shakes in rings where you hit it.
    if (glow < 0.02) return;
    const age = (now - pad.hit.t) / 260;
    g.strokeStyle = line() ? look.ink : look.tones[pad.tone];
    for (const later of [0, 0.3]) {
      const r = age - later;
      if (r <= 0 || r >= 1) continue;
      oval(g, 0, 0, rx * 0.94 * r, ry * 0.94 * r);
      g.globalAlpha = 1 - r;
      g.lineWidth = 4;
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function plate(g, pad, now) {
    const { rx } = pad;
    const [ry, look] = [rx * 0.2, kit.look];
    const swing = left(pad, now, 420) * Math.sin((now - (pad.hit?.t ?? 0)) / 42) * 0.16;
    const ink = line() ? look.ink : '#8d9599';
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(0, kit.floor - pad.y);
    g.lineWidth = line() ? 2 : 6;
    g.strokeStyle = ink;
    g.stroke();
    const one = (y, turn) => {
      g.save();
      g.translate(0, y);
      g.rotate(turn);
      oval(g, 0, 0, rx, ry);
      g.fillStyle = line() ? look.page : across(g, rx, [[0, '#7a5714'], [0.2, '#f1cf72'], [0.38, '#b98a2b'], [0.55, '#ffeaa8'], [0.72, '#b17f22'], [0.88, '#ecc664'], [1, '#6e4c0e']]);
      g.fill();
      g.lineWidth = line() ? 2.5 : 1.5;
      g.strokeStyle = line() ? look.ink : 'rgba(60, 38, 0, 0.7)';
      g.stroke();
      g.lineWidth = 1;
      g.globalAlpha = 0.35;
      for (const share of [0.84, 0.68, 0.52, 0.38]) { oval(g, 0, 0, rx * share, ry * share); g.stroke(); }
      g.globalAlpha = 1;
      oval(g, 0, -ry * 0.18, rx * 0.2, ry * 0.5);
      g.fillStyle = line() ? look.page : '#e2b954';
      g.fill();
      g.stroke();
      g.restore();
    };
    if (pad.name === 'hat') one(ry * 0.45, 0);
    one(0, swing - (pad.name === 'crash' ? 0.08 : 0));
  }

  function stick(g, hand) {
    const tip = tipOf(hand.points);
    const was = tips.get(hand.id) ?? tip;
    const at = { x: was.x + (tip.x - was.x) * 0.6, y: was.y + (tip.y - was.y) * 0.6 };
    tips.set(hand.id, at);
    const grip = hand.points[0];
    const [w, wood] = [hand.palm * 0.11, line() ? kit.look.ink : '#c9955a'];
    g.lineCap = 'round';
    for (const [wide, colour] of [[w + 4, kit.look.edge], [w, wood], ...(line() ? [] : [[w * 0.3, '#f3d3a4']])]) {
      g.beginPath();
      g.moveTo(grip.x, grip.y);
      g.lineTo(at.x, at.y);
      g.lineWidth = wide;
      g.strokeStyle = colour;
      g.stroke();
    }
    g.beginPath();
    g.arc(at.x, at.y, w * 0.85, 0, TAU);
    g.fillStyle = wood;
    g.fill();
  }

  function draw(g, now) {
    place();
    for (const pad of [...PADS].sort((a, b) => a.y - b.y)) {
      g.save();
      g.translate(pad.x, pad.y);
      if (pad.plate) plate(g, pad, now); else drum(g, pad, now);
      g.restore();
    }
    const here = kit.air.hands.filter((h) => !h.lost && !h.held);
    for (const id of tips.keys()) if (!here.some((h) => h.id === id)) tips.delete(id);
    for (const hand of here) stick(g, hand);
  }

  // --- Mouse, touch and keys ------------------------------------------------------------------------

  function pointer(type, p, e) {
    if (e.hand || type !== 'down') return false;
    place();
    const on = (pad) => ((p.x - pad.x) / pad.rx) ** 2 + ((p.y - pad.y - (pad.deep ?? 0) * pad.rx / 2) / (pad.rx * (0.3 + (pad.deep ?? 0) / 2))) ** 2;
    const pad = [...PADS].sort((a, b) => on(a) - on(b))[0];
    if (on(pad) < 1.2) strike(pad, 0.75);
  }
  function key(name) {
    const pad = PADS[Number(name) - 1];
    if (pad) strike(pad, 0.75);
    return Boolean(pad);
  }

  return {
    start() { taught = 0; kit.loadDrums(); },
    stop() { tips.clear(); sticks.forget(new Set()); for (const pad of PADS) pad.hit = null; },
    hint: () => (kit.camera ? 'Hold your hands as if there is a stick in each. Hit a drum from above.' : 'Tap the drums, or press 1 to 6.'),
    track, draw, pointer, key, struck,
    get state() { return { pads: PADS }; },
  };
};
