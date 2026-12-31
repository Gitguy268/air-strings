// Scans: MRI scans of people and animals that hang in the air. A flat hand cuts them open, a pinch turns them.
AirModes.scans = async (kit) => {
  'use strict';
  const { createGL } = AirGL;
  const { centreOf, createHold, isPointing } = AirGestures;
  const { VIEWS, dot, unit, apply, back, times, turn, isFlat, createKnife, snap, outline, DEGREE } = AirKnife;
  const SMALL_COPIES = 'https://gitguy268.github.io/midair-scans/scans/';
  const OPENNEURO = 'https://s3.amazonaws.com/openneuro.org/';
  const PHONE = matchMedia('(pointer: coarse)').matches;
  const LONG = PHONE ? 192 : 256;
  const MOST_MB = PHONE ? 25 : 120;
  const PIXELS = PHONE ? 300000 : 800000;
  const EYE = 5; // how far you are from the scan, whose longest side is 2
  const LOOKS = 72; // light is built up from this many pictures
  const COLOURS = {
    ocean: ['Ocean', '#04102e', '#12478f', '#1aa3a8', '#7fe08a', '#fff59a'],
    tissue: ['Tissue', '#1a0705', '#7d2f25', '#d08063', '#f3c9a4', '#fffaf0'],
    neon: ['Neon', '#12042e', '#6d1aa8', '#e0338f', '#ff9a4d', '#fff3a8'],
    grey: ['Grey', '#050607', '#3d4245', '#85898b', '#c6c8c8', '#ffffff'],
  };
  const LICENCES = { 'CC0-1.0': 'CC0', 'CC-BY-4.0': 'CC BY 4.0' };
  const picked = await (await fetch(`${kit.FILES}scans/picked.json`)).json();

  // --- The picture -------------------------------------------------------------------

  const gpu = createGL();
  const SCAN = `
    uniform sampler3D scan, part;
    uniform vec3 halfSize, way[3], stops[5], partColour[32], normal;
    uniform vec4 region;
    uniform vec2 middle;
    uniform float unit, offset, level, fine;
    uniform bool cut, colourParts;
    uniform int lit, most, look;

    vec2 at(vec3 p) { return texture(scan, p / halfSize * .5 + .5).rg; }
    vec3 toScan(vec3 v) { return way[0] * v.x + way[1] * v.y + way[2] * v.z; }

    // Follows a ray through what is left of the scan. Returns 0 for nothing, 1 for the skin and 2 for a cut surface.
    int follow(vec3 from, vec3 dir, int limit, float stride, out vec3 p) {
      vec3 inv = 1. / (dir + vec3(equal(dir, vec3(0))) * 1e-6);
      vec3 a = (-halfSize - from) * inv, b = (halfSize - from) * inv;
      vec3 lo = min(a, b), hi = max(a, b);
      float t = max(0., max(lo.x, max(lo.y, lo.z))), end = min(hi.x, min(hi.y, hi.z));
      bool inside = t <= 0., opened = false;
      if (cut) {
        float along = dot(normal, dir), away = offset - dot(normal, from);
        if (abs(along) < 1e-5) { if (away < 0.) return 0; }
        else if (along < 0.) { opened = away / along > t; t = max(t, away / along); }
        else end = min(end, away / along);
      }
      if (t >= end) return 0;
      p = from + dir * (t + 1e-4);
      vec2 v = at(p);
      // Dark bone counts, but not the dark rim of the skin, nor what was left empty at the edge of the scan.
      if (!inside && (opened && v.g > .98 || v.g > .5 && v.r > level)) return 2;
      for (int i = 0; i < limit; i++) {
        if (t > end) return 0;
        p = from + dir * t;
        v = at(p);
        if (v.r > level && v.g > .4) {
          float near = t - stride, far = t;
          for (int k = 0; k < 4; k++) { float m = (near + far) * .5; if (at(from + dir * m).r > level) far = m; else near = m; }
          p = from + dir * far;
          return 1;
        }
        // The second byte says how far the air goes on.
        float steps = max(0., (127. / 255. - v.g) * 127.5);
        t += max(stride, (steps * 2. - 3.) * .55 * fine);
      }
      return 0;
    }

    vec3 colourOf(float v) {
      float x = clamp(v, 0., 1.) * 4.;
      int i = min(3, int(x));
      vec3 c = mix(stops[i], stops[i + 1], x - float(i));
      return c * c; // to light, back at the end
    }
    vec3 surfaceColour(vec3 p, bool flat_) {
      float v = at(p).r;
      vec3 c = colourOf(flat_ ? pow(v, .72) : .4 + .6 * v);
      int n = int(texture(part, p / halfSize * .5 + .5).r * 255. + .5);
      if (n > 0 && n < 32) {
        if (colourParts) c = mix(c, partColour[n] * partColour[n] * (.35 + .9 * v), .7);
        if (n == lit) c = mix(c, vec3(1., .75, .2) * (.4 + .8 * v), .6);
      }
      return c;
    }
    vec3 normalAt(vec3 p) {
      vec3 n = vec3(0);
      // From eight corners, a little wide, so that noise in the scan does not show as pits.
      for (int i = 0; i < 8; i++) { vec3 e = vec3(i & 1, i >> 1 & 1, i >> 2) * 2. - 1.; n -= e * at(p + e * fine * 1.8).r; }
      return normalize(n + 1e-6);
    }

    uint seed;
    float random() {
      seed = seed * 747796405u + 2891336453u;
      uint w = ((seed >> ((seed >> 28u) + 4u)) ^ seed) * 277803737u;
      return float((w >> 22u) ^ w) / 4294967295.;
    }
    vec3 around() { float z = random() * 2. - 1., a = random() * 6.2832; return vec3(sqrt(1. - z * z) * vec2(cos(a), sin(a)), z); }

    vec4 trace(bool light) {
      seed = uint(gl_FragCoord.x) * 1973u + uint(gl_FragCoord.y) * 9277u + uint(look) * 26699u;
      vec2 wobble = light ? vec2(random(), random()) - .5 : vec2(0);
      vec2 uv = (gl_FragCoord.xy + wobble) / pixels;
      vec2 q = vec2(region.x + uv.x * region.z - middle.x, middle.y - region.y - (1. - uv.y) * region.w) / unit;
      vec3 from = toScan(vec3(0, 0, ${EYE}.)), dir = normalize(toScan(vec3(q, -${EYE}.)));
      vec3 p, hit;
      int what = follow(from, dir, most, fine * .8, p);
      if (what == 0) return vec4(0);
      vec3 key = toScan(normalize(vec3(-.55, .75, .6)));
      vec3 c = surfaceColour(p, what == 2);
      if (what == 2) return vec4(c, 1); // the scan itself, without light on it
      vec3 n = normalAt(p);
      if (dot(n, dir) > 0.) n = -n;
      float shine = pow(max(0., dot(n, normalize(key - dir))), 36.) * .22;
      float edge = pow(1. + dot(n, dir), 3.) * .25;
      if (!light) return vec4(c * (.42 + .8 * max(0., dot(n, key))) + shine + edge * c, 1);
      // One ray to a wide lamp and one to wherever the light of the room comes from.
      vec3 start = p + n * fine * 2.;
      vec3 lamp = normalize(key + around() * .28);
      float direct = max(0., dot(n, lamp));
      if (direct > 0. && follow(start, lamp, most / 2, fine * 1.6, hit) != 0) { direct = 0.; shine = 0.; }
      vec3 room = normalize(n + around() * .999), sky = mix(vec3(.55, .6, .72), vec3(1.1, 1.05, 1.), .5 + .5 * dot(room, toScan(vec3(0, 1, 0))));
      if (follow(start, room, most / 3, fine * 2., hit) != 0) sky = surfaceColour(hit, false) * .35;
      return vec4(c * (direct * 1.15 + sky * .62) + shine + edge * c * .6, 1);
    }`;
  const quick = gpu.program(`${SCAN} void main() { result = trace(false); }`);
  const slow = gpu.program(`${SCAN}
    uniform sampler2D before;
    void main() { result = mix(texelFetch(before, ivec2(gl_FragCoord.xy), 0), trace(true), 1. / float(look + 1)); }`);
  const show = gpu.program(`
    uniform sampler2D plain, lightened;
    uniform float share;
    void main() {
      ivec2 p = ivec2(gl_FragCoord.xy);
      vec4 c = mix(texelFetch(plain, p, 0), texelFetch(lightened, p, 0), share);
      result = vec4(sqrt(c.rgb / max(c.a, 1e-4)) * c.a, c.a);
    }`);
  const noParts = gpu.block({ size: [1, 1, 1], data: new Uint8Array(1), near: true });

  // --- What you look at ------------------------------------------------------------------

  let job = null; // the worker that has the scan
  let scan = null; // { about, size, half, level, data, block, parts }
  let way = null; // three rows that turn the scan to how you see it
  let view = 'free'; // or a name in VIEWS: the layers face you, and up and down goes through them
  let scale = 1;
  let pan = [0, 0]; // how far the scan is from the middle of the screen, when it is large
  let cut = null; // { normal, offset } in the scan: what lies beyond is gone
  let colours = 'ocean';
  let arriving = null; // the cut that opens a new scan by itself
  let seenAs = ''; // what the last picture was made of
  let still = 0; // pictures since anything moved
  let film = null; // textures the size of the picture
  let lit = 0;
  let pointed = null; // { p, name }
  let step = null;
  let wanted = 0; // goes up with every scan you ask for and when you leave, so that late answers are dropped
  let here = false; // is this mode on the screen?
  let menu = null; // the picked scans in the strip

  const HOME = times(turn([1, 0, 0], 24 * DEGREE), times(turn([0, 1, 0], -28 * DEGREE), VIEWS.front));
  function home() {
    way = VIEWS[view] ?? HOME;
    scale = 1;
    pan = [0, 0];
    cut = view === 'free' ? null : openingOf();
  }
  home();

  const middle = () => ({ x: kit.width / 2 + pan[0], y: (kit.top + kit.floor) / 2 + pan[1] });
  function unitNow() {
    const [w, h] = [kit.width * 0.95, kit.floor - kit.top];
    if (view === 'free' || !scan) return 0.52 * Math.min(w, h) * scale;
    // The layer fills the screen, and stays as large when it lies deeper.
    const [x, y] = way.map((row) => row.reduce((sum, v, i) => sum + Math.abs(v) * scan.half[i], 0));
    return Math.min(w / x, h * 0.94 / y) / 2 * scale * (1 - (cut?.offset ?? 0) / EYE);
  }
  const toUnits = (p) => { const [m, u] = [middle(), unitNow()]; return [(p.x - m.x) / u, (m.y - p.y) / u]; };
  function toScreen(p) {
    const [x, y, z] = apply(way, p);
    const [m, u] = [middle(), unitNow()];
    const near = EYE / (EYE - z);
    return { x: m.x + x * near * u, y: m.y - y * near * u };
  }

  // --- Opening a scan --------------------------------------------------------------------

  // about: { name, url, credit, licence, page, head }
  async function open(about) {
    const mine = ++wanted;
    let began = false;
    const now = AirScan.open(about.url, {
      long: LONG,
      onProgress: (share) => { if (began ? naming && job === now : mine === wanted) kit.tell(`${began ? 'Finding the parts' : `Opening ${about.name}`}… ${Math.round(share * 100)}%`); },
    });
    kit.tell(`Opening ${about.name}…`);
    try {
      const { size, step: mm, level, data } = await now.ready;
      if (mine !== wanted) { now.close(); return true; }
      began = true;
      job?.close(); // only now, so that the scan on the screen keeps working when this one fails
      job = now;
      const sides = size.map((n, i) => n * mm[i]);
      gpu.drop(scan?.block);
      if (scan?.parts) gpu.drop(scan.parts.block);
      scan = { about, size, half: sides.map((s) => s / Math.max(...sides)), level: level / 255, data, block: gpu.block({ size, data }), parts: null };
      home();
      // It opens by itself, so that you see at once what is inside.
      arriving = kit.calm.matches ? null : { from: performance.now() };
      cut = openingOf();
      lit = 0;
      pointed = null;
      buttons();
      if (!about.id && menu) menu.selectedIndex = -1; // so that every scan in the list can be picked again
      kit.tell(hint(), true);
      return true;
    } catch (error) {
      now.close();
      if (mine !== wanted) return true;
      console.error(error);
      kit.tell(`${about.name} did not open: ${error.message}`);
      return false;
    }
  }

  // The cut that a new scan opens with: it looks down into the front of a head, or along a spine.
  const openingOf = () => (view === 'free' ? openingIn(scan) : { normal: VIEWS[view][2], offset: 0 });
  const openingIn = ({ about, half }) => about.cut ?? (half[0] < 0.6 * Math.max(...half) ? { normal: unit([-0.9, 0.42, 0.05]), offset: 0 } : { normal: unit([-0.14, 0.42, 0.9]), offset: 0.12 });

  const small = (one) => ({ ...one, url: `${SMALL_COPIES}${one.id}.nii.gz`, licence: LICENCES[one.licence] });

  // --- Every scan of OpenNeuro --------------------------------------------------------------

  let datasets = null;
  const allDatasets = async () => (datasets ??= await (await fetch(`${kit.FILES}scans/list.json`)).json());
  // What is in a folder there: its folders, or with `deep` all files in it.
  async function folder(prefix, deep = false) {
    const answer = await fetch(`${OPENNEURO}?list-type=2&max-keys=1000&prefix=${encodeURIComponent(prefix)}${deep ? '' : '&delimiter=/'}`);
    if (!answer.ok) throw new Error(`OpenNeuro answers ${answer.status}`);
    const page = new DOMParser().parseFromString(await answer.text(), 'text/xml');
    const texts = (from, name) => [...from.getElementsByTagName(name)].map((e) => e.textContent);
    if (!deep) return [...page.getElementsByTagName('CommonPrefixes')].flatMap((e) => texts(e, 'Prefix'));
    return [...page.getElementsByTagName('Contents')].map((e) => ({ key: texts(e, 'Key')[0], mb: Number(texts(e, 'Size')[0]) / 1e6 }));
  }
  const people = async (id) => (await folder(`${id}/`)).filter((p) => /\/sub-[^/]+\/$/.test(p));
  const scansOf = async (person) => (await folder(person, true))
    .filter(({ key, mb }) => /\/anat\/[^/]+\.nii(\.gz)?$/.test(key) && !/_(mask|defacemask|dseg|probseg|roi|label)\b/i.test(key) && mb > 0.2);
  const online = ([id, name, , licence], { key }) => ({
    name: `${name}, ${key.split('/')[1]}`, url: OPENNEURO + key.split('/').map(encodeURIComponent).join('/'), credit: `OpenNeuro ${id}`, licence,
    page: `https://openneuro.org/datasets/${id}`, head: /_T1w\.nii/.test(key),
  });

  async function surprise() {
    kit.tell('Looking for a scan…');
    let mine = ++wanted;
    try {
      const all = await allDatasets();
      for (let tries = 0; tries < 12 && mine === wanted; tries++) {
        const set = all[Math.floor(Math.random() * all.length)];
        const who = await people(set[0]);
        if (!who.length) continue;
        const found = (await scansOf(who[Math.floor(Math.random() * who.length)])).filter(({ mb }) => mb > 1 && mb < 13); // or you wait too long
        if (!found.length || mine !== wanted) continue;
        if (await open(online(set, found[Math.floor(Math.random() * found.length)]))) return;
        mine = wanted; // that one did not open, on to the next
      }
      if (mine === wanted) kit.tell('No scan found this time. Try again.', true);
    } catch (error) {
      console.error(error);
      kit.tell('OpenNeuro does not answer. The scans in the list still work.', true);
    }
  }

  const element = (tag, more = {}, ...inside) => { const made = Object.assign(document.createElement(tag), more); made.append(...inside); return made; };
  let library = null;
  function openLibrary() {
    if (!library) {
      const search = element('input', { type: 'search', placeholder: 'Search, for example sleep, twins or macaque', ariaLabel: 'Search the datasets' });
      const list = element('ul');
      const title = element('h2');
      const to = element('button', { textContent: 'All datasets', onclick: () => fill() });
      library = element('dialog', { id: 'library', ariaLabel: 'More scans' }, element('header', {}, title, to, element('button', { textContent: 'Close', onclick: () => library.close() })), search, list);
      document.body.append(library);
      let asked = 0;
      const row = (name, more, onclick, disabled = false) => element('li', {}, element('button', { onclick, disabled }, element('span', { textContent: name }), ' ', element('small', { textContent: more })));
      const say = (text) => list.replaceChildren(element('li', { textContent: text }));
      async function fill() {
        const mine = ++asked;
        search.hidden = false;
        to.hidden = true;
        title.textContent = 'More scans';
        if (!datasets) say('Loading…');
        try { await allDatasets(); } catch { if (mine === asked) say('The list did not load. Check your connection and open it again.'); return; }
        if (mine !== asked) return;
        const words = search.value.toLowerCase().split(/\s+/).filter(Boolean);
        const found = datasets.filter(([id, name]) => words.every((w) => `${id} ${name}`.toLowerCase().includes(w)));
        list.replaceChildren(...found.slice(0, 80).map((set) => row(set[1], `${set[2]} ${set[2] === 1 ? 'person or animal' : 'people or animals'}, ${set[3]}`, () => inside(set))));
        if (found.length > 80) list.append(element('li', { textContent: `And ${found.length - 80} more. Search to find them.` }));
        if (!found.length) say('Nothing found. Try another word.');
        else if (!words.length) title.textContent = `More scans: ${datasets.length} datasets on OpenNeuro`;
      }
      async function inside(set) {
        const mine = ++asked;
        search.hidden = true;
        to.hidden = false;
        title.textContent = set[1];
        say('Asking OpenNeuro…');
        try {
          const who = await people(set[0]);
          if (mine !== asked) return;
          list.replaceChildren(...who.slice(0, 300).map((person) => row(person.split('/')[1].replace('sub-', ''), '', () => one(set, person))));
          if (!who.length) say('This dataset has no scans that the page can open.');
        } catch { if (mine === asked) say('OpenNeuro does not answer. Try again later.'); }
      }
      async function one(set, person) {
        const mine = ++asked;
        say('Asking OpenNeuro…');
        try {
          const found = await scansOf(person);
          if (mine !== asked) return;
          const again = element('li', {}, element('button', { textContent: 'Somebody else from this dataset', onclick: () => inside(set) }));
          list.replaceChildren(...found.map((file) => row(file.key.split('/').at(-1).replace(/\.nii(\.gz)?$/, '').replace(/^sub-[^_]+_/, ''),
            `${file.mb.toFixed(1)} MB${file.mb > MOST_MB ? ', too large for this device' : ''}`, () => { library.close(); open(online(set, file)); }, file.mb > MOST_MB)), again);
          if (!found.length) list.prepend(element('li', { textContent: 'Only films of brain activity here, no still scan.' }));
        } catch { if (mine === asked) say('OpenNeuro does not answer. Try again later.'); }
      }
      search.oninput = () => fill();
      fill();
    }
    library.showModal();
    if (!PHONE) library.querySelector('input').focus(); // on a phone that would open the keyboard
  }

  // --- Names of parts ------------------------------------------------------------------------

  const tidy = (name) => String(name).replace(/[-_]+/g, ' ').replace(/\bDC\b/, '').trim().toLowerCase();
  let naming = false;
  async function nameParts() {
    if (naming || !scan) return;
    const mine = wanted;
    const about = scan;
    naming = true;
    buttons();
    kit.tell('Finding the parts…');
    try {
      const { labels, names, colours: tints } = await job.parts();
      if (mine !== wanted) return;
      about.parts = { labels, names: names.map(tidy), tints: tints.flat().map((v) => v / 255), block: gpu.block({ size: about.size, data: labels, near: true }), coloured: true, bare: false };
      kit.tell(kit.camera ? 'Point at the cut with your index finger to read what it is.' : 'Point at the cut to read what it is.', true);
    } catch (error) {
      if (mine !== wanted) return;
      console.error(error);
      kit.tell('The parts could not be found on this device.', true);
    } finally {
      naming = false;
      buttons();
    }
  }
  async function bare(yes) {
    const about = scan;
    const data = await job.bare(yes);
    if (about !== scan) return;
    gpu.drop(about.block);
    about.block = gpu.block({ size: about.size, data });
    about.data = data;
    about.parts.bare = yes;
    buttons();
  }

  // --- Turning, cutting and sizing -----------------------------------------------------------------

  const holders = new Map(); // hand or pointer id → { p, what: 'turn' or 'cut' }
  let hover = null;

  const shape = () => (cut && scan ? outline(cut.normal, cut.offset, scan.half).map(toScreen) : []);
  function nearEdge(p, reach) {
    const at = shape();
    return at.some((a, i) => {
      const b = at[(i + 1) % at.length];
      const [ex, ey] = [b.x - a.x, b.y - a.y];
      const u = Math.min(1, Math.max(0, ((p.x - a.x) * ex + (p.y - a.y) * ey) / (ex * ex + ey * ey || 1)));
      return Math.hypot(p.x - a.x - u * ex, p.y - a.y - u * ey) < reach;
    });
  }
  // How far the scan goes on both sides of its middle, along a line.
  const reachAlong = (normal) => scan.half.reduce((sum, h, i) => sum + h * Math.abs(normal[i]), 0);
  function setCut(normal, offset, p) {
    const reach = reachAlong(normal);
    cut = { normal, offset: Math.min(reach + 0.02, Math.max(-reach * 0.98, offset)) };
    arriving = null;
    // You hear how deep the cut is.
    const now = Math.round((cut.offset + 1.4) * 8);
    if (step !== null && now !== step && Math.abs(cut.offset) < reach) kit.play(kit.step(Math.min(23, Math.max(0, now))), p ?? middle(), 0.25);
    step = now;
  }
  function rotate(dx, dy) {
    const u = unitNow() / scale;
    way = times(turn([0, 1, 0], dx / u), times(turn([1, 0, 0], dy / u), way));
    way = [unit(way[0]), unit(way[1]), unit(way[2])];
  }
  function moveCut(dx, dy, p) {
    // Along the way the cut faces on the screen; when it faces you, down goes deeper.
    const [x, y] = apply(way, cut.normal);
    const long = Math.hypot(x, y);
    const by = long > 0.35 ? (dx * x - dy * y) / long / long : -dy;
    setCut(cut.normal, cut.offset + by / unitNow(), p);
  }
  function tilt(dx, dy) {
    cut ??= { normal: [0, 0, 1], offset: 0 };
    const seen = apply(way, cut.normal);
    const now = apply(times(turn([0, 1, 0], dx / 200), turn([1, 0, 0], dy / 200)), seen);
    setCut(unit(back(way, now)), cut.offset);
  }
  // What is at p stays there while it grows.
  function resize(by, p = middle()) {
    const m = middle();
    const was = scale;
    scale = Math.min(4, Math.max(0.5, scale * by));
    const k = scale / was;
    move((p.x - m.x) * (1 - k), (p.y - m.y) * (1 - k));
  }
  function move(dx, dy) {
    const most = Math.max(0, scale - 1) / 2;
    pan = [pan[0] + dx, pan[1] + dy].map((v, i) => { const end = most * (i ? kit.floor - kit.top : kit.width); return Math.min(end, Math.max(-end, v)); });
  }

  function pointer(type, p, e) {
    if (!scan) return;
    const id = e.pointerId;
    if (type === 'down') {
      kit.understood();
      const reach = e.reach ?? (e.pointerType === 'mouse' ? 12 : 26);
      const at = e.aim ?? p;
      holders.set(id, { p, what: view !== 'free' ? 'cut' : e.shiftKey ? 'tilt' : cut && nearEdge(at, reach) ? 'cut' : 'turn' });
      return;
    }
    if (e.pointerType === 'mouse') hover = p;
    const mine = holders.get(id);
    if (type === 'up') { if (e.type === 'pointerleave') hover = null; return void holders.delete(id); }
    if (!mine) return;
    const [dx, dy] = [p.x - mine.p.x, p.y - mine.p.y];
    const other = [...holders].find(([key]) => key !== id)?.[1];
    if (other) {
      const [was, now] = [mine.p, p].map((q) => Math.hypot(q.x - other.p.x, q.y - other.p.y));
      if (was > 20 && now > 20) resize(now / was, { x: (p.x + other.p.x) / 2, y: (p.y + other.p.y) / 2 });
      (view === 'free' ? rotate : move)(dx / 2, dy / 2);
    } else if (mine.what === 'cut' && cut) moveCut(dx, dy, p);
    else if (mine.what === 'tilt') tilt(dx, dy);
    else rotate(dx, dy);
    mine.p = { ...p };
  }

  function wheel(e) {
    if (!scan) return;
    e.preventDefault();
    kit.understood();
    const by = e.deltaY * (e.deltaMode ? 16 : 1);
    if (e.ctrlKey || e.metaKey) return resize(Math.exp(-by * 0.006), { x: e.offsetX * kit.width / kit.stage.clientWidth, y: e.offsetY * kit.height / kit.stage.clientHeight });
    cut ??= { normal: openingOf().normal, offset: 1 };
    setCut(cut.normal, cut.offset - Math.max(-120, Math.min(120, by)) * 0.0011);
  }

  function key(name) {
    if (!scan) return false;
    const deeper = () => { cut ??= { normal: openingOf().normal, offset: 1 }; setCut(cut.normal, cut.offset - 0.03); };
    const back_ = () => cut && setCut(cut.normal, cut.offset + 0.03);
    const steps = {
      ...(view === 'free' ? { ArrowLeft: () => rotate(-30, 0), ArrowRight: () => rotate(30, 0), ArrowUp: () => rotate(0, -30), ArrowDown: () => rotate(0, 30) }
        : { ArrowLeft: back_, ArrowRight: deeper, ArrowUp: back_, ArrowDown: deeper }),
      '[': deeper, ']': back_,
      '+': () => resize(1.1), '=': () => resize(1.1), '-': () => resize(1 / 1.1),
    };
    steps[name]?.();
    return name in steps;
  }

  // --- The knife -----------------------------------------------------------------------------------

  let blade = null; // { id, knife, at }: the flat hand that cuts
  const flat = new Map(); // hand id → how long it has been flat
  function track(hands, t) {
    for (const id of flat.keys()) if (!hands.some((h) => h.id === id)) flat.delete(id);
    if (blade && !flat.has(blade.id)) blade = null;
    pointed = null;
    for (const hand of hands) {
      if (!hand.world?.length || !scan) continue;
      if (!flat.has(hand.id)) flat.set(hand.id, createHold(160));
      const at = toUnits(centreOf(hand.steady));
      const close = Math.hypot(...at) < 1.7 / Math.min(1, scale);
      const sure = flat.get(hand.id)(!hand.pinched && !hand.held && close && isFlat(hand.world), t);
      if (blade?.id === hand.id && !sure) blade = null;
      if (!blade && sure === 1 && !holders.size) { blade = { id: hand.id, knife: createKnife() }; kit.understood(); }
      if (blade?.id === hand.id && view !== 'free') {
        // Only up and down counts, and not while you drop your hand or take it away.
        const c = centreOf(hand.steady);
        const calmHand = Math.hypot(...hand.drift ?? [0, 0]) * 1000 < 6 * hand.palm;
        if (blade.at && calmHand) moveCut(0, c.y - blade.at.y, c);
        blade.at = c;
      } else if (blade?.id === hand.id) {
        const { normal, offset } = blade.knife.follow({ points: hand.raw, world: hand.world }, at, t);
        setCut(snap(unit(back(way, normal))), offset, centreOf(hand.steady));
      } else if (scan.parts && isPointing(hand.steady)) pointed = hand.steady[8];
    }
  }

  // The part of the brain under a place on the screen.
  function partAt(p) {
    if (!scan?.parts) return 0;
    const [x, y] = toUnits(p);
    const from = back(way, [0, 0, EYE]);
    const dir = unit(back(way, [x, y, -EYE]));
    const { half, size, parts } = scan;
    for (let t = EYE - 1.8; t < EYE + 1.8; t += 0.006) {
      const q = from.map((v, i) => v + dir[i] * t);
      if (q.some((v, i) => Math.abs(v) >= half[i]) || (cut && dot(cut.normal, q) > cut.offset)) continue;
      const [a, b, c] = q.map((v, i) => Math.floor((v / half[i] * 0.5 + 0.5) * size[i]));
      const i = (c * size[1] + b) * size[0] + a;
      if (parts.labels[i]) return parts.labels[i];
      if (scan.data[i * 2 + 1] === 255) return 0; // skin or bone comes first
    }
    return 0;
  }

  // --- Drawing ---------------------------------------------------------------------------------------

  const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) / 255);

  function paint(region, small_) {
    const { width: w, height: h } = small_;
    if (!film || film.w !== w || film.h !== h) {
      if (film) [film.plain, ...film.light].forEach(gpu.drop);
      const make = (float) => gpu.texture({ width: w, height: h, near: true, float });
      film = { w, h, plain: make(gpu.floats), light: gpu.floats ? [make(true), make(true)] : [] };
      seenAs = '';
    }
    const { half, size, level, parts } = scan;
    const m = middle();
    const what = {
      size: [kit.width, kit.height], scan: scan.block, part: parts?.block ?? noParts, partColour: parts ? parts.tints.slice(0, 96) : [0, 0, 0], colourParts: Boolean(parts?.coloured),
      halfSize: half, way: way.flat(), stops: COLOURS[colours].slice(1).flatMap(hex), region: [region.x, region.y, region.w, region.h], middle: [m.x, m.y], unit: unitNow(),
      cut: Boolean(cut), normal: cut?.normal ?? [0, 0, 1], offset: cut?.offset ?? 9, level, fine: Math.min(...half.map((v, i) => 2 * v / size[i])), lit, most: PHONE ? 260 : 460, look: 0,
    };
    const { scan: a, part: b, ...plain } = what;
    const as = JSON.stringify([plain, a.id === scan.block.id && wanted, parts?.bare]);
    if (as !== seenAs) {
      seenAs = as;
      still = 0;
      gpu.run(quick, what, { to: film.plain });
    } else if (film.light.length && still < LOOKS && (!kit.slow || still % 2)) {
      gpu.run(slow, { ...what, look: still, before: film.light[1] }, { to: film.light[0] });
      film.light.reverse();
      still++;
    } else if (still < LOOKS) still++;
    else return; // finished: the picture stays
    // The traced light comes up gradually, because the first pictures are grainy.
    const share = film.light.length ? Math.min(1, Math.max(0, (still - 6) / 26)) : 0;
    gpu.wipe(w, h);
    gpu.run(show, { size: [1, 1], plain: film.plain, lightened: film.light[1] ?? film.plain, share });
  }

  function draw(g, now) {
    if (!scan) return;
    if (arriving) {
      const u = Math.min(1, (now - arriving.from) / 1500);
      const { normal, offset } = openingOf();
      cut = { normal, offset: offset + 1.1 * (1 - u) ** 3 };
      if (u === 1) arriving = null;
    }
    slider.hidden = false;
    slider.value = cut ? 50 - cut.offset / reachAlong(cut.normal) * 50 : 0;
    const over = blade ? null : pointed ?? (holders.size ? null : hover);
    lit = over ? partAt(over) : 0;
    const [m, u] = [middle(), unitNow()];
    const r = u * 1.95 * Math.hypot(...scan.half) / 1.732 + 8;
    const region = { x: Math.max(0, m.x - r), y: Math.max(0, m.y - r) };
    region.w = Math.min(kit.width, m.x + r) - region.x;
    region.h = Math.min(kit.floor, m.y + r) - region.y;
    if (kit.camera) {
      // A shade behind it, or a busy room shows through the eye.
      const shade = g.createRadialGradient(m.x, m.y, 0, m.x, m.y, r * 1.25);
      shade.addColorStop(0, 'rgba(0, 0, 0, 0.62)');
      shade.addColorStop(0.6, 'rgba(0, 0, 0, 0.4)');
      shade.addColorStop(1, 'rgba(0, 0, 0, 0)');
      g.fillStyle = shade;
      g.fillRect(0, 0, kit.width, kit.height);
    }
    const sharp = Math.min(kit.stage.width / kit.width, Math.sqrt((kit.slow ? 0.5 : 1) * PIXELS / (region.w * region.h)));
    paint(region, { width: Math.max(8, Math.round(region.w * sharp)), height: Math.max(8, Math.round(region.h * sharp)) });
    g.drawImage(gpu.canvas, region.x, region.y, region.w, region.h);
    const edge = view === 'free' ? shape() : []; // it would only be a frame around the layer
    if (edge.length) {
      const held = blade || [...holders.values()].some((h) => h.what === 'cut') || (hover && nearEdge(hover, 12));
      g.beginPath();
      edge.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
      g.closePath();
      g.lineJoin = 'round';
      for (const [w, colour, alpha] of [[5, kit.look.edge, 0.5], [held ? 3 : 1.6, held ? '#ffd866' : kit.look.ink, held ? 1 : 0.6]]) {
        g.lineWidth = w;
        g.strokeStyle = colour;
        g.globalAlpha = alpha;
        g.stroke();
      }
      g.globalAlpha = 1;
    }
    const write = (text, x, y, size) => {
      g.font = kit.look.font.replace(/\d+px/, `${size}px`);
      g.lineWidth = 4;
      g.lineJoin = 'round';
      g.strokeStyle = kit.look.edge;
      g.strokeText(text, x, y, kit.width - 28);
      g.fillStyle = kit.look.ink;
      g.fillText(text, x, y, kit.width - 28);
    };
    g.textBaseline = 'alphabetic';
    if (lit) { g.textAlign = 'center'; write(scan.parts.names[lit] ?? '', over.x, over.y - 26, 24); }
    const { name, note, credit, licence } = scan.about;
    g.textAlign = 'right';
    write(note ? `${name}. ${note}` : name, kit.width - 14, kit.floor - 34, 17);
    write(`${credit}, ${licence}. Not for diagnosis`, kit.width - 14, kit.floor - 14, 13);
    g.textAlign = 'left';
  }

  // --- Buttons -------------------------------------------------------------------------------------------

  const hint = () => (view !== 'free' ? (kit.camera ? 'Hold your hand flat and move it down to go deeper, up to go back. Pinch with two hands to make it larger.'
    : PHONE ? 'Drag down to go deeper, up to go back. Two fingers make it larger.' : 'Scroll, or drag down to go deeper and up to go back.')
    : kit.camera ? 'Hold your hand flat to cut. Pinch to turn, pinch with two hands to make it larger.'
    : PHONE ? 'Drag to turn. Use the slider to cut.' : 'Drag to turn, scroll to cut, hold Shift and drag to tilt the cut.');

  let own = [];
  // The buttons that depend on the scan.
  function buttons() {
    own.forEach((b) => b.remove());
    own = [];
    if (!scan || !here) return;
    const add = (text, use, pressed) => own.push(kit.button(text, use, pressed === undefined ? {} : { ariaPressed: String(pressed) }));
    if (!PHONE && scan.about.head && !scan.parts) { add(naming ? 'Finding…' : 'Name the parts', nameParts); own.at(-1).disabled = naming; }
    if (scan.parts) {
      add('Colour the parts', (b) => { scan.parts.coloured = !scan.parts.coloured; b.ariaPressed = String(scan.parts.coloured); }, scan.parts.coloured);
      add('Only the brain', () => bare(!scan.parts.bare), scan.parts.bare);
    }
    add('Where it is from', () => window.open(scan.about.page, '_blank', 'noopener'));
  }

  // How deep the cut is, for mouse, touch and keys: at the top the scan is whole.
  const slider = element('input', { type: 'range', id: 'depth', max: 100, step: 0.5, ariaLabel: 'How deep the cut is', hidden: true,
    onpointerdown: () => kit.remember(),
    onkeydown(e) { // browsers do not agree on which way is up in a slider that stands
      const to = { ArrowDown: '[', ArrowRight: '[', ArrowUp: ']', ArrowLeft: ']' }[e.key];
      if (to && key(to)) e.preventDefault();
    },
    oninput() {
      const { normal } = cut ?? openingOf();
      setCut(normal, reachAlong(normal) * (1 - slider.value / 50));
    } });
  document.body.append(slider);

  function look(id) {
    if (id === view) return;
    view = id;
    home();
    if (!scan) return;
    arriving = null;
    cut = openingOf();
    kit.tell(hint(), true);
  }
  let views = null; // the list of views in the strip

  const drop = () => { holders.clear(); blade = null; flat.clear(); hover = null; };
  return {
    start() {
      here = true;
      drop();
      views = kit.choice('View', 'scan view', { free: '3D', top: 'From the top', front: 'From the front', side: 'From the side' }, look);
      menu = kit.choice('Scan', 'scan', Object.fromEntries(picked.map((s) => [s.id, s.name])), (id) => {
        if (scan?.about.id !== id) open(small(picked.find((s) => s.id === id)));
      });
      kit.button('More scans…', openLibrary);
      kit.button('Surprise me', surprise);
      kit.choice('Colours', 'scan colours', Object.fromEntries(Object.entries(COLOURS).map(([id, [name]]) => [id, name])), (id) => { colours = id; });
      own = [];
      buttons();
      kit.stage.addEventListener('wheel', wheel, { passive: false });
    },
    stop() {
      kit.stage.removeEventListener('wheel', wheel);
      library?.close();
      slider.hidden = true;
      here = false;
      wanted++;
      drop();
    },
    hint: () => (scan ? hint() : ''),
    save: () => ({ view, way, scale, pan, cut }),
    load(then) { ({ view, way, scale, pan, cut } = then); views.value = view; arriving = null; },
    clear() { drop(); arriving = null; home(); },
    targetAt: (p, reach) => (view === 'free' && cut && nearEdge(p, reach) ? { line: shape(), closed: true } : null),
    keepsGoing: true, pointer, track, key, draw,
    get state() { return { scan, view, way, scale, cut, blade, still, lit }; },
  };
};
