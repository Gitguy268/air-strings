// Panes: windows between your fingers that show the camera picture in another way, and photos pulled from a pinch.
AirModes.panes = (kit) => {
  'use strict';
  const { createGL, frameOf, rgb } = AirGL;
  const { isFist, createClap } = AirGestures;
  const { noteFor, REMOVE_BELOW } = AirStrings;
  const TIPS = [4, 8, 12, 16, 20];
  const EFFECTS = ['thermal', 'hatching', 'halftone', 'characters', 'glass', 'glow', 'a second ago'];
  const PAST = 32; // pictures kept for "a second ago"
  const GLYPHS = " .'-:;=+*cxoaXO#%&8@";
  const MOST = 14; // panes and photos in the air, each

  const { gl, canvas, ...gpu } = createGL();
  const camera = gpu.texture({ mips: true });
  const past = gpu.texture({ width: 640, height: 360, depth: PAST });
  const pastAt = new Float64Array(PAST).fill(-1);
  const glyphs = gpu.texture({ mips: true });
  gpu.fill(glyphs, drawGlyphs());

  function drawGlyphs() {
    const sheet = Object.assign(document.createElement('canvas'), { width: GLYPHS.length * 36, height: 56 });
    const pen = sheet.getContext('2d');
    pen.fillStyle = '#fff';
    pen.font = '600 50px ui-monospace, Menlo, Consolas, monospace';
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    [...GLYPHS].forEach((c, i) => pen.fillText(c, i * 36 + 18, 29));
    return sheet;
  }

  const keepPicture = gpu.program(`void main() { result = texture(camera, gl_FragCoord.xy / pixels); }`);

  const paint = gpu.program(`
    uniform vec2 corner[4];
    uniform int effect;
    uniform bool whole;
    uniform float time, strength;
    uniform vec3 ink;
    uniform sampler2D glyphs;
    uniform sampler2DArray past;
    uniform float layer;

    // Distance to the edge of the pane, negative inside (after Inigo Quilez, MIT).
    float edge(vec2 p) {
      float d = 1e9, s = 1.;
      for (int i = 0, j = 3; i < 4; j = i, i++) {
        vec2 e = corner[j] - corner[i], w = p - corner[i];
        vec2 b = w - e * clamp(dot(w, e) / max(dot(e, e), 1e-4), 0., 1.);
        d = min(d, dot(b, b));
        bvec3 c = bvec3(p.y >= corner[i].y, p.y < corner[j].y, e.x * w.y > e.y * w.x);
        if (all(c) || all(not(c))) s = -s;
      }
      return s * sqrt(d);
    }
    vec3 see(vec2 p, float blur) { return textureLod(camera, inPicture(p), blur).rgb; }
    mat2 turn(float a) { return mat2(cos(a), sin(a), -sin(a), cos(a)); }

    vec3 thermal(vec2 p) {
      // Skin is warm: red over green tells more about heat than light alone.
      vec3 soft = see(p, 3.2), sharp = see(p, 1.);
      float warm = clamp((soft.r - soft.g) * 2.4, 0., .45);
      float h = clamp(light(soft) * .75 + warm + (light(sharp) - light(soft)) * .9, 0., 1.);
      h = smoothstep(.04, .95, h);
      vec3 c = mix(vec3(.02, .01, .12), vec3(.25, .02, .55), smoothstep(0., .22, h));
      c = mix(c, vec3(.83, .12, .42), smoothstep(.2, .45, h));
      c = mix(c, vec3(.98, .5, .08), smoothstep(.42, .66, h));
      c = mix(c, vec3(1., .88, .25), smoothstep(.64, .85, h));
      return mix(c, vec3(1., 1., .93), smoothstep(.85, 1., h));
    }

    vec3 hatching(vec2 p) {
      p += .8 * vec2(sin(p.y * .11), sin(p.x * .09));
      float dark = 1. - pow(light(see(p, 1.5)), .8);
      float lines = 0., unit = size.x / pixels.x;
      for (int i = 0; i < 4; i++) {
        float need = .2 + .19 * float(i);
        float width = clamp((dark - need) * 7., 0., 3.3);
        float y = (turn(.75 + float(i) * .83 + (i > 1 ? .35 : 0.)) * p).y;
        float d = abs(mod(y, 6.4) - 3.2);
        lines = max(lines, step(.02, width) * (1. - smoothstep(width * .5 - unit, width * .5 + unit, d)));
      }
      float s = 1.6;
      vec2 g = vec2(light(see(p + vec2(s, 0), .7)) - light(see(p - vec2(s, 0), .7)), light(see(p + vec2(0, s), .7)) - light(see(p - vec2(0, s), .7)));
      lines = max(lines, smoothstep(.09, .2, length(g)));
      return mix(vec3(.955, .94, .9), vec3(.09, .1, .16), lines);
    }

    float dots(vec2 p, float angle, vec3 screen, float offset) {
      const float cell = 7.;
      vec2 q = turn(angle) * p / cell;
      vec2 middle = (floor(q) + .5) * cell * turn(angle);
      vec3 c = see(middle, 2.);
      float black = 1. - max(c.r, max(c.g, c.b));
      float amount = offset > .5 ? black * .9 : clamp(dot(1. - c - black * .6, screen), 0., 1.);
      float r = sqrt(amount) * .72;
      float unit = size.x / pixels.x / cell;
      return 1. - smoothstep(r - unit, r + unit, length(fract(q) - .5));
    }
    vec3 halftone(vec2 p) {
      vec3 c = vec3(.97, .955, .92);
      c *= mix(vec3(1), vec3(.05, .62, .86), dots(p, .26, vec3(1, 0, 0), 0.));
      c *= mix(vec3(1), vec3(.9, .13, .5), dots(p, 1.31, vec3(0, 1, 0), 0.));
      c *= mix(vec3(1), vec3(1., .86, .08), dots(p, 0., vec3(0, 0, 1), 0.));
      return c * mix(vec3(1), vec3(.12), dots(p, .785, vec3(0), 1.));
    }

    vec3 characters(vec2 p) {
      vec2 cell = vec2(8., 12.4);
      vec2 middle = (floor(p / cell) + .5) * cell;
      vec3 c = see(middle, 2.6);
      float l = light(c);
      float which = floor(clamp(pow(l, .85) * 1.12, 0., .999) * float(${GLYPHS.length}));
      vec2 at = fract(p / cell);
      float on = textureLod(glyphs, vec2((which + at.x) / float(${GLYPHS.length}), at.y), .8).a;
      vec3 bright = c / max(.25, max(c.r, max(c.g, c.b)));
      return vec3(.03, .045, .06) + bright * on * (.55 + .6 * l);
    }

    vec3 glass(vec2 p, float d) {
      float s = 1.5;
      vec2 n = vec2(edge(p + vec2(s, 0)) - edge(p - vec2(s, 0)), edge(p + vec2(0, s)) - edge(p - vec2(0, s))) / (2. * s);
      float bevel = 1. - smoothstep(0., 34., d);
      float bend = bevel * bevel * 46.;
      vec2 wave = 2.5 * vec2(sin(p.y * .021 + time), cos(p.x * .018 - time * .8));
      vec3 c = vec3(see(p - n * bend + wave, .6).r, see(p - n * bend * 1.12 + wave, .6).g, see(p - n * bend * 1.26 + wave, .6).b);
      // A thin film: its colour follows its thickness.
      float film = d * .012 + dot(p, vec2(.0021, .0033)) + .25 * sin(time * .5 + p.x * .006);
      vec3 rainbow = .5 + .5 * cos(6.2832 * (film + vec3(0., .33, .67)));
      c = mix(c, c * .8 + rainbow * .42, .22 + .5 * bevel);
      float shine = pow(max(0., dot(n, normalize(vec2(-.6, -.8)))), 3.) * bevel;
      return c + shine * .85 + .05;
    }

    vec3 glow(vec2 p) {
      vec3 c = see(p, 2.) * .2;
      for (int i = 0; i < 3; i++) {
        float s = 1.4 * exp2(float(i));
        vec2 g = vec2(light(see(p + vec2(s, 0), float(i))) - light(see(p - vec2(s, 0), float(i))),
          light(see(p + vec2(0, s), float(i))) - light(see(p - vec2(0, s), float(i))));
        vec3 hue = .5 + .5 * cos(atan(g.y, g.x) + time * .7 + vec3(0., 2.1, 4.2));
        c += hue * smoothstep(.05, .32, length(g)) * (i == 0 ? 1.3 : .5);
      }
      return c;
    }

    void main() {
      vec2 p = here();
      float unit = size.x / pixels.x;
      float d = whole ? -1e3 : edge(p);
      float body = 1. - smoothstep(-unit, unit, d);
      float halo = effect == 5 ? .55 * exp(-max(d, 0.) / 16.) : 0.;
      if (body <= 0. && halo < .01) { result = vec4(0); return; }
      vec3 c;
      if (effect == 0) c = thermal(p);
      else if (effect == 1) c = hatching(p);
      else if (effect == 2) c = halftone(p);
      else if (effect == 3) c = characters(p);
      else if (effect == 4) c = likePage(glass(p, -d));
      else if (effect == 5) c = glow(p);
      else c = likePage(layer < 0. ? see(p, 0.) : texture(past, vec3(inPicture(p), layer)).rgb);
      // The rim brightens for a moment after a note.
      float rim = whole ? 0. : 1. - smoothstep(.9, .9 + unit * 1.5, abs(d));
      c = mix(c, ink, rim * .9);
      c += strength * .55 * exp(d / 14.) * (whole ? 0. : 1.);
      vec3 aura = .5 + .5 * cos(p.x * .01 + time + vec3(0., 2.1, 4.2));
      result = vec4(mix(aura * halo, c, body), max(body, halo * .6));
    }`);

  // --- What is in the air --------------------------------------------------------

  let panes = []; // { at: [4 corners], effect, vx, vy, hitAt, voice, index, holders: [] }
  let photos = []; // { picture, x, y, size, turn, vx, vy }
  let live = null; // the strip between two hands: { faces, effect, note }
  let whole = null; // an effect over the whole picture
  let next = 0;
  let holders = new Map(); // pointer id → { point, from, pull, and pane, photo, drawn (a new pane) or strip }
  let shapes = []; // the last half second of the strip, because it collapses while the fingers close
  let clap = createClap();
  let fingers = { count: 2, want: 2, since: 0 };
  let sweeps = new Map();
  let lastClear = -Infinity;
  let picker = null;

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const middle = (at) => ({ x: at.reduce((s, p) => s + p.x, 0) / at.length, y: at.reduce((s, p) => s + p.y, 0) / at.length });
  const areaOf = (at) => Math.abs(at.reduce((s, p, i) => { const q = at[(i + 1) % at.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;
  const spanOf = (at) => (dist(at[0], at[2]) + dist(at[1], at[3])) / 2;
  const within = (p, at) => {
    let odd = false;
    at.forEach((a, i) => {
      const b = at[(i + 3) % 4];
      if (a.y > p.y !== b.y > p.y && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) odd = !odd;
    });
    return odd;
  };
  const nextEffect = () => { next = (next + 1) % EFFECTS.length; if (picker) picker.value = String(next); };

  function ring(pane, now, force = 0.5) {
    const { index } = noteFor(spanOf(pane.at), kit.scale);
    pane.voice = kit.play(kit.step(index), middle(pane.at), force);
    pane.base = spanOf(pane.at);
    pane.hitAt = now;
  }

  function leave(at, effect, now) {
    if (spanOf(at) < REMOVE_BELOW) return null;
    const pane = { at: at.map((p) => ({ ...p })), effect, vx: 0, vy: 0, hitAt: -Infinity, inside: new Set() };
    panes.push(pane);
    if (panes.length > MOST) panes.shift();
    ring(pane, now, 0.7);
    kit.understood();
    return pane;
  }

  const outline = (thing) => {
    if (thing.at) return thing.at;
    const [w, h] = [thing.size / 2, thing.size / 2 * thing.shape];
    return [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, y]) => ({ x: thing.x + x, y: thing.y + y }));
  };
  // The photo or pane under a point; photos lie on top.
  function find(point, reach = 0) {
    const under = (list) => list.findLast((thing) => within(point, outline(thing)))
      ?? list.findLast((thing) => outline(thing).some((c) => dist(c, point) < reach));
    return under(photos) ?? under(panes);
  }
  function targetAt(point, reach) {
    const thing = find(point, reach);
    return thing ? { line: outline(thing), closed: true } : null;
  }

  // The camera picture of this moment, mirrored like on the screen.
  function snapshot() {
    const picture = document.createElement('canvas');
    const scale = Math.min(1, 960 / kit.video.videoWidth);
    picture.width = kit.video.videoWidth * scale;
    picture.height = kit.video.videoHeight * scale;
    const pen = picture.getContext('2d');
    pen.setTransform(-1, 0, 0, 1, picture.width, 0);
    pen.drawImage(kit.video, 0, 0, picture.width, picture.height);
    return picture;
  }

  function move(holder, point) {
    const before = holder.point;
    holder.point = { ...point };
    const { pane, photo, drawn } = holder;
    if (drawn) {
      const { from } = holder;
      drawn.at = [from, { x: point.x, y: from.y }, point, { x: from.x, y: point.y }].map((c) => ({ ...c }));
    } else if (pane) {
      const other = [...holders.values()].find((h) => h !== holder && h.pane === pane);
      if (!other) {
        for (const c of pane.at) { c.x += point.x - before.x; c.y += point.y - before.y; }
        return;
      }
      // Two holds turn, stretch and move it: the pane follows the line between them.
      const o = other.point;
      const [ax, ay, bx, by] = [before.x - o.x, before.y - o.y, point.x - o.x, point.y - o.y];
      const long = ax * ax + ay * ay;
      if (long < 100) return;
      const [re, im] = [(ax * bx + ay * by) / long, (ax * by - ay * bx) / long];
      for (const c of pane.at) {
        const [x, y] = [c.x - o.x, c.y - o.y];
        c.x = o.x + x * re - y * im;
        c.y = o.y + x * im + y * re;
      }
      if (pane.voice) pane.voice.note.freq = kit.step(noteFor(pane.base, kit.scale).index).freq * Math.min(2, Math.max(0.5, pane.base / spanOf(pane.at)));
      if (areaOf(pane.at) > kit.width * kit.height * 0.85) {
        whole = { effect: pane.effect };
        drop(pane);
        kit.tell('It fills the picture. Pick another effect at the top, or undo it.', true);
      }
    } else if (photo) {
      photo.x += point.x - before.x;
      photo.y += point.y - before.y;
    } else if (!holder.idle && dist(point, holder.from) > holder.pull) {
      holder.strip = null;
      holder.drawn = { at: [0, 1, 2, 3].map(() => ({ ...holder.from })), effect: next, vx: 0, vy: 0, hitAt: -Infinity, inside: new Set() };
      panes.push(holder.drawn);
      if (panes.length > MOST) panes.shift();
    }
  }

  function letGo(id, now, speed = { vx: 0, vy: 0 }) {
    const holder = holders.get(id);
    holders.delete(id);
    if (holder?.drawn) {
      if (spanOf(holder.drawn.at) < REMOVE_BELOW) return drop(holder.drawn);
      ring(holder.drawn, now, 0.7);
      nextEffect();
      return kit.understood();
    }
    const thing = holder?.pane ?? holder?.photo;
    if (!thing || [...holders.values()].some((h) => h.pane === thing || h.photo === thing)) return;
    if (holder.pane && spanOf(thing.at) < REMOVE_BELOW) return drop(thing);
    // Only a clear throw makes it fly.
    const fast = Math.hypot(speed.vx, speed.vy) > 260 && !kit.calm.matches;
    Object.assign(thing, fast ? { vx: speed.vx, vy: speed.vy } : { vx: 0, vy: 0 });
    if (holder.pane) ring(thing, now, 0.35);
  }

  function drop(pane) {
    panes = panes.filter((p) => p !== pane);
    for (const holder of holders.values()) if (holder.pane === pane) holder.pane = null;
  }

  function clear() {
    [panes, photos, whole, live, shapes] = [[], [], null, null, []];
    holders.clear();
  }

  // --- Hands -------------------------------------------------------------------------

  // Two hands that pinch while a strip hangs between them leave it in the air, at the size it had before the fingers closed.
  function leaveStrip(me, now) {
    const other = [...holders.values()].find((h) => h !== me && h.strip);
    if (!other) return;
    const { strip } = other;
    const to = middle([me.point, other.point]);
    const from = middle(strip.hands);
    strip.faces.forEach((face, i) => {
      leave(face.map((p) => ({ x: p.x + to.x - from.x, y: p.y + to.y - from.y })), (strip.effect + i) % EFFECTS.length, now);
    });
    for (const h of [me, other]) Object.assign(h, { strip: null, idle: true });
    shapes = [];
  }

  function track(hands, t) {
    const now = performance.now();
    if (kit.shortcuts && clap(hands, t)) {
      if (whole) whole.effect = (whole.effect + 1) % EFFECTS.length;
      nextEffect();
      kit.tell(`Effect: ${EFFECTS[whole ? whole.effect : next]}`, true);
      kit.play(kit.step(18), { x: kit.width / 2, y: 0 }, 0.5);
      shapes = [];
    }
    strip(hands, now);
    for (const hand of hands) {
      if (hand.pinched) { sweeps.delete(hand.id); continue; }
      if (kit.shortcuts) sweep(hand, t, now);
      flick(hand, hand.points[8], Math.hypot(hand.steady[8].vx, hand.steady[8].vy) * 100 / hand.palm, now);
    }
  }

  // An open hand that crosses more than half the picture in one go wipes everything away.
  function sweep(hand, t, now) {
    const wrist = hand.steady[0];
    const quick = Math.abs(wrist.vx) > 1.3 * kit.width && Math.abs(wrist.vx) > 2 * Math.abs(wrist.vy);
    const start = sweeps.get(hand.id);
    if (!quick || (start && Math.sign(wrist.vx) !== start.way)) return sweeps.delete(hand.id);
    if (!start) return sweeps.set(hand.id, { x: wrist.x, way: Math.sign(wrist.vx) });
    if (Math.abs(wrist.x - start.x) < kit.width * 0.42 || now - lastClear < 1000 || !(panes.length || photos.length || whole)) return;
    lastClear = now;
    kit.remember();
    panes.forEach((p, i) => kit.play(kit.step(20 - i), middle(p.at), 0.3, i * 0.04));
    clear();
  }

  function flick(who, tip, speed, now) {
    for (const pane of panes) {
      const was = pane.inside.has(who.id);
      const is = within(tip, pane.at);
      if (is) pane.inside.add(who.id); else pane.inside.delete(who.id);
      if (is && !was && speed > 260 && now - pane.hitAt > 120) { ring(pane, now, Math.min(1, speed / 3500)); kit.understood(); }
    }
  }

  function strip(hands, now) {
    const [a, b] = [...hands].sort((x, y) => x.points[0].x - y.points[0].x);
    const ready = (h) => h && !h.pinched && !isFist(h.points) && h.gap > 0.5 && now - h.seen < 150;
    if (!ready(a) || !ready(b) || dist(a.points[0], b.points[0]) < (a.palm + b.palm) * 0.6) {
      live = null;
      return;
    }
    // Every finger that both hands stretch adds a face. A finger counts when it stays that way for a moment.
    const shown = [12, 16, 20].findIndex((tip, i) => a.bent[i + 2] || b.bent[i + 2]);
    const count = 2 + (shown < 0 ? 3 : shown);
    if (count !== fingers.want) Object.assign(fingers, { want: count, since: now });
    if (fingers.want !== fingers.count && now - fingers.since > 180) fingers.count = fingers.want;
    const faces = TIPS.slice(0, fingers.count - 1).map((tip, i) => [a.points[tip], a.points[TIPS[i + 1]], b.points[TIPS[i + 1]], b.points[tip]]);
    const outer = [a.points[4], a.points[TIPS[fingers.count - 1]], b.points[TIPS[fingers.count - 1]], b.points[4]];
    shapes.push({ t: now, area: areaOf(outer), effect: next, hands: [a.point, b.point].map((p) => ({ ...p })), faces: faces.map((f) => f.map((p) => ({ ...p }))) });
    shapes = shapes.filter((s) => now - s.t < 700);
    const { index } = noteFor(spanOf(outer), kit.scale);
    const long = spanOf(outer);
    // The strip sounds when it appears and at every step it is stretched or squeezed.
    if (!live) live = { note: null, long: -1, at: 0 };
    if ((live.note === null || Math.abs(long - live.long) > 34) && index !== live.note && now - live.at > 110) {
      Object.assign(live, { note: index, long, at: now, voice: kit.play(kit.step(index), middle(outer), live.note === null ? 0.45 : 0.25) });
    }
    live.faces = faces;
  }

  // --- Hands, mouse and touch ----------------------------------------------------------

  function pointer(type, p, e) {
    const now = performance.now();
    const id = `pointer ${e.pointerId}`;
    const holder = holders.get(id);
    if (type === 'down') {
      const thing = find(e.aim ?? p, e.reach);
      const me = { point: { ...p }, from: { ...p }, pull: e.hand ? 0.3 * e.hand.palm : 4, pane: thing?.at ? thing : null, photo: thing && !thing.at ? thing : null };
      holders.set(id, me);
      if (thing) Object.assign(thing, { vx: 0, vy: 0 });
      if (thing || !e.hand) return;
      me.strip = shapes.filter((s) => now - s.t < 700).reduce((a, b) => (!a || b.area > a.area ? b : a), null);
      leaveStrip(me, now);
    } else if (type === 'move') {
      if (!holder) return flick({ id }, p, 1200, now);
      const took = Math.max(1, e.timeStamp - (holder.t ?? 0));
      holder.speed = { vx: (p.x - holder.point.x) / took * 1000, vy: (p.y - holder.point.y) / took * 1000 };
      holder.t = e.timeStamp;
      move(holder, p);
    } else if (holder) {
      move(holder, p);
      const tip = e.hand?.steady[8];
      letGo(id, now, tip ? { vx: tip.vx, vy: tip.vy } : holder.speed);
    }
  }

  // The hand that pressed the button is out of the picture by then.
  let counting = null;
  function takePhoto() {
    if (!kit.camera || counting) return;
    let left = 3;
    const tick = () => {
      if (left) { kit.tell(`Photo in ${left--}`); return; }
      clearInterval(counting);
      counting = null;
      kit.remember();
      const picture = snapshot();
      const i = photos.length;
      photos.push({ picture, x: kit.width * (0.3 + 0.2 * (i % 3)), y: kit.floor * (0.42 + 0.14 * (i % 2)), size: Math.min(300, kit.width * 0.4), shape: picture.height / picture.width, vx: 0, vy: 0, turn: (Math.random() - 0.5) * 0.24 });
      if (photos.length > MOST) photos.shift();
      kit.play(kit.step(14 + i % 5), photos.at(-1), 0.4);
      kit.tell('Pinch the photo to move it.', true);
    };
    counting = setInterval(tick, 1000);
    tick();
  }

  // --- Drawing -------------------------------------------------------------------------

  function drift(now, dt) {
    const slow = Math.exp(-dt / 900);
    for (const thing of [...panes, ...photos]) {
      if (!thing.vx && !thing.vy) continue;
      const [dx, dy] = [thing.vx * dt / 1000, thing.vy * dt / 1000];
      for (const p of thing.at ?? [thing]) { p.x += dx; p.y += dy; }
      thing.vx *= slow;
      thing.vy *= slow;
      if (Math.hypot(thing.vx, thing.vy) < 6) thing.vx = thing.vy = 0;
      const c = thing.at ? middle(thing.at) : thing;
      for (const [axis, speed, end] of [['x', 'vx', kit.width], ['y', 'vy', kit.floor]]) {
        if ((c[axis] < 40 && thing[speed] < 0) || (c[axis] > end - 40 && thing[speed] > 0)) {
          thing[speed] *= -0.8;
          if (thing.at) ring(thing, now, 0.4);
        }
      }
    }
  }

  let shownAt = -1;
  let slot = 0;
  function newPicture(now, common) {
    if (!kit.camera || kit.video.currentTime === shownAt) return;
    shownAt = kit.video.currentTime;
    gpu.fill(camera, kit.video);
    slot = (slot + 1) % PAST;
    gpu.run(keepPicture, { ...common, camera }, { to: past, layer: slot });
    pastAt[slot] = now;
  }
  const secondAgo = (now) => {
    let best = -1;
    for (let i = 0; i < PAST; i++) if (pastAt[i] > 0 && (best < 0 || Math.abs(now - 1000 - pastAt[i]) < Math.abs(now - 1000 - pastAt[best]))) best = i;
    return best;
  };

  function draw(g, now, dt) {
    drift(now, dt);
    drawPhotos(g);
    if (!kit.camera) { drawEmpty(g); return; }
    const common = frameOf(kit);
    newPicture(now, common);
    const waiting = [...holders.values()].find((h) => h.strip)?.strip; // one hand has pinched, the other not yet
    const dirty = panes.length || live?.faces || whole || waiting;
    if (dirty) {
      gpu.wipe(kit.stage.width, kit.stage.height);
      const shared = { ...common, camera, glyphs, past, layer: secondAgo(now), time: kit.calm.matches ? 0 : now / 1000, ink: rgb(kit.look.ink.length === 4 ? '#ffffff' : kit.look.ink) };
      const one = (at, effect, strength = 0) => {
        const xs = at.map((p) => p.x);
        const ys = at.map((p) => p.y);
        const room = effect === 5 ? 60 : 3;
        const [x, y] = [Math.min(...xs) - room, Math.min(...ys) - room];
        gpu.run(paint, { ...shared, whole: false, effect, strength, corner: at.flatMap((p) => [p.x, p.y]) },
          { blend: true, limit: { x, y, w: Math.max(...xs) + room - x, h: Math.max(...ys) + room - y } });
      };
      if (whole) gpu.run(paint, { ...shared, whole: true, effect: whole.effect, strength: 0, corner: new Array(8).fill(0) }, { blend: true });
      for (const pane of panes) one(pane.at, pane.effect, Math.exp((pane.hitAt - now) / 250));
      live?.faces?.forEach((face, i) => one(face, (next + i) % EFFECTS.length));
      if (waiting) waiting.faces.forEach((face, i) => one(face, (waiting.effect + i) % EFFECTS.length));
      g.drawImage(canvas, 0, 0, kit.width, kit.height);
    }
  }

  function drawEmpty(g) {
    g.strokeStyle = kit.look.ink;
    g.lineWidth = 1.5;
    for (const { at } of panes) {
      g.beginPath();
      at.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
      g.closePath();
      g.stroke();
    }
  }

  function drawPhotos(g) {
    if (!photos.length) return;
    g.strokeStyle = kit.look.ink;
    g.lineWidth = 1.5;
    g.beginPath();
    photos.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
    g.stroke();
    for (const p of photos) {
      const [w, h, rim] = [p.size, p.size * p.shape, Math.max(4, p.size * 0.025)];
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.turn);
      g.fillStyle = 'rgba(0, 0, 0, 0.35)';
      g.fillRect(-w / 2 - rim + 4, -h / 2 - rim + 5, w + 2 * rim, h + 2 * rim);
      g.fillStyle = '#fbfaf5';
      g.fillRect(-w / 2 - rim, -h / 2 - rim, w + 2 * rim, h + 2 * rim);
      g.drawImage(p.picture, -w / 2, -h / 2, w, h);
      g.restore();
    }
  }

  // All photos in one picture, at the size they were taken.
  function savePhotos() {
    if (!photos.length) return kit.tell('Take a photo first.', true);
    const columns = Math.ceil(Math.sqrt(photos.length));
    const { width: w, height: h } = photos[0].picture;
    const gap = 24;
    const sheet = Object.assign(document.createElement('canvas'), {
      width: columns * (w + gap) + gap, height: Math.ceil(photos.length / columns) * (h + gap) + gap,
    });
    const pen = sheet.getContext('2d');
    pen.fillStyle = '#fbfaf5';
    pen.fillRect(0, 0, sheet.width, sheet.height);
    photos.forEach((p, i) => pen.drawImage(p.picture, gap + i % columns * (w + gap), gap + Math.floor(i / columns) * (h + gap), w, h));
    sheet.toBlob((blob) => { kit.save(blob, 'air-strings-photos.png'); kit.tell('Saved to your downloads.', true); });
  }

  return {
    start() {
      clear();
      picker = kit.choice('Effect', 'effect', Object.fromEntries(EFFECTS.map((name, i) => [i, name[0].toUpperCase() + name.slice(1)])), (v) => {
        next = Number(v);
        if (whole) whole.effect = next;
      });
      kit.button('Photo', takePhoto);
      kit.button('Save photos', savePhotos);
    },
    stop() { clear(); picker = null; clearInterval(counting); counting = null; },
    hint: () => (kit.camera ? 'Pinch, pull and open: a pane. Pinch a pane to move it, with two hands to turn and resize it.' : ''),
    save: () => ({ panes: panes.map(({ at, effect }) => ({ at: at.map((p) => ({ ...p })), effect })), photos: photos.map((p) => ({ ...p })), whole: whole && { ...whole } }),
    load(then) {
      clear();
      panes = then.panes.map(({ at, effect }) => ({ at: at.map((p) => ({ ...p })), effect, vx: 0, vy: 0, hitAt: -Infinity, inside: new Set() }));
      photos = then.photos.map((p) => ({ ...p, vx: 0, vy: 0 }));
      whole = then.whole && { ...then.whole };
    },
    clear, track, pointer, targetAt, draw,
    get state() { return { panes, photos, live, whole, next }; },
  };
};
