// Vanish: the page learns the room behind you and shows it in windows that you draw with a finger.
AirModes.vanish = (kit) => {
  'use strict';
  const { createGL, frameOf, rgb } = AirGL;
  const { isPointing } = AirGestures;
  const { fitWindow, areaOf } = AirStrokes;
  const { REMOVE_BELOW } = AirStrings;
  const { air } = kit;
  const CELLS = { width: 32, height: 18 };
  const CORNER = 48;

  const gpu = createGL();
  const live = gpu.texture({ mips: true }); // the picture that the newest mask belongs to
  const mask = gpu.texture();
  const seenNow = gpu.texture({ width: 256, height: 144, mips: true });
  const seenThen = gpu.texture({ width: 256, height: 144, mips: true });
  const cells = gpu.texture({ ...CELLS, near: true });
  let room = null; // two textures in turn: the room without people, alpha is how well it is known

  const PERSON = `
    uniform sampler2D live, mask, before;
    // The person with a margin, because a mask of 256 points misses hair, fingertips and shadows.
    float person(vec2 at, float wide) {
      float m = texture(mask, at).r;
      for (int i = 0; i < 16; i++) {
        float a = float(i) * 2.399963, r = wide * sqrt((float(i) + .5) / 16.);
        m = max(m, texture(mask, at + vec2(cos(a) * .5625, sin(a)) * r).r);
      }
      return smoothstep(.08, .3, m);
    }`;
  const learn = gpu.program(`${PERSON}
    uniform bool forget;
    void main() {
      vec2 at = gl_FragCoord.xy / pixels;
      vec4 old = forget ? vec4(0) : texture(before, at);
      vec3 now = texture(live, at).rgb;
      if (person(at, .045) > .02) { result = old; return; }
      // The first look counts fully, later ones are averaged so that noise fades and slow changes come through.
      float k = max(.1, .1 / (old.a + .1));
      result = vec4(mix(old.rgb, now, k), min(1., old.a + .1));
    }`);
  const weigh = gpu.program(`${PERSON}
    uniform sampler2D of;
    void main() {
      vec2 at = gl_FragCoord.xy / pixels;
      float w = (1. - person(at, .06)) * step(.35, texture(before, at).a);
      result = vec4(texture(of, at).rgb * w, w);
    }`);
  const compare = gpu.program(`${PERSON}
    uniform sampler2D seenThen;
    void main() {
      vec2 at = gl_FragCoord.xy / pixels;
      vec4 then = textureLod(seenThen, at, 3.);
      result = vec4(light(textureLod(live, at, 5.).rgb), light(then.rgb) / max(then.a, .01), then.a < .7 ? 1. : person(at, .09), texture(before, at).a);
    }`);
  const show = gpu.program(`
    uniform vec2 corner[12];
    uniform int count;
    uniform bool everywhere;
    uniform vec3 ink;
    uniform sampler2D before, seenNow, seenThen;
    // Distance to the edge of the window, negative inside (after Inigo Quilez, MIT).
    float edge(vec2 p) {
      float d = 1e9, s = 1.;
      for (int i = 0; i < count; i++) {
        vec2 a = corner[i], e = corner[(i + count - 1) % count] - a, w = p - a;
        vec2 b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-4), 0., 1.);
        d = min(d, dot(b, b));
        bvec3 c = bvec3(p.y >= a.y, p.y < a.y + e.y, e.x * w.y > e.y * w.x);
        if (all(c) || all(not(c))) s = -s;
      }
      return s * sqrt(d);
    }
    vec3 brightness(vec2 at, float blur, out float sure) {
      vec4 a = textureLod(seenNow, at, blur), b = textureLod(seenThen, at, blur);
      sure = a.a;
      return clamp((a.rgb + .02) / (b.rgb + .02), .5, 2.);
    }
    void main() {
      vec2 p = here();
      float body = everywhere ? 1. : smoothstep(1.2, -1.8, edge(p));
      if (body <= 0.) { result = vec4(0); return; }
      vec2 at = inPicture(p);
      vec4 old = texture(before, at);
      // Clouds and lamps change the light: match the room to what is visible around you now.
      float sure, all;
      vec3 whole = brightness(vec2(.5), 8., all), near = brightness(at, 5., sure);
      vec3 gain = all < .02 ? vec3(1) : mix(whole, near, smoothstep(.1, .6, sure));
      float known = smoothstep(.1, .3, old.a);
      float stripe = smoothstep(.55, .75, abs(fract((p.x + p.y) / 14.) - .5) * 2.);
      result = mix(vec4(ink, 1) * stripe * .55, vec4(likePage(old.rgb * gain), 1), known) * body;
    }`);

  // --- The room ----------------------------------------------------------------------

  let pending = false;
  let forget = true;
  let masks = 0;
  let moved = 0;
  let grid = null; // how well each of 32 x 18 parts of the room is known, 0 to 255
  let unseen = false;

  function taken() {
    const { videoWidth: w, videoHeight: h } = kit.video;
    if (!w) return;
    if (!room || room[0].width !== w || room[0].height !== h) {
      room = [0, 1].map(() => gpu.texture({ width: w, height: h }));
      forget = true;
    }
    gpu.fill(live, kit.video);
    pending = true;
  }

  function person(found) {
    if (!pending) return;
    pending = false;
    gpu.fillBytes(mask, found);
    const shared = { ...frameOf(kit), live, mask, before: room[0], seenThen };
    if (!forget && masks % 3 === 0) look(shared);
    gpu.run(learn, { ...shared, forget }, { to: room[1] });
    forget = false;
    room.reverse();
    shared.before = room[0];
    gpu.run(weigh, { ...shared, of: live }, { to: seenNow });
    gpu.run(weigh, { ...shared, of: room[0] }, { to: seenThen });
    masks++;
  }

  // A small copy tells how much of the room is known, and whether the camera was moved.
  function look(shared) {
    gpu.run(compare, shared, { to: cells });
    const bytes = gpu.read(cells);
    let [now, then] = [0, 0];
    const use = [];
    grid = new Uint8Array(bytes.length / 4);
    for (let i = 0; i < grid.length; i++) {
      grid[i] = bytes[i * 4 + 3];
      if (bytes[i * 4 + 2] > 30 || grid[i] < 100) continue;
      use.push(i);
      now += bytes[i * 4];
      then += bytes[i * 4 + 1];
    }
    if (use.length < 40) return;
    const gain = (now + 1) / (then + 1);
    const different = use.filter((i) => Math.abs(bytes[i * 4] - bytes[i * 4 + 1] * gain) > 20).length / use.length;
    moved = different > 0.4 ? moved + 1 : 0;
    if (moved < 2) return;
    moved = 0;
    forget = true;
    kit.tell('The camera moved, so the page is learning the room again.', true);
  }

  // Is part of a window still unknown, because you have been in front of it all the time?
  function checkUnseen() {
    if (!grid || !kit.camera) return;
    const { x, y, w, h } = kit.cover();
    let [all, dark] = [0, 0];
    for (let i = 0; i < grid.length; i++) {
      const p = { x: x + (1 - (i % CELLS.width + 0.5) / CELLS.width) * w, y: y + (Math.floor(i / CELLS.width) + 0.5) / CELLS.height * h };
      if (!everywhere && !windows.some((win) => within(p, win.corners))) continue;
      all++;
      if (grid[i] < 40) dark++;
    }
    const now = all > 0 && dark / all > 0.04;
    if (now && !unseen) kit.tell('The striped part has not been seen yet. Lean or step aside for a moment.');
    if (!now && unseen) kit.tell('');
    unseen = now;
  }

  // --- Windows ------------------------------------------------------------------------

  let windows = []; // { corners, strings }
  let everywhere = false;
  const fingers = new Map(); // hand or pointer id → { path, skipped, on, off, waiting }
  const holders = new Map(); // hand or pointer id → { win, corner, point }

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const within = (p, at) => {
    let odd = false;
    at.forEach((a, i) => {
      const b = at[(i + at.length - 1) % at.length];
      if (a.y > p.y !== b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) odd = !odd;
    });
    return odd;
  };

  function finish(path) {
    const found = fitWindow(path);
    if (!found) { if (path.length > 12) kit.tell('Draw it a bit larger, and come back to where you began.', true); return; }
    const win = make(found);
    const now = performance.now();
    win.strings.forEach((s, i) => air.play(s, 1500, 0.4, now, i * (win.straight ? 0.11 : 0.06)));
    if (windows.length > 8) remove(windows[0]);
    kit.understood();
  }

  function make({ corners, straight }) {
    // The edges are real strings. A round shape gets a run of notes instead of twelve equal ones.
    const strings = corners.map((c, i) => air.add(c, corners[(i + 1) % corners.length], straight ? {} : { plain: true, step: 8 + (i < 7 ? i : 12 - i) * 2 }));
    const win = { corners, straight, strings };
    windows.push(win);
    return win;
  }

  function remove(win) {
    windows = windows.filter((w) => w !== win);
    for (const s of win.strings) air.remove(s);
    for (const [id, h] of holders) if (h.win === win) holders.delete(id);
  }

  function place(win) {
    win.corners.forEach((c, i) => {
      air.drag({ string: win.strings[i], part: 'a' }, c);
      air.drag({ string: win.strings[(i + win.corners.length - 1) % win.corners.length], part: 'b' }, c);
    });
  }

  function find(point, reach = 0) {
    let best = null;
    for (const win of windows) {
      win.corners.forEach((c, corner) => {
        const d = dist(c, point);
        if (d < Math.max(CORNER, reach) && (!best || d < best.d)) best = { win, corner, d };
      });
    }
    const inside = windows.findLast((w) => within(point, w.corners));
    return best ?? (inside ? { win: inside, corner: null } : null);
  }
  function targetAt(point, reach) {
    const found = find(point, reach);
    if (!found) return null;
    return found.corner === null ? { line: found.win.corners, closed: true } : { line: [found.win.corners[found.corner]] };
  }

  function move(id, point) {
    const holder = holders.get(id);
    if (!holder) return;
    const { win, corner } = holder;
    for (const c of corner === null ? win.corners : [win.corners[corner]]) { c.x += point.x - holder.point.x; c.y += point.y - holder.point.y; }
    holder.point = { ...point };
    place(win);
  }

  function letGo(id) {
    const win = holders.get(id)?.win;
    holders.delete(id);
    if (win && Math.sqrt(areaOf(win.corners)) < REMOVE_BELOW * 0.8) remove(win);
  }

  function onEvent({ type, hand }) {
    if (type === 'pinch') fingers.delete(hand.id);
    if (type !== 'lost-hand') return;
    const finger = fingers.get(hand.id);
    fingers.delete(hand.id);
    if (finger?.path.length) finish(finger.path);
  }

  // The shortcut: point with one finger to draw. Open the hand, or come back to where you began, to finish.
  function track(hands, t) {
    for (const hand of kit.shortcuts ? hands : []) {
      if (hand.seen !== t) continue;
      if (!fingers.has(hand.id)) fingers.set(hand.id, { path: [], skipped: 0, on: 0, off: 0, waiting: false });
      const finger = fingers.get(hand.id);
      const pointing = !hand.pinched && isPointing(hand.points);
      finger.on = pointing ? finger.on + 1 : 0;
      finger.off = pointing ? 0 : finger.off + 1;
      if (finger.off === 5) {
        // The last points were made while the hand was already opening.
        if (finger.path.length) finish(finger.path.slice(0, -2));
        Object.assign(finger, { path: [], waiting: false });
      }
      if (finger.on < 4 || finger.waiting) continue;
      const tip = { x: hand.steady[8].x, y: hand.steady[8].y };
      const last = finger.path.at(-1);
      // A jump is the tracker losing the finger, not the finger moving.
      if (last && dist(last, tip) > hand.palm * 1.1 && finger.skipped < 6) { finger.skipped++; continue; }
      finger.skipped = 0;
      if (!last || dist(last, tip) > 3) finger.path.push(tip);
      if (closed(finger.path, hand.palm * 0.35)) {
        finish(finger.path);
        Object.assign(finger, { path: [], waiting: true });
      }
    }
    checkUnseen();
  }

  function closed(path, near) {
    if (path.length < 14 || dist(path[0], path.at(-1)) > near) return false;
    const far = Math.max(...path.map((p) => dist(p, path[0])));
    return far > 110 && fitWindow(path) !== null;
  }

  let mouse = null;
  function pointer(type, p, e) {
    const id = `pointer ${e.pointerId}`;
    if (type === 'down') {
      const found = find(e.aim ?? p, e.reach);
      if (found) holders.set(id, { ...found, point: { ...p } });
      else fingers.set(id, { path: [p] });
    } else if (type === 'move') {
      if (holders.has(id)) move(id, p);
      else if (fingers.has(id)) { const { path } = fingers.get(id); if (dist(path.at(-1), p) > 3) path.push(p); }
      else if (mouse) air.path(mouse.p, p, e.timeStamp - mouse.t, performance.now(), { marks: (mouse.marks ??= new WeakMap()) });
      mouse = { p, t: e.timeStamp, marks: mouse?.marks };
    } else {
      move(id, p);
      letGo(id);
      if (fingers.has(id)) {
        // Without the hook that opening the fingers draws: the line ends where the hand let go.
        const { path } = fingers.get(id);
        const from = Math.max(0, path.length - 12);
        const end = e.hand ? path.slice(from).reduce((best, q, i) => (dist(q, p) < dist(path[best], p) ? from + i : best), path.length - 1) : path.length - 1;
        finish(path.slice(0, end + 1));
      }
      fingers.delete(id);
      mouse = null;
    }
  }

  // --- Drawing --------------------------------------------------------------------------

  function draw(g) {
    if (room && masks && kit.camera && (windows.length || everywhere)) {
      gpu.wipe(kit.stage.width, kit.stage.height);
      const shared = { ...frameOf(kit), before: room[0], seenNow, seenThen, ink: rgb(kit.look.ink.length === 4 ? '#ffffff' : kit.look.ink) };
      const list = everywhere ? [{ corners: [{ x: 0, y: 0 }] }] : windows;
      for (const { corners } of list) {
        const flat = corners.flatMap((c) => [c.x, c.y]);
        const [xs, ys] = [corners.map((c) => c.x), corners.map((c) => c.y)];
        const [x, y] = [Math.min(...xs) - 3, Math.min(...ys) - 3];
        gpu.run(show, { ...shared, everywhere, count: corners.length, corner: flat },
          { blend: true, limit: everywhere ? null : { x, y, w: Math.max(...xs) + 3 - x, h: Math.max(...ys) + 3 - y } });
      }
      g.drawImage(gpu.canvas, 0, 0, kit.width, kit.height);
    }
    for (const { path } of fingers.values()) {
      if (path.length < 2) continue;
      g.beginPath();
      path.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
      g.lineJoin = g.lineCap = 'round';
      for (const [w, colour] of [[7, kit.look.edge], [3, kit.look.ink]]) { g.lineWidth = w; g.strokeStyle = colour; g.stroke(); }
    }
  }

  function clear() {
    windows.forEach((w) => w.strings.forEach((s) => air.remove(s)));
    windows = [];
    fingers.clear();
    holders.clear();
    unseen = false;
  }

  return {
    start() {
      forget = true;
      everywhere = false;
      kit.button('Vanish completely', (button) => {
        everywhere = !everywhere;
        button.ariaPressed = String(everywhere);
      }, { ariaPressed: 'false' });
      kit.button('Learn the room again', () => { forget = true; });
    },
    stop() { clear(); grid = null; },
    hint: () => (kit.camera ? 'Pinch and draw a window, then open your fingers. Pinch a corner or the inside to move it.' : ''),
    save: () => windows.map(({ corners, straight }) => ({ corners: corners.map((c) => ({ ...c })), straight })),
    load(then) { clear(); then.forEach(({ corners, straight }) => make({ corners: corners.map((c) => ({ ...c })), straight })); },
    clear, onEvent, track, pointer, targetAt, draw, taken, person,
    get state() { return { windows, everywhere, grid, fingers }; },
  };
};
