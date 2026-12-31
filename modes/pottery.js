// Pottery: a lump of clay on a turning wheel. What the clay does is in clay.js; this file shows it, listens to your hands and
// plays the form: the wheel reads the pot from the bottom up, wide is low and narrow is high.
AirModes.pottery = async (kit) => {
  'use strict';
  const THREE = await kit.three();
  const { ROWS, WIDE, HIGH, createClay, createTouch, stl, stepOf } = AirClay;
  const TAU = Math.PI * 2;
  const AROUND = 80;
  const TILT = 0.3; // how far you look down on the wheel
  const TURN = 2600; // ms for one turn at rest
  const NOTES = 8; // from the bottom of the pot to its rim
  const BEAT = 300; // ms
  const GLAZES = { sea: ['Sea green', '#1f8f86'], blue: ['Cobalt', '#2347a8'], red: ['Oxblood', '#9c2222'], honey: ['Honey', '#d08a1e'], white: ['White', '#efece2'], black: ['Black', '#1d1b1f'], clay: ['Bare clay', '#b9714a'] };
  const colours = [GLAZES.clay, ...Object.values(GLAZES).slice(0, -1)].map(([, hex]) => new THREE.Color(hex));
  const inks = Object.keys(GLAZES).filter((id) => id !== 'clay');

  const clay = createClay();
  let glaze = 1; // an index of `colours`
  let brush = false; // the mouse paints
  let changed = true;
  let spin = 0;
  let speed = 1;
  let beat = 0;
  let nextBeat = 0;
  let sung = null; // the place on the pot that sounds now
  let done = 0; // how much you have shaped, for the hint
  const touching = new Map(); // hand or pointer → { touch, last: { x, y }, seen, painting }
  let held = null; // the mouse or finger on the clay
  const painting = new Set(); // the hands that pinch, and not on a button

  // --- The scene ------------------------------------------------------------------------------------

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  const scene = new THREE.Scene();
  // Without perspective a place on the screen is a place on the clay, whatever its height.
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 40);
  camera.position.set(0, Math.sin(TILT) * 12, Math.cos(TILT) * 12);
  camera.lookAt(0, 0, 0);

  // A window and a lamp, only to be mirrored in the glaze.
  {
    const room = new THREE.Scene();
    room.background = new THREE.Color('#2b2f33');
    for (const [size, at, light] of [[[5, 6], [-6, 4, 5], 9], [[2, 7], [7, 3, 3], 4], [[9, 9], [0, 9, 0], 1.6]]) {
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(...size), new THREE.MeshBasicMaterial({ color: new THREE.Color(light, light * 0.97, light * 0.9), side: THREE.DoubleSide }));
      pane.position.set(...at);
      pane.lookAt(0, 0, 0);
      room.add(pane);
    }
    const maker = new THREE.PMREMGenerator(renderer);
    scene.environment = maker.fromScene(room, 0.03).texture;
    scene.environmentIntensity = 0.75;
    maker.dispose();
  }
  const sun = new THREE.DirectionalLight('#fff1dc', 2.6);
  sun.position.set(-4, 6, 5);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -2.6, right: 2.6, top: 3, bottom: -2.6, near: 1, far: 16 });
  scene.add(sun);

  // Speckles that go round with the clay, and the fine grooves that fingers leave. Without them nothing seems to turn.
  function skin(draw, colour) {
    const c = Object.assign(document.createElement('canvas'), { width: 1024, height: 512 });
    draw(c.getContext('2d'));
    const map = new THREE.CanvasTexture(c);
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    if (colour) map.colorSpace = THREE.SRGBColorSpace;
    return map;
  }
  const random = ((seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646)(7);
  const speckles = skin((g) => {
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 1500; i++) {
      g.fillStyle = `rgba(${random() < 0.7 ? '60, 34, 20' : '255, 240, 220'}, ${0.12 + 0.35 * random()})`;
      g.beginPath();
      g.ellipse(random() * 1024, random() * 512, 1 + 3.5 * random() ** 3, 0.8 + 1.6 * random() ** 2, 0, 0, 7);
      g.fill();
    }
  }, true);
  const grooves = skin((g) => {
    g.fillStyle = '#808080';
    g.fillRect(0, 0, 1024, 512);
    for (let y = 0; y < 512; y += 5 + random() * 7) {
      g.strokeStyle = `rgba(${random() < 0.5 ? '0, 0, 0' : '255, 255, 255'}, ${0.1 + 0.25 * random()})`;
      g.lineWidth = 1 + 3 * random();
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(1024, y);
      g.stroke();
    }
  });

  const wheel = new THREE.Group();
  scene.add(wheel);
  const plate = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 1.46, 0.12, 96), new THREE.MeshStandardMaterial({ color: '#a9b1b5', metalness: 0.45, roughness: 0.45 }));
  plate.position.y = -0.06;
  plate.receiveShadow = true;
  wheel.add(plate);
  for (const r of [0.55, 0.85, 1.15, 1.4]) {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r, 0.006, 6, 96), new THREE.MeshStandardMaterial({ color: '#4d5458', metalness: 0.6, roughness: 0.6 }));
    ring.rotation.x = Math.PI / 2;
    wheel.add(ring);
  }
  // Clay that was spilt: it shows that the wheel turns.
  for (const [r, a, size] of [[1.3, 0.4, 0.05], [1.22, 2.9, 0.035], [1.36, 4.3, 0.06], [1.08, 5.2, 0.03]]) {
    const drop = new THREE.Mesh(new THREE.SphereGeometry(size, 12, 8), new THREE.MeshStandardMaterial({ color: GLAZES.clay[1], roughness: 0.5 }));
    drop.scale.y = 0.3;
    drop.position.set(r * Math.cos(a), 0, r * Math.sin(a));
    wheel.add(drop);
  }
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 3, 40), new THREE.MeshStandardMaterial({ color: '#50575b', metalness: 0.6, roughness: 0.5 }));
  trunk.position.y = -1.62;
  scene.add(trunk);

  // The pot: the outline of clay.js, turned round.
  const POINTS = ROWS * 2 + 3;
  const shape = new THREE.BufferGeometry();
  const spots = POINTS * (AROUND + 1);
  const [place, facing, paint, uv] = [3, 3, 3, 2].map((n) => new THREE.BufferAttribute(new Float32Array(spots * n), n));
  Object.entries({ position: place, normal: facing, color: paint, uv }).forEach(([name, data]) => shape.setAttribute(name, data));
  {
    const faces = [];
    for (let k = 0; k < POINTS - 1; k++) {
      for (let a = 0; a < AROUND; a++) {
        const p = k * (AROUND + 1) + a;
        const q = p + AROUND + 1;
        faces.push(p, q + 1, p + 1, p, q, q + 1);
      }
    }
    shape.setIndex(faces);
  }
  const ring = Array.from({ length: AROUND + 1 }, (_, a) => [Math.cos(a / AROUND * TAU), Math.sin(a / AROUND * TAU)]);
  const pot = new THREE.Mesh(shape, new THREE.MeshPhysicalMaterial({ vertexColors: true, map: speckles, bumpMap: grooves, bumpScale: 0.7, roughness: 0.55, clearcoat: 0.55, clearcoatRoughness: 0.28 }));
  pot.castShadow = pot.receiveShadow = true;
  pot.frustumCulled = false;
  wheel.add(pot);

  function mould() {
    const line = clay.outline();
    let long = 0;
    line.forEach(([r, y, which], k) => {
      const [before, after] = [line[Math.max(0, k - 1)], line[Math.min(POINTS - 1, k + 1)]];
      let [out, up] = [after[1] - before[1], before[0] - after[0]];
      const size = Math.hypot(out, up) || 1;
      [out, up] = [out / size, up / size];
      if (k) long += Math.hypot(r - before[0], y - before[1]);
      const c = colours[which];
      ring.forEach(([x, z], a) => {
        const i = k * (AROUND + 1) + a;
        place.setXYZ(i, r * x, y, r * z);
        facing.setXYZ(i, out * x, up, out * z);
        paint.setXYZ(i, c.r, c.g, c.b);
        uv.setXY(i, a / AROUND * 2, long / 2.6);
      });
    });
    for (const data of [place, facing, paint, uv]) data.needsUpdate = true;
  }

  // Where the wheel is on the screen, and how many units of the picture one unit of clay is.
  function room() {
    const free = kit.floor - kit.top;
    const scale = Math.min(free * 0.74 / HIGH, kit.width * 0.44 / 1.5);
    const up = scale * Math.cos(TILT);
    const under = Math.max(free * 0.13, scale * 0.5);
    return { x: kit.width / 2, y: kit.floor - under - Math.max(0, free - under - HIGH * up) * 0.35, scale, up };
  }
  const toClay = (p) => { const { x, y, scale, up } = room(); return { x: (p.x - x) / scale, y: (y - p.y) / up }; };
  const toPicture = (x, y) => { const at = room(); return { x: at.x + x * at.scale, y: at.y - y * at.up }; };

  let sized = '';
  function resize() {
    const { x, y, scale } = room();
    const [w, h] = [kit.stage.width, kit.stage.height];
    const now = [w, h, x, y, scale].join();
    if (now === sized) return;
    sized = now;
    renderer.setSize(w, h, false);
    Object.assign(camera, { left: -x / scale, right: (kit.width - x) / scale, top: y / scale, bottom: (y - kit.height) / scale });
    camera.updateProjectionMatrix();
  }

  // --- Your hands -----------------------------------------------------------------------------------

  // The part of a hand nearest to the middle is what presses.
  function contact(hand) {
    const all = hand.points.map(toClay);
    const middle = all[9];
    const from = middle.x < 0 ? -1 : 1;
    const nearest = all.reduce((a, b) => (b.x * from < a.x * from ? b : a));
    const tips = [8, 12, 16].map((i) => all[i]);
    const lowest = tips.reduce((a, b) => (b.y < a.y ? b : a));
    return { side: { x: nearest.x * from < 0 ? 0 : nearest.x, y: middle.y }, tip: lowest };
  }

  function shapeWith(id, at, now, dt, wide) {
    let one = touching.get(id);
    if (!one) touching.set(id, one = { touch: createTouch(), last: at, seen: now });
    const does = one.touch(at.x, at.y, clay);
    if (does) {
      if (!one.busy) kit.remember();
      const share = 1 - Math.exp(-dt / 170);
      if (does.where === 'in') clay.open(does.v, does.r, wide, share);
      else {
        const wall = clay.radius(does.v);
        clay.press(does.v, does.r, wide, share);
        // Only a hand that is on the clay takes it along up or down.
        const by = (at.y - one.last.y) / clay.height;
        if (does.r < wall + 0.06 && Math.abs(by) < 0.25) clay.pull(1 + by * 0.55);
      }
      changed = true;
      done += dt;
      if (done > 1500) kit.understood();
    }
    one.busy = Boolean(does);
    one.last = at;
    one.seen = now;
  }

  function paintAt(at) {
    const v = at.y / clay.height;
    if (v < -0.05 || v > 1.05) return;
    if (Math.abs(at.x) > clay.radius(Math.min(1, Math.max(0, v))) + 0.7) return;
    clay.paint(v, 0.055, glaze);
    changed = true;
  }

  function work(now, dt) {
    const here = new Set(held ? ['mouse'] : []);
    for (const hand of kit.air.hands) {
      if (hand.lost || (hand.held && !painting.has(hand.id))) continue;
      here.add(hand.id);
      if (hand.pinched || kit.air.closed(hand) > 0.6) {
        // Fingers that are closing want to paint, and must not dent the clay on their way.
        touching.delete(hand.id);
        if (painting.has(hand.id)) paintAt(toClay(hand.point));
        continue;
      }
      const { side, tip } = contact(hand);
      const inside = touching.get(hand.id)?.inside ?? (tip.y > clay.height && Math.abs(tip.x) < clay.radius(1));
      shapeWith(hand.id, inside ? tip : side, now, dt, 0.32);
      touching.get(hand.id).inside = inside && (tip.y > clay.height ? Math.abs(tip.x) < clay.radius(1) + 0.1 : true);
    }
    if (held && !brush) shapeWith('mouse', toClay(held.p), now, dt, 0.28);
    for (const id of touching.keys()) if (!here.has(id)) touching.delete(id);
  }

  // --- Music and picture --------------------------------------------------------------------------------

  function sing(now) {
    if (now < nextBeat) return;
    nextBeat = now - nextBeat > 1000 ? now + BEAT : nextBeat + BEAT;
    const v = (beat + 0.5) / NOTES;
    const r = clay.radius(v);
    sung = { v, r, t: now };
    kit.play(kit.step(stepOf(r)), toPicture((beat % 2 ? 1 : -1) * r, v * clay.height), beat ? 0.2 : 0.34);
    beat = (beat + 1) % NOTES;
  }

  function draw(g, now, dt) {
    resize();
    work(now, dt);
    if (changed) { mould(); changed = false; }
    const busy = [...touching.values()].some((one) => one.busy);
    speed += ((busy ? 2.4 : 1) - speed) * (1 - Math.exp(-dt / 500));
    spin -= dt / TURN * TAU * speed * (kit.calm.matches ? 0.3 : 1);
    wheel.rotation.y = -spin;
    sing(now);
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, 0, 0, kit.width, kit.height);
    if (!sung) return;
    // Two dots on the outline where the wheel is reading.
    g.globalAlpha = Math.max(0, 1 - (now - sung.t) / BEAT / 1.3);
    for (const side of [-1, 1]) {
      const p = toPicture(side * (sung.r + 0.09), sung.v * clay.height);
      g.beginPath();
      g.arc(p.x, p.y, 6, 0, TAU);
      g.fillStyle = kit.look.ink;
      g.fill();
      g.lineWidth = 2;
      g.strokeStyle = kit.look.edge;
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  // --- Mouse, touch and keys --------------------------------------------------------------------------------

  function pointer(type, p, e) {
    if (e.hand) {
      if (type === 'down') { kit.remember(); painting.add(e.hand.id); }
      if (type === 'up') painting.delete(e.hand.id);
      return false;
    }
    if (type === 'down') {
      if (held) return;
      held = { id: e.pointerId, p };
      touching.delete('mouse');
      if (brush) kit.remember();
      else shapeWith('mouse', toClay(p), performance.now(), 0, 0.28); // above the clay or beside it: that decides what it does
    } else if (held?.id !== e.pointerId) return;
    if (type === 'up') { held = null; return; }
    held.p = p;
    if (brush) paintAt(toClay(p));
  }

  const hint = () => (kit.camera ? 'Press the clay from the side with your hand, or go in from above to open it. Pinch beside it to paint a ring.'
    : 'Drag the side of the clay inwards, or start above it and drag down to open it. Up makes it taller.');

  return {
    start() {
      kit.choice('Glaze', 'glaze', Object.fromEntries(Object.entries(GLAZES).map(([id, [name]]) => [id, name])), (id) => { glaze = inks.indexOf(id) + 1; });
      kit.button('Paint', (button) => { brush = !brush; button.ariaPressed = String(brush); kit.tell(brush ? 'Drag over the clay to paint it.' : hint(), true); }, { ariaPressed: String(brush) });
      kit.button('Save for 3D printing', () => { kit.save(new Blob([stl(clay.outline())], { type: 'model/stl' }), 'midair-pot.stl'); kit.tell(`Saved a pot of ${Math.round(clay.height * 6)} cm. Print it standing, without support where the sides are not too flat.`, true); });
      nextBeat = beat = 0;
    },
    stop() { touching.clear(); painting.clear(); held = sung = null; },
    clear() { clay.reset(); changed = true; done = 0; kit.tell(hint(), true); },
    save: () => clay.save(),
    load(then) { clay.load(then); changed = true; },
    hint, draw, pointer,
    get state() { return { clay, touching, sung, room: room() }; },
  };
};
