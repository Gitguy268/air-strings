// Tree: a real 3D Christmas tree, drawn with letters. You bring its parts to their place and then conduct it.
AirModes.tree = async (kit) => {
  'use strict';
  const THREE = await kit.three();
  const { centreOf, isFist, isOpen, isHeart, createHold, createTurning, createBeat } = AirGestures;
  const { noteOf } = AirStrings;
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const TAU = Math.PI * 2;

  // --- The scene -----------------------------------------------------------------------

  const renderer = new THREE.WebGLRenderer({ antialias: false, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, 16 / 9, 0.1, 60);
  const world = new THREE.Group(); // what turns when you drag
  scene.add(world);
  scene.add(new THREE.HemisphereLight('#9fc4ff', '#1b2536', 0.75));
  const moon = new THREE.DirectionalLight('#dfeaff', 2.1);
  moon.position.set(-4, 7, 6);
  const lamp = new THREE.PointLight('#ffb765', 0, 14, 1.6);
  lamp.position.set(0, 2.4, 1.8);
  const starLight = new THREE.PointLight('#ffe28a', 0, 9, 1.4);
  scene.add(moon, lamp, starLight);

  const random = ((seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646)(42);
  const solid = (color, more = {}) => new THREE.MeshLambertMaterial({ color, flatShading: true, ...more });
  const part = (shape, material, [x, y, z] = [0, 0, 0], [a, b, c] = [0, 0, 0], [w, h, d] = [1, 1, 1]) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.position.set(x, y, z);
    mesh.rotation.set(a, b, c);
    mesh.scale.set(w, h, d);
    return mesh;
  };
  const box = new THREE.BoxGeometry(1, 1, 1);
  const ball = new THREE.IcosahedronGeometry(1, 2);
  const rod = new THREE.CylinderGeometry(1, 1, 1, 7);
  const cone = new THREE.ConeGeometry(1, 1, 5);
  const put = new THREE.Object3D();
  const HEIGHT = 4.3;
  const FOOT = 0.55;

  const ground = new THREE.CircleGeometry(4.6, 64);
  ground.rotateX(-Math.PI / 2);
  for (let i = 0, p = ground.attributes.position; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    p.setY(i, 0.07 * Math.sin(x * 1.7) * Math.cos(z * 1.3));
  }
  ground.computeVertexNormals();
  const floor = part(ground, solid('#5a3d28', { flatShading: false }));
  const ring = part(new THREE.TorusGeometry(4.6, 0.05, 6, 90), solid('#c9a063'), [0, 0.02, 0], [Math.PI / 2, 0, 0]);
  world.add(floor, ring);

  const trunk = part(new THREE.CylinderGeometry(0.13, 0.24, 1, 8), solid('#7a4a26'));
  world.add(trunk);

  // Each branch is a small cone that points outwards and hangs a little. Seven tiers give the saw-tooth outline.
  const BRANCHES = 1500;
  const TIERS = 7;
  const widthAt = (u) => {
    const tier = u * TIERS;
    return 1.62 * (1 - u) ** 0.88 * (0.72 + 0.42 * (1 - (tier - Math.floor(tier)))) + 0.05;
  };
  const branches = Array.from({ length: BRANCHES }, (_, i) => {
    const u = 1 - Math.sqrt(1 - (i + 0.5) / BRANCHES * 0.985); // more of them low, where the tree is wide
    return { u, turn: i * 2.399963, deep: 0.62 + 0.38 * random(), size: 0.75 + 0.5 * random(), green: random(), late: random() * 0.18 };
  });
  const needles = new THREE.InstancedMesh(cone, solid('#ffffff'), BRANCHES);
  needles.frustumCulled = false;
  world.add(needles);
  const [dark, bright, white, tone] = ['#07331b', '#2f8f45', '#dfeefa', '#000000'].map((c) => new THREE.Color(c));

  let grown = -1;
  let snowed = -1;
  function growTree(grow, snow) {
    if (Math.abs(grow - grown) < 0.001 && Math.abs(snow - snowed) < 0.01) return;
    grown = grow;
    snowed = snow;
    branches.forEach(({ u, turn, deep, size, green, late }, i) => {
      const k = pop((grow * 1.35 - u - late) / 0.2);
      const r = widthAt(u) * deep * k;
      put.position.set(Math.cos(turn) * r * 0.72, FOOT + u * (HEIGHT - FOOT) - r * 0.1, Math.sin(turn) * r * 0.72);
      put.rotation.set(0, -turn, -Math.PI / 2 - 0.38, 'YXZ');
      const long = (0.32 + 0.5 * (1 - u)) * size * k;
      put.scale.set(0.12 * size * k + 1e-4, long + 1e-4, 0.17 * size * k + 1e-4);
      put.updateMatrix();
      needles.setMatrixAt(i, put.matrix);
      tone.copy(dark).lerp(bright, green * 0.6 + deep * 0.4 - 0.2);
      if (green < snow * 0.42 * deep) tone.lerp(white, 0.8); // snow lies on the outer branches
      needles.setColorAt(i, tone);
    });
    needles.instanceMatrix.needsUpdate = true;
    needles.instanceColor.needsUpdate = true;
  }

  const starShape = new THREE.Shape(Array.from({ length: 10 }, (_, i) => {
    const [a, r] = [Math.PI / 2 + i * Math.PI / 5, i % 2 ? 0.16 : 0.38];
    return new THREE.Vector2(Math.cos(a) * r, Math.sin(a) * r);
  }));
  const star = part(new THREE.ExtrudeGeometry(starShape, { depth: 0.1, bevelSize: 0.03, bevelThickness: 0.05, bevelSegments: 1 }),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 2.3, 0.6) }));
  world.add(star);

  const LIGHTS = 84;
  const BULBS = ['#ff3b2f', '#ffd23f', '#38d06a', '#3fa7ff', '#ff6ad5'].map((c) => new THREE.Color(c));
  const bulbs = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.075, 1), new THREE.MeshBasicMaterial(), LIGHTS);
  bulbs.frustumCulled = false;
  const bulbAt = Array.from({ length: LIGHTS }, (_, i) => {
    const u = 0.93 - 0.9 * (i / LIGHTS) ** 0.82; // from the top down
    const turn = i / LIGHTS * TAU * 6.5;
    const r = widthAt(u) * 0.95 + 0.12;
    return { x: Math.cos(turn) * r, y: FOOT + u * (HEIGHT - FOOT) - 0.12 + 0.05 * Math.sin(i * 1.3), z: Math.sin(turn) * r, i };
  });
  world.add(bulbs);

  const baubles = Array.from({ length: 24 }, (_, i) => {
    const u = 0.04 + 0.8 * (i / 24);
    const turn = i * 2.399963 + 0.4;
    const r = widthAt(u) + 0.03;
    const colour = ['#e2352c', '#f0b429', '#cfd8dc', '#2f7fd6'][i % 4];
    const mesh = part(ball, new THREE.MeshPhongMaterial({ color: colour, shininess: 90, specular: '#ffffff', emissive: colour, emissiveIntensity: 0.4 }));
    world.add(mesh);
    return { mesh, x: Math.cos(turn) * r, y: FOOT + u * (HEIGHT - FOOT) - 0.2, z: Math.sin(turn) * r, step: 8 + Math.round(u * 15), swing: 0, touched: new Set(), hitAt: -Infinity, seen: { x: 0, y: 0, near: false } };
  });

  const presents = [
    [1.5, 1.35, 0.62, '#d8352b', '#ffe08a'], [-1.45, 1.4, 0.7, '#2f7d4c', '#f4f1e6'], [0.45, 1.95, 0.48, '#3a6fd0', '#f4f1e6'],
    [-0.5, 2.05, 0.55, '#f0b429', '#b3261e'], [2.15, 0.35, 0.5, '#8f4fc2', '#ffe08a'], [-2.2, 0.35, 0.46, '#e06a9a', '#ffffff'], [1.05, 2.3, 0.36, '#f4f1e6', '#d8352b'],
  ].map(([x, z, size, colour, ribbon], i) => {
    const gift = new THREE.Group();
    const [paper, band] = [solid(colour), solid(ribbon, { emissive: ribbon, emissiveIntensity: 0.25 })];
    const h = size * (0.7 + 0.25 * (i % 3));
    gift.add(
      part(box, paper, [0, h / 2, 0], [0, 0, 0], [size, h, size]),
      part(box, band, [0, h / 2, 0], [0, 0, 0], [size * 1.02, h * 1.02, size * 0.17]),
      part(box, band, [0, h / 2, 0], [0, 0, 0], [size * 0.17, h * 1.02, size * 1.02]),
      part(ball, band, [size * 0.13, h + size * 0.08, 0], [0, 0, 0.5], [size * 0.18, size * 0.09, size * 0.09]),
      part(ball, band, [-size * 0.13, h + size * 0.08, 0], [0, 0, -0.5], [size * 0.18, size * 0.09, size * 0.09]),
    );
    gift.position.set(x, 0, z);
    gift.rotation.y = i * 1.1;
    world.add(gift);
    return { gift, late: i * 0.09 };
  });

  function makeReindeer(red) {
    const deer = new THREE.Group();
    const [fur, light, horn] = [solid('#a86b3c'), solid('#e2c39a'), solid('#ecdcb8')];
    deer.add(part(ball, fur, [0, 1.02, 0], [0, 0, 0], [0.56, 0.31, 0.27]), part(ball, light, [-0.52, 1.14, 0], [0, 0, 0], [0.11, 0.1, 0.08]));
    const neck = new THREE.Group();
    neck.position.set(0.42, 1.14, 0);
    neck.add(
      part(rod, fur, [0.12, 0.23, 0], [0, 0, -0.5], [0.13, 0.55, 0.12]), part(ball, light, [0.09, 0.1, 0], [0, 0, 0], [0.18, 0.19, 0.16]),
      part(ball, fur, [0.36, 0.53, 0], [0, 0, -0.25], [0.24, 0.15, 0.14]),
      part(ball, red ? new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 0.25, 0.15) }) : solid('#2b1a12'), [0.59, 0.48, 0], [0, 0, 0], [0.065, 0.065, 0.065]),
    );
    for (const side of [-1, 1]) {
      neck.add(
        part(ball, light, [0.2, 0.64, side * 0.17], [side * 0.6, 0, 0], [0.05, 0.04, 0.11]),
        part(rod, horn, [0.2, 0.87, side * 0.15], [side * 0.42, 0, 0.25], [0.03, 0.46, 0.03]),
        part(rod, horn, [0.27, 0.93, side * 0.2], [side * 0.3, 0, -0.95], [0.025, 0.25, 0.025]),
        part(rod, horn, [0.06, 1.03, side * 0.24], [side * 0.3, 0, 1.0], [0.025, 0.24, 0.025]),
        part(rod, horn, [0.18, 1.14, side * 0.27], [side * 0.7, 0, -0.35], [0.022, 0.24, 0.022]),
      );
    }
    deer.add(neck);
    const legs = [[0.36, 0.14], [0.36, -0.14], [-0.36, 0.14], [-0.36, -0.14]].map(([x, z]) => {
      const leg = new THREE.Group();
      leg.position.set(x, 0.92, z);
      leg.add(part(rod, fur, [0, -0.42, 0], [0, 0, 0], [0.055, 0.84, 0.055]), part(rod, solid('#2b1a12'), [0, -0.88, 0], [0, 0, 0], [0.07, 0.09, 0.07]));
      deer.add(leg);
      return leg;
    });
    deer.visible = false;
    world.add(deer);
    return { deer, neck, legs };
  }
  const herd = [
    { ...makeReindeer(true), from: [7.5, 2.1], to: [2.75, 1.5], late: 0 },
    { ...makeReindeer(false), from: [-7.5, 1.6], to: [-2.95, 1.1], late: 0.14 },
  ];

  const FLAKES = 900;
  const flakes = new THREE.BufferGeometry();
  const flakeAt = new Float32Array(FLAKES * 3);
  const flakeWay = Array.from({ length: FLAKES }, (_, i) => {
    flakeAt.set([(random() - 0.5) * 12, random() * 7, (random() - 0.5) * 8], i * 3);
    return { fall: 0.45 + random() * 0.7, sway: random() * TAU };
  });
  flakes.setAttribute('position', new THREE.BufferAttribute(flakeAt, 3));
  const snowfall = new THREE.Points(flakes, new THREE.PointsMaterial({ color: '#ffffff', size: 0.05, transparent: true, opacity: 0 }));
  snowfall.frustumCulled = false;
  scene.add(snowfall);

  const skyAt = new Float32Array(Array.from({ length: 130 }, () => [(random() - 0.5) * 34, 1.5 + random() * 13, -12 - random() * 4]).flat());
  const sky = new THREE.Points(new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(skyAt, 3)), new THREE.PointsMaterial({ color: '#8fa6c9', size: 0.09 }));
  scene.add(sky);

  // --- The next part, waiting beside the tree ---------------------------------------------
  // A small copy that you bring to its place, and a dark one that shows where that is.

  const tokens = {
    floor: () => { const g = new THREE.Group(); g.add(part(new THREE.CylinderGeometry(0.62, 0.62, 0.1, 24), solid('#a8764a'), [0, 0, 0], [0.5, 0, 0]), part(new THREE.TorusGeometry(0.62, 0.05, 6, 40), solid('#e8c07a'), [0, 0.05, 0.02], [Math.PI / 2 + 0.5, 0, 0])); return g; },
    tree: () => { const g = new THREE.Group(); for (const [y, r] of [[-0.25, 0.52], [0.1, 0.4], [0.42, 0.27]]) g.add(part(new THREE.ConeGeometry(1, 1, 12), solid('#3fae5a'), [0, y, 0], [0, 0, 0], [r, 0.55, r])); g.add(part(rod, solid('#8a5a30'), [0, -0.62, 0], [0, 0, 0], [0.09, 0.25, 0.09])); return g; },
    star: () => { const g = new THREE.Group(); const copy = star.clone(); copy.visible = true; copy.position.set(0, 0, 0); copy.scale.setScalar(1.35); g.add(copy); return g; },
    lights: () => { const g = new THREE.Group(); BULBS.forEach((c, i) => { const u = (i - 2) / 2; g.add(part(ball, new THREE.MeshBasicMaterial({ color: c.clone().multiplyScalar(2.4) }), [u * 0.62, 0.3 * u * u - 0.1, 0], [0, 0, 0], [0.13, 0.13, 0.13])); }); return g; },
    presents: () => { const g = new THREE.Group(); const gift = presents[0].gift.clone(); gift.position.set(0, -0.35, 0); gift.visible = true; gift.rotation.set(0.25, 0.6, 0); gift.scale.setScalar(1.35); g.add(gift); return g; },
    reindeer: () => { const g = new THREE.Group(); const deer = herd[0].deer.clone(); deer.visible = true; deer.position.set(0, -0.6, 0); deer.rotation.set(0, 0, 0); deer.scale.setScalar(0.62); g.add(deer); return g; },
    snow: () => { const g = new THREE.Group(); for (const [x, y, r] of [[-0.36, 0, 0.27], [0, 0.12, 0.38], [0.38, 0, 0.29]]) g.add(part(ball, solid('#ffffff', { emissive: '#8899aa' }), [x, y, 0], [0, 0, 0], [r, r * 0.8, r])); return g; },
  };
  const shade = new THREE.MeshBasicMaterial({ color: '#4c6672' });
  // Where each part goes. These places stay put when the tree turns.
  const GOALS = { floor: [0, 0.9, 1.2], tree: [0, 1.6, 1], star: [0, HEIGHT + 0.2, 0], lights: [0, 2.1, 1.5], presents: [0, 0.9, 1.6], reindeer: [-2, 1, 1.2], snow: [0, HEIGHT + 0.5, 0] };
  const token = { id: null, solid: null, shade: null, at: { x: 0, y: 0 }, holder: null };
  const DEPTH = 2.6;
  const REACH = 74;

  const clampTo = (p) => ({ x: Math.min(kit.width - 80, Math.max(80, p.x)), y: Math.min(kit.floor - 80, Math.max(kit.top + 80, p.y)) });
  const home = () => clampTo({ x: kit.width * (kit.width < kit.height ? 0.8 : 0.79), y: kit.floor * (kit.width < kit.height ? 0.34 : 0.52) });
  function goal() {
    spot.set(...GOALS[token.id]).project(camera);
    return clampTo({ x: (spot.x + 1) / 2 * kit.width, y: (1 - spot.y) / 2 * kit.height });
  }
  // Puts an object at a point of the picture, a fixed distance in front of the tree.
  function lay(object, p) {
    spot.set(p.x / kit.width * 2 - 1, 1 - p.y / kit.height * 2, 0.5).unproject(camera).sub(camera.position);
    const k = (DEPTH - camera.position.z) / spot.z;
    object.position.set(camera.position.x + spot.x * k, camera.position.y + spot.y * k, DEPTH);
  }
  function nextToken() {
    for (const o of [token.solid, token.shade]) if (o) scene.remove(o);
    const id = STEPS[current]?.id ?? null;
    Object.assign(token, { id, solid: null, shade: null, holder: null, at: home() });
    if (!id) return;
    token.solid = tokens[id]();
    token.shade = tokens[id]();
    token.shade.traverse((o) => { if (o.isMesh) o.material = shade; });
    scene.add(token.shade, token.solid);
  }
  function moveToken(now, dt) {
    if (!token.id) return;
    if (!token.holder) { const to = home(); const k = 1 - Math.exp(-dt / 130); token.at.x += (to.x - token.at.x) * k; token.at.y += (to.y - token.at.y) * k; }
    const bob = token.holder || kit.calm.matches ? 0 : 7 * Math.sin(now / 420);
    lay(token.solid, { x: token.at.x, y: token.at.y + bob });
    lay(token.shade, goal());
    token.solid.rotation.y = kit.calm.matches ? 0 : 0.35 * Math.sin(now / 900);
  }
  const onToken = (p, reach = 0) => Boolean(token.id) && Math.hypot(p.x - token.at.x, p.y - token.at.y) < REACH + reach * 0.6;
  function targetAt(p, reach) {
    return onToken(p, reach) ? { line: [token.at], r: REACH } : null;
  }

  // --- From picture to letters -----------------------------------------------------------
  // Every letter is measured in six places. Each cell of the picture gets the letter whose six parts look most
  // like its own six, so slopes become / and \, edges stay sharp, and light parts get heavy letters.

  const LETTERS = ' .`\'",:;-_~=+*^!|/\\()[]{}<>?ilrcvxzJLYTUCOQ0XZmwqdbpkhao#%&@$8BMWN';
  const [LW, LH] = [40, 68];
  const TALL = 1.7;
  function letterSheet() {
    const sheet = Object.assign(document.createElement('canvas'), { width: LETTERS.length * LW, height: LH });
    const pen = sheet.getContext('2d', { willReadFrequently: true });
    pen.fillStyle = '#fff';
    pen.font = `600 ${LH * 0.86}px ui-monospace, Menlo, Consolas, "DejaVu Sans Mono", monospace`;
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    [...LETTERS].forEach((c, i) => pen.fillText(c, (i + 0.5) * LW, LH * 0.53));
    const { data, width } = pen.getImageData(0, 0, sheet.width, LH);
    const parts = new Float32Array(LETTERS.length * 2 * 4);
    let most = 0;
    for (let i = 0; i < LETTERS.length; i++) {
      for (let k = 0; k < 6; k++) {
        let sum = 0;
        const [x0, y0, w, h] = [i * LW + (k % 2) * LW / 2, Math.floor(Math.floor(k / 2) * LH / 3), LW / 2, Math.floor(LH / 3)];
        for (let y = y0; y < y0 + h; y++) for (let x = x0; x < x0 + w; x++) sum += data[(y * width + x) * 4 + 3];
        const share = sum / (w * h * 255);
        most = Math.max(most, share);
        parts[(k < 4 ? i * 4 + k : (LETTERS.length + i) * 4 + k - 4)] = share;
      }
    }
    for (let i = 0; i < parts.length; i++) parts[i] /= most;
    return { sheet, parts };
  }
  const { sheet, parts } = letterSheet();
  const letters = new THREE.CanvasTexture(sheet);
  letters.minFilter = THREE.LinearMipmapLinearFilter;
  letters.flipY = false;
  const partsMap = new THREE.DataTexture(parts, LETTERS.length, 2, THREE.RGBAFormat, THREE.FloatType);
  partsMap.needsUpdate = true;

  const picture = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, samples: 4 });
  const cells = new THREE.WebGLRenderTarget(4, 4, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false });
  const sheetOver = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  sheetOver.frustumCulled = false;
  const flatScene = new THREE.Scene().add(sheetOver);
  const flatCamera = new THREE.Camera();
  const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({
    uniforms, fragmentShader, depthTest: false, depthWrite: false, glslVersion: THREE.GLSL3, toneMapped: false,
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0., 1.); }',
  });
  const style = { page: { value: [0, 0, 0] }, ink: { value: [1, 1, 1] }, tint: { value: 0 }, paper: { value: false } };

  const choose = pass({ picture: { value: picture.texture }, partsMap: { value: partsMap }, grid: { value: new THREE.Vector2() }, ...style }, `
    uniform sampler2D picture, partsMap;
    uniform vec2 grid;
    uniform bool paper;
    out vec4 result;
    vec3 tone(vec3 c) { c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); return pow(clamp(c, 0., 1.), vec3(1. / 2.2)); }
    void main() {
      vec2 cell = floor(gl_FragCoord.xy);
      float v[6];
      float top = 0.;
      vec4 mean = vec4(0);
      for (int k = 0; k < 6; k++) {
        vec4 c = textureLod(picture, (cell + vec2((float(k % 2) + .5) / 2., 1. - (float(k / 2) + .5) / 3.)) / grid, 1.);
        vec3 t = tone(c.rgb / max(c.a, .001)) * min(c.a, 1.);
        float l = dot(t, vec3(.299, .587, .114));
        v[k] = paper ? c.a * (1. - .72 * l * l) : min(1., pow(l, 1.05) * 1.12);
        top = max(top, v[k]);
        float weight = min(c.a, 1.) * (paper ? 1. : .02 + pow(max(c.r, max(c.g, c.b)), 2.));
        mean += vec4(t / max(min(c.a, 1.), .001), 1) * weight; // a lamp gives its colour to the whole cell
      }
      // Pushing the parts of a cell away from its brightest one keeps outlines crisp.
      for (int k = 0; k < 6; k++) v[k] = top > .001 ? pow(v[k] / top, paper ? 1.2 : 1.6) * top : 0.;
      float best = 1e9, which = 0.;
      for (int i = 0; i < ${LETTERS.length}; i++) {
        vec4 a = texelFetch(partsMap, ivec2(i, 0), 0), b = texelFetch(partsMap, ivec2(i, 1), 0);
        vec4 d = vec4(v[0], v[1], v[2], v[3]) - a;
        vec2 e = vec2(v[4], v[5]) - b.xy;
        float off = dot(d, d) + dot(e, e);
        if (off < best) { best = off; which = float(i); }
      }
      result = vec4(mean.rgb / max(mean.a, .001), which / 255.);
    }`);

  const print = pass({ picture: { value: picture.texture }, cells: { value: cells.texture }, letters: { value: letters }, grid: { value: new THREE.Vector2() }, pixels: { value: new THREE.Vector2() }, ...style }, `
    uniform sampler2D picture, cells, letters;
    uniform vec2 grid, pixels;
    uniform vec3 page, ink;
    uniform float tint;
    uniform bool paper;
    out vec4 result;
    void main() {
      vec2 at = gl_FragCoord.xy / pixels * grid;
      vec4 cell = texelFetch(cells, ivec2(at), 0);
      vec2 within = fract(at);
      float which = floor(cell.a * 255. + .5);
      vec2 slope = vec2(1. / ${LETTERS.length}., 1.) * grid / pixels;
      float on = textureGrad(letters, vec2((which + clamp(within.x, .02, .98)) / ${LETTERS.length}., 1. - within.y), vec2(slope.x, 0), vec2(0, slope.y)).a;
      float l = dot(cell.rgb, vec3(.299, .587, .114));
      vec3 lively = cell.rgb / max(.38, max(cell.r, max(cell.g, cell.b)));
      if (paper) { result = vec4(mix(page, mix(ink, lively * .5, tint), on), 1); return; }
      vec3 colour = mix(ink * (.3 + .9 * l), lively, tint);
      // Lamps light up the air around them.
      vec3 glow = textureLod(picture, at / grid, 4.5).rgb * .1 + textureLod(picture, at / grid, 6.).rgb * .08;
      glow = mix(ink * dot(glow, vec3(.3, .5, .2)), glow, tint);
      result = vec4(page + min(glow, vec3(.35)) + colour * on * (.55 + .6 * l), 1);
    }`);

  // How each look prints: background, ink, how much of the real colours is left, and dark letters on light paper.
  const PRINTS = {
    real: ['#0b1f1d', '#eef2ee', 1, false], songbook: ['#e2e6da', '#202b57', 0.4, true],
    hifi: ['#15181a', '#f0a53a', 0.12, false], video: ['#0d1a33', '#ffffff', 1, false],
  };
  function restyle() {
    const [page, ink, tint, paper] = PRINTS[kit.lookName];
    Object.assign(style.page, { value: rgb(page) });
    Object.assign(style.ink, { value: rgb(ink) });
    style.tint.value = tint;
    style.paper.value = paper;
    sky.visible = !paper;
  }

  let small = false;
  function resize() {
    const { width: w, height: h } = kit.stage;
    const across = Math.round(Math.max(kit.width, 620) / 6.6);
    const down = Math.round(across * h / w / TALL);
    if (renderer.domElement.width === w && renderer.domElement.height === h && choose.uniforms.grid.value.x === across) return;
    renderer.setSize(w, h, false);
    picture.setSize(across * 4, down * 6);
    cells.setSize(across, down);
    for (const p of [choose, print]) p.uniforms.grid.value.set(across, down);
    print.uniforms.pixels.value.set(w, h);
    // The bar covers the bottom, so the view is made for the part above it.
    const above = Math.round(h * kit.floor / kit.height);
    camera.aspect = w / above;
    camera.setViewOffset(w, above, 0, 0, w, h);
    small = camera.aspect < 1;
    // Keep the tree and both reindeer in view, also on an upright phone.
    const half = Math.tan(camera.fov * Math.PI / 360);
    const far = Math.max(3.2 / half, (small ? 2.7 : 4) / (half * camera.aspect));
    camera.position.set(0, 2.5 + far * 0.09, far);
    camera.lookAt(0, small ? 2.1 : 2.25, 0);
    camera.updateProjectionMatrix();
  }

  // --- Building it, step by step --------------------------------------------------------

  const STEPS = [
    { id: 'floor', name: 'Floor', gesture: 'hold up one open hand' },
    { id: 'tree', name: 'Tree', gesture: 'draw circles with your index finger' },
    { id: 'star', name: 'Star', gesture: 'pinch at the top of the tree' },
    { id: 'lights', name: 'Lights', gesture: 'draw circles again' },
    { id: 'presents', name: 'Presents', gesture: 'hold up two open hands' },
    { id: 'reindeer', name: 'Reindeer', gesture: 'make a heart with both hands' },
    { id: 'snow', name: 'Snow', gesture: 'make a fist, then open it' },
  ];
  const TURNS = 3;
  const want = {}; // how far each step should be, 0 to 1
  const level = {}; // how far it is on the screen
  let current = 0;
  let nextButton = null;
  let holds;
  let progress = null; // { point, share } for the ring around a hand
  let tips = new Map();
  let turn = 0;
  let turnTo = 0;
  let finishedAt = 0;
  const pop = (x) => { const k = Math.min(1, Math.max(0, x)); return kit.calm.matches ? k : k <= 0 ? 0 : 1 + 2.1 * (k - 1) ** 3 + 1.1 * (k - 1) ** 2; };

  function reset() {
    for (const { id } of STEPS) want[id] = level[id] = 0;
    current = 0;
    grown = -1;
    holds = { open: createHold(600), two: createHold(500), heart: createHold(450), fist: createHold(300) };
    tips = new Map();
    Object.assign(song, { at: 0, playing: false, last: -Infinity });
    finishedAt = 0;
    progress = null;
    nextToken();
    describe();
  }
  function describe() {
    if (nextButton) nextButton.textContent = current < STEPS.length ? `Next: ${STEPS[current].name.toLowerCase()}` : 'Start again';
  }
  function hint() {
    if (current === STEPS.length) return kit.camera ? 'Now conduct: pinch on every beat, or beat time with one hand, and Jingle Bells follows you.' : 'Tap the picture or press the space bar on every beat to play Jingle Bells.';
    const { name, gesture } = STEPS[current];
    return `${name}: ${kit.camera ? 'pinch it and bring it' : 'drag it'} to the dark shape.${kit.camera && kit.shortcuts ? ` Or ${gesture}.` : ''}`;
  }

  function complete(at = { x: kit.width / 2, y: kit.height / 2 }) {
    want[STEPS[current].id] = 1;
    current++;
    [0, 2, 4].forEach((k, i) => kit.play(kit.step(9 + current + k), at, 0.5, i * 0.09));
    progress = null;
    for (const tip of tips.values()) tip.turns = 0;
    if (current === STEPS.length) finishedAt = performance.now();
    nextToken();
    describe();
    kit.tell(hint(), true);
  }

  function track(hands, t) {
    const seen = hands.filter((h) => h.seen === t);
    const step = kit.shortcuts ? STEPS[current]?.id : null; // each part also has a gesture
    const free = seen.filter((h) => !h.pinched);
    progress = null;
    const held = (name, on, hand) => {
      const share = holds[name](Boolean(on), t);
      if (share > 0 && hand) progress = { point: centreOf(hand.points), share, palm: hand.palm };
      return share >= 1;
    };
    const open = free.filter((h) => isOpen(h.points));
    if (step === 'floor' && held('open', open.length, open[0])) complete(open[0]?.point);
    else if (step === 'presents' && held('two', open.length === 2, open[0])) complete();
    else if (step === 'reindeer' && held('heart', seen.length === 2 && isHeart(seen[0].points, seen[1].points), seen[0])) complete();
    else if (step === 'snow') {
      const fist = seen.find((h) => isFist(h.points));
      if (fist) held('fist', true, fist);
      else if (holds.armed && open.length) complete(open[0].point);
      else holds.fist(false, t);
      if (fist && progress?.share >= 1) holds.armed = true;
    } else if (step === 'tree' || step === 'lights') {
      for (const hand of free) {
        if (!tips.has(hand.id)) tips.set(hand.id, { turning: createTurning(), turns: 0 });
        const tip = tips.get(hand.id);
        tip.turns += Math.abs(tip.turning(hand.steady[8], t, hand.palm));
        want[step] = Math.max(want[step], Math.min(0.999, tip.turns / TURNS));
        if (tip.turns >= TURNS) { complete(hand.points[8]); break; }
      }
    }
    if (current === STEPS.length && t - finishedAt > 900) conduct(seen, t);
    for (const id of tips.keys()) if (!hands.some((h) => h.id === id)) tips.delete(id);
    for (const hand of seen) for (const k of [4, 8, 12, 16, 20]) if (!hand.bent[[4, 8, 12, 16, 20].indexOf(k)]) touch(`${hand.id} ${k}`, hand.points[k], Math.hypot(hand.steady[k].vx, hand.steady[k].vy));
  }

  function onEvent({ type, hand }) {
    if (!kit.shortcuts || type !== 'pinch' || STEPS[current]?.id !== 'star') return;
    const top = project(0, HEIGHT + 0.2, 0);
    if (Math.hypot(hand.point.x - top.x, hand.point.y - top.y) < Math.max(110, hand.palm)) complete(hand.point);
  }

  const spot = new THREE.Vector3();
  function project(x, y, z) {
    world.localToWorld(spot.set(x, y, z)).project(camera);
    return { x: (spot.x + 1) / 2 * kit.width, y: (1 - spot.y) / 2 * kit.height };
  }

  // Baubles ring when a finger or the mouse runs into them.
  function touch(who, p, speed) {
    if (level.lights < 0.95) return;
    for (const b of baubles) {
      const on = b.seen.near && Math.hypot(b.seen.x - p.x, b.seen.y - p.y) < 24;
      if (!on) { b.touched.delete(who); continue; }
      if (b.touched.has(who)) continue;
      b.touched.add(who);
      if (speed < 120 || performance.now() - b.hitAt < 150) continue;
      b.hitAt = performance.now();
      b.swing = 1;
      kit.play(kit.step(b.step), p, Math.min(1, 0.25 + speed / 3000));
    }
  }

  let drag = null;
  let mouseBeat = createBeat();
  function pointer(type, p, e) {
    const before = drag?.p ?? p;
    if (type === 'down' && onToken(e.aim ?? p, e.reach)) {
      Object.assign(token, { holder: e.pointerId, from: { x: token.at.x - p.x, y: token.at.y - p.y } });
      return;
    }
    if (token.holder !== null && token.holder === e.pointerId) {
      token.at = { x: p.x + token.from.x, y: p.y + token.from.y };
      const to = goal();
      // It is enough to come near: the part goes to its place by itself.
      if (Math.hypot(token.at.x - to.x, token.at.y - to.y) < 80) complete(to);
      else if (type === 'up') token.holder = null;
      return;
    }
    if (type === 'down' && e.hand && current === STEPS.length) { key(' '); return; }
    if (type === 'down') { drag = { p, from: p, t: e.timeStamp }; touch('mouse', p, 1200); return; }
    if (type === 'up') {
      const tap = drag && e.timeStamp - drag.t < 350 && Math.hypot(p.x - drag.from.x, p.y - drag.from.y) < 12;
      drag = null;
      if (tap && current === STEPS.length) key(' ');
      return;
    }
    if (drag) { turnTo += (p.x - before.x) / kit.width * 5; drag.p = p; return; }
    touch('mouse', p, 1200);
    if (current === STEPS.length) { const s = mouseBeat(p.y, e.timeStamp, 110); if (s) beat(s, p); }
  }
  function key(name) {
    if (name === ' ' || name === 'Enter') {
      if (current < STEPS.length) complete();
      else { const now = performance.now(); beat(Math.min(2, (now - song.last) / 1000), { x: kit.width / 2, y: kit.height / 2 }); }
      return true;
    }
    if (name === 'ArrowLeft' || name === 'ArrowRight') { turnTo += name === 'ArrowLeft' ? -0.4 : 0.4; return true; }
    return false;
  }

  // --- Music --------------------------------------------------------------------------------
  // The chorus of Jingle Bells (James Lord Pierpont, 1857, in its later traditional form), public domain.

  const [C, D, E, F, G] = [72, 74, 76, 77, 79];
  const LINE = [[E, 1], [E, 1], [E, 2], [E, 1], [E, 1], [E, 2], [E, 1], [G, 1], [C, 1.5], [D, 0.5], [E, 4], [F, 1], [F, 1], [F, 1.5], [F, 0.5], [F, 1], [E, 1], [E, 1], [E, 0.5], [E, 0.5]];
  const TUNE = [...LINE, [E, 1], [D, 1], [D, 1], [E, 1], [D, 2], [G, 2], ...LINE, [G, 1], [G, 1], [F, 1], [D, 1], [C, 4]];
  const CHORDS = 'CCCCFCDG CCCCFCGC'.replace(' ', '').split('').map((c) => ({ C: [48, 55, 64], F: [53, 57, 65], D: [50, 57, 66], G: [43, 59, 65] })[c]);
  const BEATS = [];
  TUNE.reduce((at, [midi, long]) => { (BEATS[Math.floor(at)] ??= []).push({ midi, late: at % 1 }); return at + long; }, 0);
  const song = { at: 0, playing: false, last: -Infinity };
  let handBeats = new Map();

  function conduct(hands, t) {
    for (const hand of hands) {
      if (!handBeats.has(hand.id)) handBeats.set(hand.id, createBeat());
      const s = handBeats.get(hand.id)(centreOf(hand.steady).y, t, hand.palm);
      if (s) beat(s, hand.point);
    }
  }

  // One beat of the song: its notes, spread over the time the last beat took.
  function beat(seconds, at) {
    const now = performance.now();
    if (now - song.last < 170) return;
    song.playing = true;
    song.last = now;
    const pace = Math.min(1, Math.max(0.25, seconds));
    for (const { midi, late } of BEATS[song.at] ?? []) kit.play(noteOf(midi), at, 0.75, late * pace);
    const chord = CHORDS[song.at >> 2];
    if (song.at % 4 === 0) kit.play(noteOf(chord[0]), { x: kit.width * 0.35, y: 0 }, 0.45);
    if (song.at % 4 === 2) chord.slice(1).forEach((m) => kit.play(noteOf(m), { x: kit.width * 0.6, y: 0 }, 0.25));
    jingle(0.5);
    song.pulse = 1;
    song.at++;
    if (song.at >= 64) {
      song.at = 0;
      for (const b of baubles) b.swing = 1;
      kit.tell('Bravo! Keep going to hear it again.', true);
    } else if (song.at === 4) kit.understood();
  }

  // Sleigh bells: a short burst of tones that do not fit together.
  let bells = null;
  function jingle(loud, delay = 0) {
    const { audio } = kit;
    if (!audio || audio.ctx.state !== 'running' || !want.reindeer) return;
    const { ctx, input } = audio;
    if (!bells) {
      bells = ctx.createBuffer(1, ctx.sampleRate * 0.3, ctx.sampleRate);
      const data = bells.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const s = i / ctx.sampleRate;
        let v = 0;
        for (const f of [5230, 6120, 7050, 8210, 9470]) v += Math.sin(TAU * f * s + f);
        data[i] = v / 5 * (Math.exp(-s * 24) + 0.6 * Math.exp(-Math.max(0, s - 0.05) * 30) * (s > 0.05 ? 1 : 0));
      }
    }
    const source = new AudioBufferSourceNode(ctx, { buffer: bells, playbackRate: 0.96 + Math.random() * 0.08 });
    source.connect(new GainNode(ctx, { gain: 0.09 * loud })).connect(input);
    source.start(ctx.currentTime + delay);
  }

  // Every finished step adds a layer to a loop of two bars.
  let music = true;
  let nextEighth = 0;
  let eighth = 0;
  function loop() {
    const { clock } = kit;
    if (!music || !clock || current === 0 || (song.playing && performance.now() - song.last < 5000)) { nextEighth = 0; return; }
    if (song.playing) { song.playing = false; song.at = 0; }
    if (!nextEighth || clock - nextEighth > 1) nextEighth = clock + 0.05;
    while (nextEighth < clock + 0.12) {
      const [i, delay] = [eighth % 16, Math.max(0, nextEighth - clock)];
      const say = (step, force, x = 0.5) => kit.play(kit.step(step), { x: kit.width * x, y: 0 }, force, delay);
      if (want.floor === 1 && i % 8 === 0) say(i ? 3 : 0, 0.3, 0.4);
      if (want.tree === 1 && i % 2 === 0) say([10, 12, 14, 12, 11, 13, 14, 13][i / 2], 0.1, 0.3);
      if (want.star === 1 && i === 0) say(20, 0.16, 0.5);
      if (want.lights === 1 && i % 2 === 1 && (eighth * 7) % 5 < 3) say(15 + (eighth * 3) % 5, 0.05, 0.3 + 0.4 * ((eighth * 5) % 7) / 7);
      if (want.presents === 1 && i % 8 === 4) { say(5, 0.12, 0.6); say(7, 0.12, 0.65); }
      if (want.reindeer === 1 && i % 2 === 0) jingle(i % 4 === 0 ? 0.35 : 0.18, delay);
      nextEighth += 60 / 92 / 2;
      eighth++;
    }
  }

  // --- One picture --------------------------------------------------------------------------------

  function animate(now, dt) {
    const s = now / 1000;
    const calm = kit.calm.matches;
    for (const { id } of STEPS) level[id] += Math.min(want[id] - level[id], dt / (id === 'reindeer' ? 3600 : id === 'snow' ? 5000 : 1500)) * (want[id] > level[id] ? 1 : 0);
    if (!calm && current === STEPS.length && !drag) turnTo += Math.cos(s * 0.3) * dt * 0.00015;
    moveToken(now, dt);
    turn += (turnTo - turn) * (1 - Math.exp(-dt / 220));
    world.rotation.y = turn;
    world.updateMatrixWorld();

    const wide = pop(level.floor);
    floor.scale.set(wide + 1e-3, 1, wide + 1e-3);
    ring.scale.setScalar(wide + 1e-3);
    floor.visible = ring.visible = level.floor > 0;
    floor.material.color.set('#5a3d28').lerp(white, level.snow * 0.9);
    trunk.visible = level.tree > 0;
    const up = pop(level.tree * 3);
    trunk.scale.set(1, up + 1e-3, 1);
    trunk.position.y = up / 2;
    needles.visible = level.tree > 0;
    growTree(level.tree, level.snow);

    const shine = pop(level.star);
    star.visible = level.star > 0;
    star.scale.setScalar(shine + 1e-3);
    star.position.set(0, HEIGHT + 0.22, 0);
    star.rotation.y = calm ? 0.2 : s * 0.9;
    starLight.position.set(0, HEIGHT + 0.3, 0.6);
    song.pulse = (song.pulse ?? 0) * Math.exp(-dt / 160);
    starLight.intensity = shine * (9 + 9 * song.pulse);

    bulbs.visible = level.lights > 0;
    for (const b of bulbAt) {
      const on = pop((level.lights * 1.2 - b.i / LIGHTS) / 0.12);
      put.position.set(b.x, b.y, b.z);
      put.rotation.set(0, 0, 0);
      put.scale.setScalar(on * (1 + 0.6 * song.pulse) + 1e-4);
      put.updateMatrix();
      bulbs.setMatrixAt(b.i, put.matrix);
      const wave = song.playing ? ((b.i + song.at) % 2 ? 0.7 : 0.7 + 2.2 * song.pulse) : calm ? 1 : 0.75 + 0.55 * Math.sin(s * 2.4 + b.i * 1.9);
      bulbs.setColorAt(b.i, tone.copy(BULBS[b.i % 5]).multiplyScalar(2 + 4 * Math.max(0, wave)));
    }
    bulbs.instanceMatrix.needsUpdate = bulbs.instanceColor.needsUpdate = true;
    lamp.intensity = level.lights * (7 + 8 * song.pulse);

    baubles.forEach((b, i) => {
      const on = pop((level.lights * 1.4 - 0.3 - i * 0.02) / 0.2);
      b.swing *= Math.exp(-dt / 700);
      const sway = calm ? 0 : b.swing * 0.09 * Math.sin((now - b.hitAt) * 0.013);
      b.mesh.visible = on > 0;
      b.mesh.position.set(b.x + sway, b.y, b.z);
      b.mesh.scale.setScalar(0.15 * on * (1 + 0.35 * b.swing));
      b.mesh.material.emissiveIntensity = 0.4 + b.swing * 2;
      Object.assign(b.seen, project(b.x, b.y, b.z));
      b.seen.near = b.x * Math.sin(-turn) + b.z * Math.cos(turn) > 0.1; // on your side of the tree
    });

    for (const { gift, late } of presents) {
      const k = Math.min(1, Math.max(0, (level.presents * 1.6 - late) / 0.9));
      gift.visible = k > 0;
      // Falls and bounces twice.
      const fall = calm ? 0 : k < 0.45 ? 1 - (k / 0.45) ** 2 : k < 0.78 ? 0.16 * (1 - ((k - 0.615) / 0.165) ** 2) : 0.04 * Math.max(0, 1 - ((k - 0.89) / 0.11) ** 2);
      gift.position.y = 0.03 + fall * 4.5;
    }

    for (const { deer, neck, legs, from, to, late } of herd) {
      const k = Math.min(1, Math.max(0, level.reindeer * 1.2 - late));
      deer.visible = k > 0;
      const go = 1 - (1 - k) ** 1.6;
      const [x, z] = small ? [to[0] * 0.72, to[1] + 0.9] : to;
      deer.position.set(from[0] + (x - from[0]) * go, 0.04, from[1] + (z - from[1]) * go);
      // It walks towards the tree and then looks at you.
      deer.rotation.y = (from[0] > 0 ? Math.PI : 0) + (from[0] > 0 ? 0.55 : -0.55) * Math.max(0, (k - 0.8) / 0.2);
      const walking = 1 - Math.max(0, (k - 0.85) / 0.15);
      const stride = calm ? 0 : Math.sin(go * 26) * 0.5 * walking;
      legs.forEach((leg, i) => { leg.rotation.z = (i === 0 || i === 3 ? 1 : -1) * stride; });
      deer.position.y += Math.abs(stride) * 0.07;
      neck.rotation.z = calm ? 0 : 0.07 * Math.sin(s * 1.1 + late * 20) + 0.13 * song.pulse;
    }

    snowfall.material.opacity = Math.min(1, level.snow * 6);
    snowfall.visible = level.snow > 0;
    if (snowfall.visible) {
      flakeWay.forEach(({ fall, sway }, i) => {
        flakeAt[i * 3 + 1] -= fall * dt / 1000 * (calm ? 0.3 : 1);
        flakeAt[i * 3] += Math.sin(s + sway) * 0.0004 * dt;
        if (flakeAt[i * 3 + 1] < 0) flakeAt[i * 3 + 1] = 6.8;
      });
      flakes.attributes.position.needsUpdate = true;
    }
  }

  const through = (material, target) => {
    sheetOver.material = material;
    renderer.setRenderTarget(target);
    renderer.render(flatScene, flatCamera);
  };

  function draw(g, now, dt) {
    resize();
    loop();
    animate(now, dt);
    renderer.setClearColor(0, 0);
    renderer.setRenderTarget(picture);
    renderer.render(scene, camera);
    through(choose, cells);
    through(print, null);
    g.drawImage(renderer.domElement, 0, 0, kit.width, kit.height);
    kit.inset(g);
    if (progress && progress.share < 1) {
      g.strokeStyle = kit.look.ink;
      g.lineWidth = 5;
      g.lineCap = 'round';
      g.beginPath();
      g.arc(progress.point.x, progress.point.y, progress.palm * 0.75, -Math.PI / 2, -Math.PI / 2 + TAU * progress.share);
      g.stroke();
    }
  }

  return {
    opaque: true,
    zoom: 1.3,
    save: () => current,
    load(then) {
      reset();
      for (current = 0; current < then; current++) want[STEPS[current].id] = level[STEPS[current].id] = 1;
      if (current === STEPS.length) finishedAt = performance.now();
      nextToken();
      describe();
      kit.tell(hint(), true);
    },
    start() {
      nextButton = kit.button('Next', () => {
        if (current < STEPS.length) return complete();
        reset();
        kit.tell(hint(), true);
      });
      kit.button('Music', (button) => { music = !music; button.ariaPressed = String(music); }, { ariaPressed: 'true' });
      music = true;
      turn = turnTo = 0;
      reset();
      restyle();
    },
    stop() { nextButton = null; handBeats.clear(); },
    clear() { reset(); kit.tell(hint(), true); },
    hint, restyle, track, onEvent, pointer, targetAt, key, draw,
    get state() { return { current, want, level, song, baubles, token, goal: token.id && goal() }; },
  };
};
