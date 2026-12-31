// Table tennis: your hand, a printed racket, a mouse or a finger against a rival. The rules and the physics are in
// pong-physics.js; this file turns what the camera sees into a racket and draws the hall.
AirModes.pong = async (kit) => {
  'use strict';
  const THREE = await kit.three();
  const P = AirPong;
  const { vec, unit } = P;
  const { palmOf } = AirPointer;
  const { centreOf } = AirGestures;
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const TAU = Math.PI * 2;
  const PLACE = 1.62; // where your racket is, just behind the table
  const PALM = 0.09; // m, wrist to middle knuckle

  // --- The hall ------------------------------------------------------------------------

  const LOOKS = {
    real: { hall: '#10312d', floor: '#7b3329', table: '#17594c', line: '#f3efe2', wall: '#1c4642', crowd: ['#d0a23f', '#cf3f35', '#3f9d63', '#8759b3', '#d3d9db'], light: 1 },
    songbook: { hall: '#e2e6da', floor: '#cfd4c4', table: '#2b3a73', line: '#f6f8ee', wall: '#d3d8c9', crowd: ['#202b57', '#4a5688', '#8a93b5'], light: 1.25 },
    hifi: { hall: '#1b1d1f', floor: '#5a3c26', table: '#30363a', line: '#f0a53a', wall: '#282b2d', crowd: ['#6d7376', '#8d9497', '#c9cecf'], light: 0.95 },
    video: { hall: '#0f1c36', floor: '#b8402c', table: '#1a55b0', line: '#ffffff', wall: '#234272', crowd: ['#ff7f9c', '#ff9d4d', '#5fe0b0', '#ffdf5a', '#a78bff'], light: 1.05 },
  };

  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#000', 7, 17);
  const camera = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 40);

  const box = new THREE.BoxGeometry(1, 1, 1);
  const paint = (color, roughness = 0.8, more = {}) => new THREE.MeshStandardMaterial({ color, roughness, ...more });
  const part = (shape, material, [x, y, z] = [0, 0, 0], [w, h, d] = [1, 1, 1], shadow = true) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.scale.set(w, h, d);
    mesh.castShadow = mesh.receiveShadow = shadow;
    return mesh;
  };
  const canvasMap = (w, h, draw) => {
    const sheet = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const map = new THREE.CanvasTexture(sheet);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const redo = (...args) => { draw(sheet.getContext('2d'), w, h, ...args); map.needsUpdate = true; };
    return { map, redo };
  };

  // Soft light from the ceiling panels, so that rubber and ball are not flat.
  const panels = new THREE.Scene();
  panels.background = new THREE.Color('#1c2024');
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(9, 8.8, 8.2) });
  for (const [x, z] of [[-3, -2], [3, -2], [-3, 3], [3, 3]]) panels.add(part(box, glow, [x, 5, z], [2.4, 0.1, 1.2], false));
  const light = new THREE.PMREMGenerator(renderer);
  scene.environment = light.fromScene(panels, 0.03).texture;
  light.dispose();

  const lamp = new THREE.DirectionalLight('#fff6e6', 2.4);
  lamp.position.set(-1.4, 5.5, 1.6);
  lamp.target.position.set(0, 0.7, 0);
  lamp.castShadow = true;
  lamp.shadow.mapSize.set(2048, 2048);
  Object.assign(lamp.shadow.camera, { left: -2.4, right: 2.4, top: 2.8, bottom: -2.8, near: 1, far: 9 });
  lamp.shadow.radius = 3;
  lamp.shadow.bias = -0.0004;
  const sky = new THREE.HemisphereLight('#ffffff', '#6a5a4a', 0.55);
  // From behind the camera, so your side of the racket is not dark.
  const front = new THREE.DirectionalLight('#ffffff', 1.1);
  front.position.set(0.6, 2.4, 6);
  scene.add(lamp, lamp.target, sky, front);

  const floor = part(new THREE.PlaneGeometry(26, 26), paint('#fff', 0.62));
  floor.rotation.x = -Math.PI / 2;
  floor.castShadow = false;
  const court = canvasMap(1024, 1024, (g, w, h, colour, line) => {
    g.fillStyle = colour;
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) { // worn sports floor
      g.fillStyle = `rgba(${i % 2 ? '255,255,255' : '0,0,0'}, 0.035)`;
      g.fillRect((i * 397) % w, (i * 211) % h, 3 + (i * 7) % 40, 1);
    }
    g.strokeStyle = line;
    g.globalAlpha = 0.5;
    g.lineWidth = 3;
    g.strokeRect(w * 0.3, h * 0.2, w * 0.4, h * 0.6);
    g.globalAlpha = 1;
  });
  floor.material.map = court.map;

  const table = new THREE.Group();
  const top = canvasMap(1024, 1840, (g, w, h, colour, line) => {
    g.fillStyle = colour;
    g.fillRect(0, 0, w, h);
    g.fillStyle = line;
    const px = w / (P.HALF_W * 2);
    const [edge, thin] = [0.02 * px, 0.004 * px];
    g.fillRect(0, 0, w, edge); g.fillRect(0, h - edge, w, edge);
    g.fillRect(0, 0, edge, h); g.fillRect(w - edge, 0, edge, h);
    g.fillRect(w / 2 - thin / 2, 0, thin, h);
  });
  const topSide = paint('#fff', 0.42, { map: top.map });
  const rim = paint('#223', 0.6);
  const slab = part(box, [rim, rim, topSide, rim, rim, rim], [0, P.TABLE_Y - 0.0125, 0], [P.HALF_W * 2, 0.025, P.HALF_L * 2]);
  const steel = paint('#8b9196', 0.35, { metalness: 0.8 });
  table.add(slab, part(box, rim, [0, P.TABLE_Y - 0.05, 0], [P.HALF_W * 1.86, 0.05, P.HALF_L * 1.9]));
  for (const x of [-0.6, 0.6]) for (const z of [-1.05, 1.05]) table.add(part(box, steel, [x, (P.TABLE_Y - 0.07) / 2, z], [0.05, P.TABLE_Y - 0.07, 0.05]));
  const weave = canvasMap(1024, 96, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.strokeStyle = 'rgba(235, 240, 240, 0.62)';
    g.lineWidth = 1.1;
    g.beginPath();
    for (let x = 0; x <= w; x += 8) { g.moveTo(x, 0); g.lineTo(x, h); }
    for (let y = 0; y <= h; y += 8) { g.moveTo(0, y); g.lineTo(w, y); }
    g.stroke();
  });
  weave.redo();
  const high = P.NET_TOP - P.TABLE_Y;
  const net = part(new THREE.PlaneGeometry(P.NET_HALF_W * 2, high), paint('#fff', 1, { map: weave.map, transparent: true, side: THREE.DoubleSide, depthWrite: false }), [0, P.TABLE_Y + high / 2, 0]);
  net.castShadow = false;
  const tape = paint('#fbfbf6', 0.9);
  table.add(net, part(box, tape, [0, P.NET_TOP - 0.006, 0], [P.NET_HALF_W * 2, 0.014, 0.006]));
  for (const x of [-1, 1]) table.add(part(box, steel, [x * P.NET_HALF_W, P.TABLE_Y + high / 2 - 0.02, 0], [0.014, high + 0.05, 0.02]));

  // Boards around the court with the name on them, and behind them people who enjoy a good rally.
  const board = canvasMap(1024, 128, (g, w, h, colour, line) => {
    g.fillStyle = colour;
    g.fillRect(0, 0, w, h);
    g.fillStyle = line;
    g.font = '700 66px Anybody, system-ui, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('air strings', w * 0.25, h * 0.52);
    g.fillText('air strings', w * 0.75, h * 0.52);
  });
  const boards = paint('#fff', 0.7, { map: board.map });
  const walls = new THREE.Group();
  for (const x of [-3.4, 0, 3.4]) walls.add(part(box, boards, [x, 0.36, -4.6], [3.3, 0.72, 0.05]));
  for (const side of [-1, 1]) for (const z of [-2.8, 0.7]) {
    const wall = part(box, boards, [side * 5.1, 0.36, z], [3.3, 0.72, 0.05]);
    wall.rotation.y = -side * Math.PI / 2;
    walls.add(wall);
  }
  const crowdAt = [];
  for (let row = 0; row < 5; row++) for (let i = 0; i < 34; i++) if ((i * 7 + row * 5) % 9) crowdAt.push([(i - 16.5) * 0.42 + (row % 2) * 0.2, 0.75 + row * 0.42, -6 - row * 0.62, (i * 13 + row * 29) % 17]);
  const crowdBody = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.13, 0.26, 3, 8), paint('#fff', 1), crowdAt.length);
  const crowdHead = new THREE.InstancedMesh(new THREE.SphereGeometry(0.085, 10, 8), paint('#fff', 1), crowdAt.length);
  const steps = paint('#444', 1);
  for (let row = 0; row < 5; row++) walls.add(part(box, steps, [0, 0.2 + row * 0.21, -6 - row * 0.62], [16, 0.42 + row * 0.42, 0.6], false));
  const back = part(new THREE.PlaneGeometry(40, 14), paint('#fff', 1), [0, 5, -10.5], [1, 1, 1], false);
  scene.add(floor, table, walls, crowdBody, crowdHead, back);

  const wood = paint('#c08a4f', 0.6);
  function makeRacket(colour) {
    const racket = new THREE.Group();
    const face = new THREE.CylinderGeometry(P.BLADE, P.BLADE, 1, 48);
    face.rotateX(Math.PI / 2);
    racket.add(
      part(face, paint(colour, 0.5), [0, 0, 0.005], [1, 1.06, 0.005]), part(face, wood, [0, 0, 0], [1.012, 1.075, 0.006]),
      part(face, paint('#17181a', 0.55), [0, 0, -0.005], [1, 1.06, 0.005]), part(box, wood, [0, -0.125, 0], [0.028, 0.105, 0.022]),
      part(box, wood, [0, -0.082, 0], [0.05, 0.03, 0.012]),
    );
    scene.add(racket);
    return racket;
  }
  const mine = makeRacket('#e2382b');
  const theirs = makeRacket('#e2382b');
  // The rival: a wooden lay figure with one arm.
  const figure = new THREE.Group();
  const shirt = paint('#cf3f35', 0.8);
  const head = part(new THREE.SphereGeometry(0.115, 24, 18), wood, [0, 1.66, 0]);
  figure.add(head, part(new THREE.SphereGeometry(0.062, 16, 12), shirt, [0.19, 1.4, 0]), part(new THREE.CapsuleGeometry(0.17, 0.36, 6, 18), shirt, [0, 1.22, 0], [1.05, 1, 0.72]), part(new THREE.CapsuleGeometry(0.13, 0.5, 6, 14), paint('#24272b', 0.9), [0, 0.62, 0], [1.1, 1, 0.8]));
  const arm = part(new THREE.CylinderGeometry(0.035, 0.028, 1, 12), wood);
  scene.add(figure, arm);

  const ball = part(new THREE.SphereGeometry(P.R * 1.2, 24, 18), paint('#fffaf0', 0.45, { emissive: '#fff4dd', emissiveIntensity: 0.35 }));
  const landing = new THREE.Mesh(new THREE.RingGeometry(0.75, 1, 40), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false }));
  landing.rotation.x = -Math.PI / 2;
  scene.add(ball, landing);

  function restyle() {
    const c = LOOKS[kit.lookName];
    court.redo(c.floor, c.line);
    top.redo(c.table, c.line);
    board.redo(c.wall, c.line);
    scene.background = new THREE.Color(c.hall);
    scene.fog.color.set(c.hall);
    back.material.color.set(c.hall);
    steps.color.set(c.wall).multiplyScalar(0.6);
    rim.color.set(c.table).multiplyScalar(0.5);
    landing.material.color.set(kit.lookName === 'songbook' ? '#ffffff' : '#ffd866');
    lamp.intensity = 2.4 * c.light;
    scene.environmentIntensity = 0.55 * c.light;
    const tone = new THREE.Color();
    crowdAt.forEach(([, , , n], i) => {
      crowdBody.setColorAt(i, tone.set(c.crowd[n % c.crowd.length]).multiplyScalar(0.55));
      crowdHead.setColorAt(i, tone.set(['#e0b48c', '#b07a4e', '#7a4e32', '#f0cba6'][n % 4]).multiplyScalar(0.6));
    });
    crowdBody.instanceColor.needsUpdate = crowdHead.instanceColor.needsUpdate = true;
  }

  const put = new THREE.Object3D();
  let cheer = 0;
  function moveCrowd(now) {
    crowdAt.forEach(([x, y, z, n], i) => {
      const hop = kit.calm.matches ? 0 : cheer * 0.13 * Math.abs(Math.sin(now * 0.011 + n));
      put.position.set(x, y + hop, z);
      put.updateMatrix();
      crowdBody.setMatrixAt(i, put.matrix);
      put.position.y += 0.34;
      put.updateMatrix();
      crowdHead.setMatrixAt(i, put.matrix);
    });
    crowdBody.instanceMatrix.needsUpdate = crowdHead.instanceMatrix.needsUpdate = true;
  }
  moveCrowd(0);

  // --- The racket: from the picture to the hall --------------------------------------------

  let game = null;
  let racket = 'easy'; // it swings by itself; 'hand' is your own swing and 'marker' the printed one
  let paused = false;
  let mouse = null; // { x, y } in frame units
  let last = null; // the sample before this one
  let near = 0; // how far your hand is from the camera, m, without most of the trembling
  let usual = 0; // how far your hand usually is from the camera, m
  let handId = null;
  let offset = { x: 0, y: 0, far: 1 }; // from the hand to the marker, so the hand can take over
  const waiting = new Map(); // time → { hand, marker } until both are known
  const GAINS = { much: { tilt: 0.5, forward: 0.55 }, some: { tilt: 0.6, forward: 0.4 }, none: { tilt: 0.9, forward: 0.2 } };
  let gain = GAINS.much;

  const ray = new THREE.Vector3();
  // The point of the hall under a point of the picture, at depth z. It uses the camera at rest, so nothing swims.
  function under({ x, y }, z) {
    ray.set((x / kit.width - 0.5) * 2, 1 - y / kit.floor * 2, 0.5).unproject(eye).sub(eye.position);
    const k = (z - eye.position.z) / ray.z;
    return vec(clamp(eye.position.x + ray.x * k, -1.3, 1.3), clamp(eye.position.y + ray.y * k, 0.5, 1.95), z);
  }

  // Small tilts count less, because the camera reads them badly. Large ones stay large: a wrong angle must still miss.
  function soften(n) {
    const f = n.z < 0 ? n : vec(-n.x, -n.y, -n.z);
    const a = Math.acos(clamp(-f.z, -1, 1));
    const [soft, full] = [0.44, 1.05];
    const b = a < soft ? a * gain.tilt : a < full ? soft * gain.tilt + (a - soft) / (full - soft) * (full - soft * gain.tilt) : a;
    const most = gain === GAINS.none ? b : Math.min(b, 0.8);
    const side = Math.hypot(f.x, f.y) || 1;
    // Held upright the racket is a little open, as in a normal grip.
    return unit(vec(f.x / side * Math.sin(most), f.y / side * Math.sin(most) + 0.14, -Math.cos(most)));
  }

  // How fast the racket comes closer or goes away. The size of a hand trembles too much for two pictures, so this is the
  // slope through the last tenth of a second.
  let depths = [];
  function depthSpeed(t, away) {
    depths = [...depths.filter((d) => t - d.t < 0.11 && d.t < t), { t, away }];
    if (depths.length < 3) return 0;
    const [mt, ma] = ['t', 'away'].map((k) => depths.reduce((s, d) => s + d[k], 0) / depths.length);
    const speed = depths.reduce((s, d) => s + (d.t - mt) * (d.away - ma), 0) / depths.reduce((s, d) => s + (d.t - mt) ** 2, 0);
    return Math.abs(speed) < 0.5 ? 0 : speed; // a hand held still must not serve
  }

  // One look at your racket: place in the picture, metres per picture unit, distance to the camera, normal, time in s.
  function feed({ point, metre, away, normal, sure, t }) {
    usual += (away - usual) * (usual ? 0.004 : 1);
    if (Math.abs(away - usual) > 0.35) usual = near = away;
    near += (away - near) * (near ? 0.5 : 1);
    const p = under(point, PLACE + clamp((near - usual) * 0.8, -0.35, 0.3));
    const dt = last ? t - last.t : 0;
    const known = dt > 0.005 && dt < 0.12;
    const over = (now, before, was) => (known ? (now - before) / dt * 0.75 + was * 0.25 : 0);
    const real = {
      x: over(point.x, last?.point.x, last?.real.x / metre || 0) * metre,
      y: over(-point.y, -last?.point.y, last?.real.y / metre || 0) * metre,
      z: clamp(depthSpeed(t, away), -2.5, 2.5),
    };
    const v = known ? vec((p.x - last.p.x) / dt, (p.y - last.p.y) / dt, (p.z - last.p.z) / dt) : vec();
    let forward = -real.z;
    if (forward > -0.5) forward = Math.max(forward, Math.hypot(real.x, real.y) * gain.forward);
    const sample = { t, p, v, hit: vec(real.x * 1.05, real.y * 1.35, -forward * 1.4), n: soften(normal), sure };
    game.path.add(sample);
    last = { t, p, point, away, real };
  }

  function fromHand(hand, when) {
    const points = hand.raw;
    const c = centreOf(points);
    const palm = palmOf(points);
    const { world } = hand;
    let normal = vec(0, 0, -1);
    if (world) {
      const [a, b] = [5, 17].map((i) => ({ x: world[i].x - world[0].x, y: world[i].y - world[0].y, z: world[i].z - world[0].z }));
      // The picture is mirrored and its y points down.
      normal = unit(vec(-(a.y * b.z - a.z * b.y), -(a.z * b.x - a.x * b.z), a.x * b.y - a.y * b.x));
    }
    return { point: { x: c.x + offset.x, y: c.y + offset.y }, hand: c, metre: PALM / palm, away: offset.far * PALM * 0.9 * Math.max(kit.width, kit.height) / palm, normal, sure: 1, t: when / 1000 };
  }

  function track(hands, t, when) {
    const seen = hands.filter((h) => h.seen === t);
    const hand = seen.find((h) => h.id === handId) ?? seen.sort((a, b) => b.palm - a.palm)[0];
    if (hand) handId = hand.id;
    if (racket === 'easy') return undefined;
    const found = hand ? fromHand(hand, when) : null;
    if (racket === 'marker' && reader) return settle(when, { hand: found });
    if (found) feed(found);
    return undefined;
  }

  // The marker is read in its own worker. For every picture the marker wins; if a swing hides it, the hand carries on.
  let reader = null;
  let reading = false;
  function startReader() {
    if (reader) return;
    const home = new URL(kit.FILES || './', location.href).href;
    const code = `importScripts(${['vendor/js-aruco2/cv.js', 'vendor/js-aruco2/aruco.js', 'markers.js'].map((f) => JSON.stringify(home + f))});
      const reader = AirMarkers.createReader(AR);
      const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
      onmessage = ({ data: { picture, when, near } }) => {
        const { width: w, height: h } = picture;
        if (pen.canvas.width !== w || pen.canvas.height !== h) Object.assign(pen.canvas, { width: w, height: h });
        pen.drawImage(picture, 0, 0);
        picture.close();
        const x = near ? Math.max(0, Math.floor(near.x - near.r)) : 0, y = near ? Math.max(0, Math.floor(near.y - near.r)) : 0;
        const r = near ? Math.min(w, Math.ceil(near.x + near.r)) : w, b = near ? Math.min(h, Math.ceil(near.y + near.r)) : h;
        const markers = r - x > 40 && b - y > 40 ? reader.read(pen.getImageData(x, y, r - x, b - y), when, x, y) : [];
        postMessage({ when, pose: AirMarkers.poseOf(markers, w, h), w, h });
      };`;
    reader = new Worker(URL.createObjectURL(new Blob([code], { type: 'text/javascript' })));
    reader.onmessage = ({ data: { when, pose, w, h } }) => {
      reading = false;
      if (!pose) return settle(when, { marker: null });
      const { x, y, w: bw, h: bh } = kit.cover();
      const tilt = steady(pose.normal, when);
      const point = { x: x + (1 - pose.x / w) * bw, y: y + pose.y / h * bh };
      lastMarker = { x: pose.x, y: pose.y, r: pose.scale * 190, when };
      return settle(when, { marker: { point, metre: 0.001 / (pose.scale * bw / w), away: pose.away, normal: vec(-tilt.x, -tilt.y, tilt.z), sure: 1, t: when / 1000 } });
    };
    reader.onerror = (e) => {
      console.error(e.message);
      reader.terminate();
      reader = null;
      reading = false;
      waiting.clear();
      kit.tell('The marker reader did not load, so your hand is the racket.', true);
    };
  }
  const steady = AirMarkers.createSteady();
  let lastMarker = null;
  let picture = 0;
  async function taken(when) {
    if (racket !== 'marker' || !reader) return;
    if (reading) return settle(when, { marker: null });
    reading = true;
    try {
      const whole = await createImageBitmap(kit.video);
      // Around the last place most of the time, everywhere now and then or when it is lost.
      const near = lastMarker && when - lastMarker.when < 250 && ++picture % 20 ? lastMarker : null;
      reader.postMessage({ picture: whole, when, near }, [whole]);
    } catch { reading = false; settle(when, { marker: null }); }
    return undefined;
  }
  function settle(when, part_) {
    const both = { ...waiting.get(when), ...part_ };
    waiting.set(when, both);
    if (both.hand === undefined || both.marker === undefined) return;
    for (const t of waiting.keys()) if (t <= when) waiting.delete(t);
    const { hand, marker } = both;
    if (marker && hand) {
      offset.x += (marker.point.x - hand.hand.x - offset.x) * 0.3;
      offset.y += (marker.point.y - hand.hand.y - offset.y) * 0.3;
      offset.far *= (marker.away / hand.away) ** 0.3;
    }
    if (marker ?? hand) feed(marker ?? hand);
  }

  const PULL = { much: 0.4, some: 0.25, none: 0.1 }; // m to the side
  function meet(p) {
    const { ball, rally, phase, speed: pace } = game;
    if (phase !== 'live' || rally.hitter > 0 || ball.v.z <= 0) return p;
    const f = P.ballAt(ball.p, ball.v, ball.w);
    let s = 0;
    for (; f.p.z < PLACE && s < 0.6; s += 1 / 120) P.step(f, 1 / 120);
    if (f.p.z < PLACE) return p;
    const share = clamp(1 - (s / pace - 0.05) / 0.35, 0, 1);
    const side = PULL[Object.keys(PULL).find((k) => P.HELP[k] === game.help)];
    return vec(p.x + clamp(f.p.x - p.x, -side, side) * share, p.y + (f.p.y - p.y) * share, p.z);
  }

  // A mouse has no depth, and the camera sees that of a hand badly: the racket swings by itself, faster when you move faster, and sends the ball where you move.
  function feedMouse(now) {
    if (kit.camera && racket !== 'easy') return;
    if (kit.camera) {
      const hand = kit.air.hands.find((h) => h.id === handId && !h.lost);
      if (hand) mouse = centreOf(hand.points);
    }
    if (!mouse) return;
    const t = now / 1000;
    const p = under(mouse, PLACE);
    const dt = last ? t - last.t : 0;
    const v = dt > 0.004 && dt < 0.2 ? vec((p.x - last.p.x) / dt, (p.y - last.p.y) / dt, 0) : vec();
    const s = Math.exp(-dt / 0.05);
    // The last stretch to the ball is done for you, more of it with more help: a camera is too slow to be exact.
    const place = kit.camera ? meet(p) : p;
    const real = last?.real ? { x: v.x + (last.real.x - v.x) * s, y: v.y + (last.real.y - v.y) * s } : { x: 0, y: 0 };
    const n = unit(vec(clamp(real.x * 0.09 - p.x * 0.22, -0.4, 0.4), 0.13, -1));
    game.path.add({ t, p: place, v, hit: vec(clamp(real.x * 0.5, -1.6, 1.6), clamp(0.4 + real.y * 0.45, -1.4, 2.2), -(1.55 + Math.min(1.3, Math.hypot(real.x, real.y) * 0.22))), n, sure: 1 });
    last = { t, p, real, point: mouse, away: usual };
  }

  // --- What happens ----------------------------------------------------------------------------

  const CLICKS = { racket: 4, table: 4, floor: 2, net: 1, smash: 1 };
  let clicks = null;
  async function loadClicks() {
    const { audio } = kit;
    if (clicks || !audio) return;
    clicks = {};
    for (const [name, count] of Object.entries(CLICKS)) {
      clicks[name] = [];
      for (let i = 0; i < count; i++) {
        const file = `${name}${{ racket: [1, 3, 5, 7], table: [1, 3, 5, 7], floor: [1, 2] }[name]?.[i] ?? 1}`;
        fetch(`${kit.FILES}clicks/${file}.m4a`).then((r) => { if (!r.ok) throw new Error(`${r.status} for ${file}`); return r.arrayBuffer(); })
          .then((b) => audio.ctx.decodeAudioData(b)).then((b) => clicks[name].push(b)).catch((e) => console.warn(e.message));
      }
    }
  }
  function click(name, { p, speed = 3 }) {
    const { audio } = kit;
    const list = clicks?.[name];
    if (!list?.length || audio.ctx.state !== 'running') return;
    const { ctx, input } = audio;
    const source = new AudioBufferSourceNode(ctx, { buffer: list[Math.floor(Math.random() * list.length)], playbackRate: 0.96 + Math.random() * 0.08 });
    const far = 1 / (1 + 0.28 * Math.max(0, 1.6 - p.z));
    source.connect(new GainNode(ctx, { gain: clamp(0.2 + speed * 0.11, 0.1, 1.1) * far })).connect(new StereoPannerNode(ctx, { pan: clamp(p.x, -1, 1) * 0.7 })).connect(input);
    source.start();
  }

  let flash = null; // { p, at } of the last touch
  let label = null; // { text, at }: speed and spin of your last shot
  let trail = [];
  let film = []; // the last seconds, for the replay
  let replay = null;
  const LEVEL_NAMES = ['Easy', 'Medium', 'Hard'];

  // Every hit in a rally is the next note of the scale, up and down again.
  function note(p, speed) {
    const i = (game.hits - 1) % 28;
    kit.play(kit.step(6 + (i < 15 ? i : 28 - i)), screen(p), clamp(speed / 14, 0.25, 0.9));
  }

  function emit(type, data) {
    const now = performance.now();
    switch (type) {
      case 'your serve':
        kit.tell(racket === 'easy' && kit.camera ? 'Your serve. Pinch, or hold still for a moment.' : kit.camera ? 'Your serve. Hold your hand still, then hit the ball as it comes down.' : 'Your serve. Click, or hold still for a moment.', true);
        break;
      case 'bounce': click('table', data); break;
      case 'floor': click('floor', data); break;
      case 'net': case 'cord': click('net', data); break;
      case 'rival hit': click('racket', data); note(data.p, data.speed); break;
      case 'hit':
        click(data.speed > 11 ? 'smash' : 'racket', data);
        note(data.p, data.speed);
        flash = { p: data.p, at: now };
        if (game.hits > 1) kit.understood();
        break;
      case 'your shot': {
        const turns = Math.round(Math.abs(data.spin) / TAU);
        label = { text: `${Math.round(data.speed * 3.6)} km/h${turns >= 8 ? `, ${data.spin > 0 ? 'topspin' : 'backspin'}` : ''}`, at: now };
        break;
      }
      case 'point': {
        if (data.winner > 0) { cheer = 1; [0, 2, 4].forEach((k, i) => kit.play(kit.step(13 + k), { x: kit.width / 2, y: 0 }, 0.4, i * 0.08)); }
        if (data.winner < 0) [9, 7].forEach((k, i) => kit.play(kit.step(k), { x: kit.width / 2, y: 0 }, 0.25, i * 0.14));
        kit.tell(data.why, true);
        if (data.hits >= 6 && !kit.calm.matches) replay = { frames: film.slice(-150), at: -0.7 };
        break;
      }
      case 'over':
        cheer = data.winner > 0 ? 1 : 0;
        kit.tell(`${data.winner > 0 ? 'You win' : 'Your rival wins'}, ${game.score.you} to ${game.score.rival}. Longest rally ${game.best} hits. Press New game to play again.`);
        break;
      default:
    }
  }

  // --- One picture -------------------------------------------------------------------------------

  const eye = new THREE.PerspectiveCamera(44, 16 / 9, 0.05, 40); // the camera at rest
  let shapeKey = '';
  function resize() {
    const { width: w, height: h } = kit.stage;
    const above = Math.round(h * kit.floor / kit.height);
    const key = `${w} ${h} ${above}`;
    if (key === shapeKey) return;
    shapeKey = key;
    renderer.setSize(w, h, false);
    for (const c of [camera, eye]) {
      c.aspect = w / above;
      // An upright phone sees less to the sides, so it stands further back.
      const wide = Math.max(1, 1.25 / c.aspect);
      c.fov = clamp(44 * Math.sqrt(wide), 44, 68);
      c.position.set(0, 1.62 + 0.28 * (wide - 1), 3.35 + 0.55 * (wide - 1));
      c.lookAt(0, 0.86, -0.35);
      c.setViewOffset(w, above, 0, 0, w, h);
      c.updateMatrixWorld();
    }
    // `under` works in the part above the bar.
    eye.clearViewOffset();
    eye.updateProjectionMatrix();
  }

  const spot = new THREE.Vector3();
  function screen(p) {
    spot.set(p.x, p.y, p.z).project(camera);
    return { x: (spot.x + 1) / 2 * kit.width, y: (1 - spot.y) / 2 * kit.height, near: camera.position.distanceTo(ray.set(p.x, p.y, p.z)) };
  }

  const [zAxis, yAxis, xAxis, basis] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Matrix4()];
  function hold(object, p, n, lean = 0) {
    zAxis.set(n.x, n.y, n.z).normalize();
    xAxis.set(Math.cos(lean), Math.sin(lean), 0).cross(zAxis).cross(zAxis).negate().normalize();
    yAxis.crossVectors(zAxis, xAxis).normalize();
    if (yAxis.y < 0) { yAxis.negate(); xAxis.negate(); }
    object.position.set(p.x, p.y, p.z);
    object.quaternion.setFromRotationMatrix(basis.makeBasis(xAxis, yAxis, zAxis));
  }

  function place({ ball: at, me, rival, visible }) {
    ball.visible = visible;
    ball.position.set(at.x, at.y, at.z);
    mine.visible = Boolean(me);
    if (me) hold(mine, me.p, vec(-me.n.x, -me.n.y, -me.n.z), -me.p.x * 0.35);
    hold(theirs, rival.p, rival.n, rival.p.x * 0.3);
    figure.position.set(rival.p.x * 0.8 - 0.24, 0, Math.min(rival.p.z - 0.34, -1.85));
    head.rotation.y = clamp(at.x - figure.position.x, -0.6, 0.6);
    const [sx, sy, sz] = [figure.position.x + 0.19, 1.4, figure.position.z];
    const hand = vec(rival.p.x, rival.p.y - 0.15, rival.p.z);
    const long = Math.hypot(hand.x - sx, hand.y - sy, hand.z - sz);
    arm.position.set((sx + hand.x) / 2, (sy + hand.y) / 2, (sz + hand.z) / 2);
    arm.scale.set(1, long, 1);
    arm.quaternion.setFromUnitVectors(yAxis.set(0, 1, 0), xAxis.set((hand.x - sx) / long, (hand.y - sy) / long, (hand.z - sz) / long));
  }

  function draw(g, now, dt) {
    resize();
    loadClicks();
    let shown;
    if (replay) {
      replay.at += dt / 1000 * 0.45;
      const i = Math.floor(Math.max(0, replay.at) * 60);
      if (i >= replay.frames.length) replay = null;
      else shown = replay.at < 0 ? film.at(-1) : replay.frames[i];
    }
    if (!shown) {
      feedMouse(now);
      game.latency = kit.camera && racket !== 'easy' ? 0.05 : 0.01;
      if (!paused) game.advance(now / 1000);
      const pose = game.pose();
      shown = { ball: game.shown(), me: pose && { p: pose.p, n: pose.n }, rival: { p: game.rival.p, n: game.rival.n }, visible: game.visible };
      film.push(shown);
      if (film.length > 240) film.shift();
    }
    place(shown);

    const side = replay && replay.at >= 0;
    if (side) {
      const turn = 0.5 + 0.3 * replay.at;
      camera.position.set(Math.cos(turn) * 3.6, 1.55, Math.sin(turn) * 2.6);
      camera.lookAt(0, 0.95, 0);
    } else {
      camera.position.copy(eye.position);
      const lean = shown.me && !kit.calm.matches ? shown.me.p.x * 0.16 : 0;
      camera.position.x += lean;
      camera.quaternion.copy(eye.quaternion);
    }
    camera.updateMatrixWorld();

    const spotAt = !side && game.help !== P.HELP.none ? game.landing() : null;
    landing.visible = Boolean(spotAt);
    if (spotAt) {
      landing.position.set(spotAt.x, P.TABLE_Y + 0.004, spotAt.z);
      landing.scale.setScalar(0.06 + (kit.calm.matches ? 0 : 0.012 * Math.sin(now * 0.02)));
    }
    if (cheer > 0.01) { moveCrowd(now); cheer *= Math.exp(-dt / 900); }
    lamp.castShadow = !kit.slow;
    renderer.render(scene, camera);
    g.drawImage(renderer.domElement, 0, 0, kit.width, kit.height);

    drawTrail(g, shown);
    if (flash && now - flash.at < 260 && !side) {
      const k = (now - flash.at) / 260;
      const at = screen(flash.p);
      g.strokeStyle = '#fff';
      g.globalAlpha = 1 - k;
      g.lineWidth = 5 * (1 - k) + 1;
      g.beginPath();
      g.arc(at.x, at.y, 14 + 46 * k, 0, 7);
      g.stroke();
      g.globalAlpha = 1;
    }
    if (game.phase === 'hold' && game.visible) {
      const at = screen(game.ball.p);
      g.strokeStyle = '#ffd866';
      g.lineWidth = 4;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(at.x, at.y, 22, -Math.PI / 2, -Math.PI / 2 + TAU * game.hold);
      g.stroke();
    }
    drawScore(g, now, side);
    const view = kit.inset(g);
    if (view && racket === 'marker') {
      const found = lastMarker && now - lastMarker.when < 400;
      write(g, found ? 'racket seen' : 'hand', view.x + view.w / 2, view.y + view.h - 10, 15);
    }
  }

  function drawTrail(g, shown) {
    if (!shown.visible) { trail = []; return; }
    trail.push(screen(shown.ball));
    if (trail.length > 13) trail.shift();
    if (kit.calm.matches) return;
    g.strokeStyle = '#fff';
    g.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const [a, b] = [trail[i - 1], trail[i]];
      if (Math.hypot(a.x - b.x, a.y - b.y) > 260) continue;
      g.globalAlpha = 0.42 * (i / trail.length) ** 1.6;
      g.lineWidth = 34 / b.near * (i / trail.length);
      g.beginPath();
      g.moveTo(a.x, a.y);
      g.lineTo(b.x, b.y);
      g.stroke();
    }
    g.globalAlpha = 1;
  }

  function write(g, text, x, y, size) {
    g.font = kit.look.font.replace(/\d+px/, `${size}px`);
    g.textAlign = 'center';
    g.lineJoin = 'round';
    g.lineWidth = size * 0.2;
    g.strokeStyle = kit.look.edge;
    g.strokeText(text, x, y);
    g.fillStyle = kit.look.ink;
    g.fillText(text, x, y);
  }

  function drawScore(g, now, side) {
    const { score } = game;
    const small = kit.width < 700;
    const size = small ? 54 : 46;
    const [x, y] = [kit.width / 2, kit.top + size * 0.95];
    write(g, `${score.you} : ${score.rival}`, x, y, size);
    if (score.server()) {
      g.fillStyle = '#ffd866';
      g.beginPath();
      g.arc(x + (score.server() > 0 ? -1 : 1) * size * 1.55, y - size * 0.34, size * 0.11, 0, 7);
      g.fill();
    }
    if (side) write(g, 'replay', x, y + size * 0.75, size * 0.46);
    else if (paused) write(g, 'paused', x, y + size * 0.75, size * 0.46);
    else if (label && now - label.at < 1300) write(g, label.text, x, y + size * 0.75, size * 0.46);
    else if (game.hits >= 3 && game.phase === 'live') write(g, `rally ${game.hits}`, x, y + size * 0.75, size * 0.46);
  }

  // --- Buttons ----------------------------------------------------------------------------------------

  let pauseButton = null;
  let sheet = null;
  function pause(on = !paused) {
    paused = on;
    if (pauseButton) pauseButton.ariaPressed = String(paused);
  }
  function newGame() {
    pause(false);
    replay = null;
    film = [];
    game.start(1);
    kit.tell(hint(), true);
  }
  const hint = () => (kit.camera
    ? { easy: 'Move your hand: the racket follows and swings by itself. Move into the ball to steer it.', marker: 'Hold the printed racket up to the camera.', hand: 'Your open hand is the racket. Hold it up, palm to the camera, and swing.' }[racket]
    : 'Your mouse or finger is the racket. It swings by itself when the ball comes; move into the ball to steer it.');

  return {
    opaque: true,
    ownHands: true,
    get zoom() { return racket === 'easy' ? 1.5 : 1; },
    start() {
      game ??= P.createMatch({ emit });
      kit.choice('Rival', 'rival', Object.fromEntries(LEVEL_NAMES.map((n, i) => [i, n])), (v) => { game.rival.level = P.LEVELS[v]; });
      kit.choice('Aim help', 'help', { much: 'Much', some: 'Some', none: 'None' }, (v) => { game.help = P.HELP[v]; gain = GAINS[v]; });
      sheet = null;
      kit.choice('Racket', 'racket 4', { easy: 'Easy', hand: 'Real swing', marker: 'Printed' }, (v) => {
        racket = v;
        mouse = last = null;
        if (game.phase !== 'idle') kit.tell(hint(), true);
        offset = { x: 0, y: 0, far: 1 };
        waiting.clear();
        if (v === 'marker') startReader();
        if (sheet) sheet.hidden = v !== 'marker';
      });
      sheet = kit.button('Print it', () => open(`${kit.FILES}print/markers.pdf`, '_blank', 'noopener'), { hidden: racket !== 'marker' });
      pauseButton = kit.button('Pause', () => pause(), { ariaPressed: 'false' });
      kit.button('New game', newGame);
      mouse = last = null;
      usual = near = 0;
      restyle();
      newGame();
    },
    stop() {
      game.stop();
      replay = null;
      pauseButton = null;
      reader?.terminate();
      reader = null;
      reading = false;
    },
    // The printed racket is read from the same pictures as the tracker's answers, and they have to stay together.
    get plain() { return racket === 'marker'; },
    hint, restyle, track, taken, draw,
    pointer(type, p, e) {
      if (type === 'down' && replay) replay = null;
      if (type === 'down') game.serveNow();
      if (e.hand) return; // the middle of the hand steers, not the fingers
      if (type === 'up' && !matchMedia('(pointer: fine)').matches) return;
      mouse = p;
    },
    key(name) {
      if (name === 'p' || name === ' ') { pause(); return true; }
      return false;
    },
    get state() { return { game, racket, lastMarker, paused, replay }; },
  };
};
