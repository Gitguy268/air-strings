// Planets: the solar system hangs in the air. You take planets and throw them, and where two touch crash.js works out what happens.
// Whole planets are drawn here as spheres; bits of planet get the same skin.
AirModes.planets = async (kit) => {
  'use strict';
  const { createGL, frameOf } = AirGL;
  const { BODIES, EDGE, createSystem, impactOf } = AirOrbits;
  const { createCrash, GRID, FAR } = AirCrash;
  const PHONE = matchMedia('(pointer: coarse)').matches;
  const PIXELS = PHONE ? 8e5 : 1.9e6;
  const COUNT = PHONE ? 45000 : 140000;
  const ENDS = 13; // seconds after two planets touch
  const GAP = 0.45; // how far apart they are when the camera starts to move in

  const gpu = createGL();
  const { gl } = gpu;
  const crash = createCrash(gpu, COUNT);
  const system = createSystem();

  // --- Maps -----------------------------------------------------------------------------------------

  const NIGHT = BODIES.length;
  const MAPS = [...BODIES.map((b) => b.id), 'night', 'clouds', 'ring', 'stars'];
  const maps = { id: gl.createTexture(), kind: gl.TEXTURE_2D_ARRAY };
  {
    const [w, h] = PHONE ? [1024, 512] : [2048, 1024];
    const pictures = await Promise.all(MAPS.map(async (name) => {
      const answer = await fetch(`${kit.FILES}planets/${name}.webp`);
      if (!answer.ok) throw new Error(`planets/${name}: ${answer.status}`);
      return createImageBitmap(await answer.blob(), { premultiplyAlpha: 'none' });
    }));
    gl.bindTexture(maps.kind, maps.id);
    gl.texStorage3D(maps.kind, Math.log2(w) + 1, gl.RGBA8, w, h, MAPS.length);
    const sheet = Object.assign(document.createElement('canvas'), { width: w, height: h });
    const g = sheet.getContext('2d');
    pictures.forEach((picture, i) => {
      g.clearRect(0, 0, w, h);
      g.drawImage(picture, 0, 0, w, h);
      picture.close();
      gl.texSubImage3D(maps.kind, 0, 0, 0, i, w, h, 1, gl.RGBA, gl.UNSIGNED_BYTE, sheet);
    });
    gl.generateMipmap(maps.kind);
    gl.texParameteri(maps.kind, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(maps.kind, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  }

  // --- Skin -----------------------------------------------------------------------------------------

  const SKIN = `
    uniform sampler2DArray maps;
    uniform vec3 way[3]; // turns the room to the screen
    uniform vec3 sunlight; // where it comes from
    uniform float unit, sharp; // pixels per radius on the map
    uniform float seconds;
    float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
    float noise(vec3 p) {
      vec3 i = floor(p), f = fract(p);
      f = f * f * (3. - 2. * f);
      return mix(mix(mix(hash(i), hash(i + vec3(1, 0, 0)), f.x), mix(hash(i + vec3(0, 1, 0)), hash(i + vec3(1, 1, 0)), f.x), f.y),
        mix(mix(hash(i + vec3(0, 0, 1)), hash(i + vec3(1, 0, 1)), f.x), mix(hash(i + vec3(0, 1, 1)), hash(i + vec3(1, 1, 1)), f.x), f.y), f.z);
    }
    float cloudy(vec3 p) { float sum = 0., k = .5; for (int i = 0; i < 5; i++) { sum += noise(p) * k; p = p * 2.03 + 7.1; k *= .5; } return sum; }
    vec3 hot(float t) {
      vec3 c = vec3(1., clamp(.39 * log(t * 10.) - .632, 0., 1.), t < 1.9 ? 0. : clamp(.543 * log(t * 10. - 10.) - 1.196, 0., 1.));
      float k = t * .45; k *= k * k;
      return c * c * k / (1. + k * .16);
    }
    vec3 onMap(vec3 d, float layer) {
      vec2 at = vec2(atan(d.x, d.z) / 6.2831853 + .5, acos(clamp(d.y, -1., 1.)) / 3.1415927);
      float level = log2(float(textureSize(maps, 0).x) / 6.2831853 / sharp);
      return pow(textureLod(maps, vec3(at, layer), max(0., level)).rgb, vec3(2.3));
    }
    vec4 ring(float r) {
      vec4 c = textureLod(maps, vec3(clamp((r - 1.24) / 1.03, 0., 1.), .5, ${NIGHT + 2}.), max(0., log2(float(textureSize(maps, 0).x) / 1.03 / sharp)));
      return vec4(c.rgb * c.rgb * c.a, c.a);
    }
    struct Stuff { float layer, kind, molten; vec3 under, over, air; };
    // was: this place on the planet when it was whole, with the surface at 1. now: where it is now, for stuff that is mixed up. n: which way it faces now. lit: what reaches it of the sun.
    vec3 skin(Stuff s, vec3 was, vec3 n, float heat, float lit, vec3 glow, float together, vec3 now, float mixed) {
      float r = length(was);
      vec3 d = was / max(r, 1e-4);
      if (r > 1.1) { // a ring
        vec4 c = ring(r);
        return c.rgb * (.25 + 1.3 * lit) + glow + hot(heat) * .5;
      }
      float whole = s.kind > .5 ? smoothstep(.55, .9, r) : smoothstep(.87, .93, r) * (1. - s.molten);
      whole *= together;
      vec3 up = n;
      was = mix(was, now, mixed);
      float rough = cloudy(was * 9.), fine = cloudy(was * 31. + 3.);
      vec3 map = onMap(d, s.layer);
      if (s.kind > 1.5) { // a star
        float boil = cloudy(was * 14. + vec3(0, seconds * .12, 0));
        float edge = max(0., dot(n, way[2]));
        return mix(vec3(1., .2, .02), vec3(1., .5, .14), edge) * (.12 + 1.5 * map.r * map.r + 1.6 * boil * boil * boil) * (.9 + 1.5 * edge) * smoothstep(.5, 4.5, heat);
      }
      vec3 below = mix(s.under, s.over, smoothstep(.3, .7, rough)) * (.55 + .9 * fine);
      vec3 colour = mix(below, map, whole);
      // The maps are photos, so what is light in them also stands out a little.
      vec3 across = normalize(cross(n, vec3(.3, 1, .2)) + 1e-5), along = cross(n, across);
      if (s.kind < .5) {
        float e = .012, bump = mix(1.3, .5, whole);
        float h = mix(cloudy(was * 11.), fine, .35);
        up = normalize(n - bump * (across * (cloudy((was + across * e) * 11.) - cloudy(was * 11.)) + along * (cloudy((was + along * e) * 11.) - cloudy(was * 11.))) * 2.2 * (1. - .8 * whole));
        colour *= 1. - .35 * (1. - whole) * smoothstep(.55, .35, h);
      }
      float facing = dot(up, sunlight);
      float day = smoothstep(-.08, .9, facing) * lit;
      float wet = 0.;
      vec3 extra = vec3(0);
      if (s.layer == 3. && whole > 0.) {
        float clouds = onMap(d, ${NIGHT + 1}.).r * whole * (1. - smoothstep(.5, 1.1, heat));
        wet = smoothstep(.0, .03, map.b - map.r * 1.05) * whole * (1. - clouds);
        colour = mix(colour * 1.25, vec3(.95), min(1., clouds * 1.5));
        extra = onMap(d, ${NIGHT}.) * vec3(1.6, 1.1, .6) * (1. - smoothstep(-.1, .15, facing)) * (1. - clouds) * whole;
      }
      // Burnt black, and then the crust breaks: the cracks show how hot it is below.
      float burnt = smoothstep(.55, 1.25, heat);
      colour = mix(colour, colour * vec3(.16, .13, .12), burnt * (s.kind > .5 ? .4 : 1.));
      vec3 bent = was * 6.5 + 1.6 * vec3(rough, fine, cloudy(was * 5. + 9.));
      float crack = 1. - abs(2. * cloudy(bent) - .95) * 2.4;
      crack = max(crack, .6 * (1. - abs(2. * cloudy(bent * 2.3 + 4.) - .95) * 3.));
      float flowing = smoothstep(1.7, 3.1, heat);
      float there = heat * mix(.34 + .86 * pow(clamp(crack, 0., 1.), 1.6), .78 + .44 * rough, s.kind > .5 ? max(flowing, .7) : flowing);
      vec3 shine = hot(max(there, .25)) * smoothstep(.5, .95, there) * (s.kind > .5 ? .8 : 1.);
      vec3 eye = way[2];
      vec3 light = vec3(1.5, 1.44, 1.36) * day + vec3(.035, .04, .055) + glow;
      vec3 sum = colour * light + extra;
      sum += vec3(1.3, 1.2, 1.) * wet * day * pow(max(0., dot(up, normalize(sunlight + eye))), 60.) * .8;
      float rim = pow(1. - max(0., dot(n, eye)), 3.);
      sum += s.air * rim * (.15 + 1.4 * smoothstep(-.25, .6, dot(n, sunlight))) * lit * whole * .55 * (1. - burnt);
      return sum + shine;
    }`;

  const ball = gpu.program(`${SKIN}
    uniform vec2 at;
    uniform float radius; // in frame units
    uniform vec3 axis[3], under, over, air, scar, glow, glowFrom;
    uniform float layer, kind, molten, heat, ringed, seen;
    vec3 toPlanet(vec3 v) { vec3 p = way[0] * v.x + way[1] * v.y + way[2] * v.z; return vec3(dot(axis[0], p), dot(axis[1], p), dot(axis[2], p)); }
    void main() {
      vec2 p = (here() - at) / radius;
      p.y = -p.y;
      float far = length(p), edge = size.x / pixels.x / radius;
      vec3 light = vec3(dot(way[0], sunlight), dot(way[1], sunlight), dot(way[2], sunlight)); // as you see it
      vec4 c = vec4(0);
      float top = -9.;
      vec3 pole = vec3(dot(way[0], axis[1]), dot(way[1], axis[1]), dot(way[2], axis[1]));
      if (far < 1. + edge) {
        vec3 v = vec3(p, sqrt(max(0., 1. - far * far)));
        vec3 n = way[0] * v.x + way[1] * v.y + way[2] * v.z;
        float lit = 1.;
        if (ringed > .5) {
          float s = -dot(v, pole) / dot(light, pole);
          float r = length(v + light * s);
          if (s > 0. && r > 1.24 && r < 2.27) lit -= .8 * ring(r).a;
        }
        vec3 was = toPlanet(v);
        float there = kind > 1.5 ? 5.5 : molten > .5 ? .95 + 1.3 * heat : heat * 3.6 * exp(-dot(was - scar, was - scar) * 2.2) + .3;
        Stuff s = Stuff(layer, kind, molten, under, over, air);
        vec3 to = glowFrom - n * 1.;
        c = vec4(skin(s, was * (molten > .5 ? .9 : .99), n, there, lit, glow * max(0., dot(n, normalize(to))) / (.25 + dot(to, to)), 1., was, 0.), 1) * smoothstep(1. + edge, 1. - edge, far);
        top = v.z;
      }
      if (kind > 1.5) { // the glow around the Sun
        float out_ = max(0., far - 1.);
        vec2 dir = p / max(far, 1e-4);
        float rays = .6 + .8 * cloudy(vec3(dir * 2.6, seconds * .05)) ;
        c.rgb += (1. - c.a) * vec3(1., .36, .08) * (1.1 * exp(-out_ * 10.) + .3 * rays * exp(-out_ * 2.6)) * smoothstep(2.9, 1.6, far);
      } else if (far > 1.) {
        float day = smoothstep(-.35, .5, dot(vec3(p / far, 0), light));
        c.rgb += (1. - c.a) * air * day * .5 * exp(-(far - 1.) * 34.) * (1. - molten);
        c.rgb += (1. - c.a) * hot(2.) * molten * heat * .35 * exp(-(far - 1.) * 7.) * smoothstep(1.3, 1.1, far);
      }
      if (ringed > .5 && abs(pole.z) > .02) {
        float z = -(pole.x * p.x + pole.y * p.y) / pole.z;
        float r = length(vec3(p, z));
        if (r > 1.24 && r < 2.27 && (z > top)) {
          vec4 band = ring(r);
          vec3 q = vec3(p, z);
          float along = dot(q, light);
          float shade = along < 0. && length(q - light * along) < 1. ? .12 : 1.;
          float soft = .03 + edge * 2. / abs(pole.z);
          float rim = smoothstep(1.24, 1.24 + soft, r) * smoothstep(2.27, 2.27 - soft, r), a = band.a * rim;
          c = vec4(band.rgb * 1.5 * shade * rim, a) + c * (1. - a);
        }
      }
      result = c * seen;
    }`);

  const torn = gpu.program(`${SKIN}${GRID}
    uniform sampler2D place, facing, more, vapour, before;
    uniform vec2 middle; // in pixels
    uniform float layers[2], kinds[2], moltens[2], seen;
    uniform vec3 unders[2], overs[2], airs[2], glow, glowFrom;
    void main() {
      ivec2 at = ivec2(gl_FragCoord.xy);
      vec4 p = texelFetch(place, at, 0);
      vec4 c = vec4(0);
      if (p.a > .015) {
        vec4 f = texelFetch(facing, at, 0) / p.a, m = texelFetch(more, at, 0) / p.a;
        vec3 v = normalize(f.xyz + vec3(0, 0, .05));
        vec3 n = way[0] * v.x + way[1] * v.y + way[2] * v.z;
        int i = m.y > 1.5 && !(kinds[0] > 1.5 && f.w > 4.) ? 1 : 0;
        float near = ${FAR.toFixed(1)} / (${FAR.toFixed(1)} - m.z);
        vec2 q = (vec2(gl_FragCoord.x, pixels.y - gl_FragCoord.y) - middle) / (unit * near);
        vec3 here_ = way[0] * q.x - way[1] * q.y + way[2] * m.z;
        float thick = 0.;
        float start = hash(vec3(gl_FragCoord.xy, 1.));
        for (int k = 0; k < 14; k++) thick += grid(before, here_ + n * .12 + sunlight * (float(k) + start) * .14).a;
        vec3 to = glowFrom - here_;
        vec3 warm = glow * max(0., dot(n, normalize(to)) * .8 + .2) / (.25 + dot(to, to));
        Stuff s = Stuff(layers[i], kinds[i], moltens[i], unders[i], overs[i], airs[i]);
        float a = smoothstep(.015, .22, p.a);
        c = vec4(skin(s, p.xyz / p.a, n, f.w, exp(-thick * .8), warm, smoothstep(.12, .35, m.x), here_, smoothstep(.006, .06, m.a - dot(p.xyz, p.xyz) / (p.a * p.a))), 1) * a;
      }
      vec4 mist = textureLod(vapour, gl_FragCoord.xy / pixels, 0.);
      c = vec4(c.rgb * (1. - min(1., mist.a)) + mist.rgb, c.a + min(1., mist.a) * (1. - c.a));
      result = c * seen;
    }`);

  // Light that spreads in the eye, as five smaller and smaller pictures that are put back together.
  const smaller = gpu.program(`uniform sampler2D from; uniform float first;
    void main() {
      vec2 e = 1. / vec2(textureSize(from, 0)), at = gl_FragCoord.xy / pixels;
      vec3 c = vec3(0);
      for (int i = 0; i < 4; i++) c += min(textureLod(from, at + e * (vec2(i & 1, i >> 1) * 2. - 1.), 0.).rgb, 24.);
      c *= .25;
      result = vec4(first > .5 ? c * smoothstep(.7, 2., max(c.r, max(c.g, c.b))) : c, 1);
    }`);
  const larger = gpu.program(`uniform sampler2D from;
    void main() {
      vec2 e = 1. / vec2(textureSize(from, 0)), at = gl_FragCoord.xy / pixels;
      vec3 c = vec3(0);
      for (int y = -1; y < 2; y++) for (int x = -1; x < 2; x++) c += textureLod(from, at + e * vec2(x, y), 0.).rgb * float((2 - x * x) * (2 - y * y));
      result = vec4(c / 16. * .8, 0);
    }`);
  const develop = gpu.program(`
    uniform sampler2D scene, spread;
    uniform sampler2DArray maps;
    uniform vec3 way[3];
    uniform float space, stars;
    float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    void main() {
      vec2 at = gl_FragCoord.xy / pixels;
      vec4 c = textureLod(scene, at, 0.);
      vec3 glow = textureLod(spread, at, 0.).rgb;
      vec3 v = normalize(vec3((at - .5) * vec2(pixels.x / pixels.y, 1) * 1.15, -1));
      vec3 d = way[0] * v.x + way[1] * v.y + way[2] * v.z;
      vec2 sky = vec2(atan(d.x, d.z) / 6.2831853 + .5, acos(clamp(d.y, -1., 1.)) / 3.1415927);
      vec3 milk = textureLod(maps, vec3(sky, ${NIGHT + 3}.), 1.).rgb;
      vec2 grain = sky * vec2(900, 450);
      float star = hash(floor(grain));
      float point = star > .9965 ? smoothstep(.5, 0., length(fract(grain) - .5)) * (star - .9965) / .0035 : 0.;
      vec3 back = (milk * milk * .28 + point * point * vec3(.9, .95, 1.1)) * stars;
      float full = clamp(c.a, 0., 1.);
      vec3 sum = c.rgb + glow * .16 + back * (1. - full);
      sum = clamp(sum * (2.51 * sum + .03) / (sum * (2.43 * sum + .59) + .14), 0., 1.);
      result = vec4(pow(sum, vec3(1. / 2.2)), max(1. - (1. - space) * (1. - full), 0.));
    }`);

  let film = null;
  function filmOf(width, height) {
    if (film?.width === width && film.height === height) return film;
    if (film) [film.scene, ...film.down, ...film.up].forEach(gpu.drop);
    const make = (k) => gpu.texture({ width: Math.max(2, width >> k), height: Math.max(2, height >> k), float: true });
    return film = { width, height, scene: make(0), down: [1, 2, 3, 4, 5, 6].map(make), up: [1, 2, 3, 4, 5].map(make) };
  }

  // --- The camera --------------------------------------------------------------------------------------

  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
  const mix = (a, b, k) => a + (b - a) * k;
  const smooth = (k) => { k = clamp(k, 0, 1); return k * k * (3 - 2 * k); };
  const unitOf = (v) => { const long = Math.hypot(...v) || 1; return v.map((x) => x / long); };
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

  let yaw = 0;
  let lift = null; // how far you look down, or null for what fits the screen
  let hit = null; // the crash that you see now

  const room = () => ({ x: kit.width / 2, y: (kit.top + kit.floor) / 2, w: kit.width, h: kit.floor - kit.top });
  const fitting = () => { const { w, h } = room(); return Math.asin(clamp(h / w * 0.95, 0.42, 0.93)); };
  function waysOf(turn, down) {
    const [c, s, a, b] = [Math.cos(turn), Math.sin(turn), Math.cos(down), Math.sin(down)];
    return [[c, 0, s], [b * s, a, -b * c], [-a * s, b, a * c]];
  }
  // at: what is in the middle. unit: frame units for one unit of the solar system.
  function view() {
    const { x, y, w, h } = room();
    const down = lift ?? fitting();
    const all = { at: [0, 0, 0], unit: Math.min(w * 0.5 / (EDGE - 0.3), h * 0.5 / ((EDGE - 0.3) * Math.sin(down))), way: waysOf(yaw, down), x, y, near: 0 };
    if (!hit) return all;
    const k = hit.near;
    const t = hit.since ?? 0;
    const close = Math.min(w, h * 1.15) * 0.17 / hit.r * (1 - 0.3 * smooth((t - 2.2) / 3) * (1 - 0.7 * smooth((t - 8) / 4)));
    // The middle slides along on the screen, so nothing jumps while the picture grows.
    const unit = Math.exp(mix(Math.log(all.unit), Math.log(close), k));
    const slide = k === 0 ? 0 : clamp((1 - all.unit / unit) / (1 - all.unit / close), 0, 1);
    return { at: hit.at.map((v) => v * slide), unit, way: waysOf(mix(yaw, hit.yaw, k), mix(down, hit.lift, k)), x, y, near: k };
  }
  function toScreen(p, v = view()) {
    const d = p.map((a, i) => a - v.at[i]);
    return { x: v.x + v.unit * dot(v.way[0], d), y: v.y - v.unit * dot(v.way[1], d) };
  }
  // The place in the plane of the planets that you see at p.
  function toPlane(p) {
    const v = view();
    const [a, b] = [(p.x - v.x) / v.unit, (v.y - p.y) / v.unit];
    const [[ax, , az], [bx, , bz]] = v.way;
    const k = ax * bz - az * bx;
    return { x: (a * bz - az * b) / k, z: (ax * b - a * bx) / k };
  }

  function axisOf({ lean, turn }) {
    const [l, c, s] = [lean * Math.PI / 180, Math.cos(turn), Math.sin(turn)];
    const tip = ([x, y, z]) => [x * Math.cos(l) - y * Math.sin(l), x * Math.sin(l) + y * Math.cos(l), z];
    return [tip([c, 0, -s]), tip([0, 1, 0]), tip([s, 0, c])];
  }
  // From the Sun, and a little from behind you: a planet that only shows its night is hard to see.
  const lightAt = (at, way, help) => unitOf(unitOf(at.map((v) => -v)).map((v, i) => v + help * (way[2][i] + way[1][i] * 0.5 - way[0][i] * 0.35)));

  // --- A crash ---------------------------------------------------------------------------------------------

  function begin(big, small) {
    for (const [id, one] of holders) if (one.body) { system.drop(one.body, performance.now()); holders.delete(id); }
    chase = null;
    const r = system.size(big);
    const { q, mass, n, way, speed, velocity } = impactOf(big, small, system.size);
    const from = n.map((v, i) => v * (1 + q) - way[i] * GAP);
    const gap = Math.hypot(...from);
    const slower = Math.sqrt(Math.max(0.3, velocity ** 2 - 2 * (1 + mass) * (1 / (1 + q) - 1 / gap)));
    const split = ([x, z]) => [[x, z].map((v) => -v * mass / (1 + mass)), [x, z].map((v) => v / (1 + mass))].map(([a, b]) => [a, 0, b]);
    const [at, speeds] = [split(from), split(way.map((v) => v * slower))];
    const share = mass / (1 + mass);
    const centre = [mix(big.x, small.x, share), 0, mix(big.z, small.z, share)];
    // Look at it from the side, with the small one a little nearer to you, or a large one would hide where it lands.
    const angle = Math.atan2(n[1], n[0]);
    const nearer = q < 0.6 ? 0.75 : 0.35;
    const aim = angle - (Math.cos(angle - yaw) > 0 ? nearer : Math.PI - nearer);
    const least = aim - Math.round((aim - yaw) / (Math.PI * 2)) * Math.PI * 2; // the shortest way round
    hit = { big, small, r, q, at: centre, place: at, speed: speeds, mass, near: 0, t: 0, since: null, yaw: least, lift: 0.38, force: speed, shake: 0, axis: [axisOf(big), axisOf(small)], scar: null };
    hit.scar = hit.axis[0].map((row) => dot(row, [n[0], 0, n[1]]));
    crash.begin([big, small].map((b, i) => ({ at: at[i], speed: speeds[i], axis: hit.axis[i], q: i ? q : 1, kind: b.kind, ring: b.ring })));
    kit.tell(`${small.name[0].toUpperCase()}${small.name.slice(1)} hits ${big.name}. ${kit.camera ? 'Pinch' : 'Drag'} to look around it.`, true);
  }

  function finish() {
    const { big, small, scar } = hit;
    system.merge(big, small, scar);
    hit = null;
    kit.tell('');
  }

  function goOn(dt) {
    const s = dt / 1000;
    hit.t += s;
    hit.shake *= Math.exp(-s * 2.2);
    if (hit.since === null) {
      hit.near = smooth(hit.t / 1.15);
      const time = s * 0.33;
      const [a, b] = hit.place;
      const d = b.map((v, i) => v - a[i]);
      const gap = Math.hypot(...d);
      const pull = time / gap ** 3;
      for (let i = 0; i < 3; i++) {
        hit.speed[0][i] += d[i] * pull * hit.mass;
        hit.speed[1][i] -= d[i] * pull;
        a[i] += hit.speed[0][i] * time;
        b[i] += hit.speed[1][i] * time;
      }
      crash.advance(time, 0);
      if (gap > 1 + hit.q + 0.012) return;
      hit.since = 0;
      hit.shake = kit.calm.matches ? 0 : 1;
      hit.touched = a.map((v, i) => v + (b[i] - v) / (1 + hit.q));
      boom();
      return;
    }
    hit.since += s;
    const t = hit.since;
    // Slow while the shock goes round, faster when it only has to fall back.
    crash.advance(s * mix(0.27, 1.2, smooth((t - 2) / 4.5)));
    hit.near = t < ENDS ? 1 : 1 - smooth((t - ENDS) / 1.5);
    if (t > ENDS) hit.rest ??= crash.heart();
    if (t > ENDS + 1.5) finish();
  }

  // Deep and rough, and it dies away slowly. There is no sound in space; there is in your room.
  function boom() {
    const ears = kit.audio;
    if (ears?.ctx.state !== 'running') return;
    const { ctx, out } = ears;
    const t = ctx.currentTime;
    const size = clamp(hit.q * 1.2, 0.35, 1);
    const long = 7;
    const rumble = new AudioBuffer({ length: ctx.sampleRate * long, sampleRate: ctx.sampleRate });
    const data = rumble.getChannelData(0);
    for (let i = 0, low = 0; i < data.length; i++) { low += (Math.random() * 2 - 1 - low) * 0.06; data[i] = low * 3.5; }
    const noise = new AudioBufferSourceNode(ctx, { buffer: rumble });
    const filter = new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 1800, Q: 0.4 });
    filter.frequency.setValueAtTime(1800, t);
    filter.frequency.exponentialRampToValueAtTime(70, t + 4.5);
    const loud = new GainNode(ctx, { gain: 0 });
    loud.gain.linearRampToValueAtTime(0.75 * size, t + 0.03);
    loud.gain.exponentialRampToValueAtTime(0.18 * size, t + 1.6);
    loud.gain.exponentialRampToValueAtTime(0.0005, t + long - 0.1);
    const deep = new OscillatorNode(ctx, { frequency: 72 });
    deep.frequency.setValueAtTime(72, t);
    deep.frequency.exponentialRampToValueAtTime(24, t + 2.2);
    const under = new GainNode(ctx, { gain: 0 });
    under.gain.linearRampToValueAtTime(0.85 * size, t + 0.012);
    under.gain.exponentialRampToValueAtTime(0.0005, t + 3.2);
    noise.connect(filter).connect(loud).connect(out);
    deep.connect(under).connect(out);
    noise.start(t);
    deep.start(t);
    deep.stop(t + 3.3);
    noise.onended = () => { loud.disconnect(); under.disconnect(); };
  }

  // --- Drawing ------------------------------------------------------------------------------------------------

  function paint(now, width, height) {
    const v = view();
    const size = [kit.width, kit.height];
    const k = width / kit.width; // pixels per frame unit
    const { scene, down, up } = filmOf(width, height);
    gpu.run(smaller, { size, from: down.at(-1), first: 0 }, { to: scene, limit: { x: 0, y: 0, w: 0, h: 0 } }); // opens its frame
    gl.disable(gl.SCISSOR_TEST);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    const shaking = hit ? [Math.sin(now * 0.071), Math.sin(now * 0.093 + 1)].map((w) => w * 9 * hit.shake ** 2) : [0, 0];
    v.x += shaking[0];
    v.y += shaking[1];
    const since = hit?.since ?? null;
    const flare = since === null ? 0 : Math.min(1, since / 0.12) * (4.5 * Math.exp(-since / 0.9) + 1.1 * Math.exp(-since / 6));
    const glow = [1, 0.5, 0.2].map((c) => c * flare);
    const light = hit ? lightAt(hit.big.kind === 2 ? v.way[2].map((a) => -a) : hit.at, v.way, 1.1) : null;

    // In a crash only the two are left, and at its end the rest comes back.
    const others = hit ? 1 - smooth(hit.near * 1.8) : 1;
    const one = (b, at, r, seen, near) => {
      if (seen <= 0) return;
      const p = toScreen(at, v);
      const radius = r * v.unit;
      const reach = radius * (b.kind === 2 ? 2.9 : b.ring ? 2.35 : 1.35) + 2;
      gpu.run(ball, {
        size, maps, way: v.way.flat(), sunlight: near ? light : lightAt(at, v.way, 0.9), sharp: radius * k, seconds: now / 1000, at: [p.x, p.y], radius, axis: axisOf(b).flat(),
        under: b.under[0], over: b.under[1], air: b.air, scar: b.scar ?? [0, 2, 0], glow: near?.glow ?? [0, 0, 0], glowFrom: near?.from ?? [0, 0, 0], layer: b.layer, kind: b.kind,
        molten: b.molten ? 1 : 0, heat: b.heat, ringed: b.ring ? 1 : 0, seen,
      }, { to: scene, limit: { x: p.x - reach, y: p.y - reach, w: reach * 2, h: reach * 2 }, blend: true });
    };
    const order = system.bodies.map((b) => ({ b, at: [b.x, 0, b.z] })).sort((a, b) => dot(v.way[2], a.at) - dot(v.way[2], b.at));
    for (const { b, at } of order) if (b !== hit?.big && b !== hit?.small) one(b, at, system.size(b), others);
    if (hit && since === null) {
      const pair = [hit.big, hit.small].map((b, i) => ({ b, at: hit.place[i].map((c, j) => hit.at[j] + c * hit.r), r: hit.r * (i ? hit.q : 1) }));
      pair.sort((a, b) => dot(v.way[2], a.at) - dot(v.way[2], b.at));
      for (const { b, at, r } of pair) one(b, at, r, 1, { glow: [0, 0, 0], from: [0, 0, 0] });
    } else if (hit) {
      const away = smooth((since - ENDS) / 0.9);
      const both = [hit.big, hit.small];
      const middle = toScreen(hit.at, v);
      const seen = { way: v.way, middle: [middle.x * k, middle.y * k], unit: v.unit * hit.r * k, width, height };
      const parts = crash.look(seen, { dust: both.map((b) => b.under[1]), sunlight: light });
      gpu.run(torn, {
        size, maps, ...parts, way: v.way.flat(), middle: seen.middle, unit: seen.unit, sharp: seen.unit, sunlight: light, seconds: now / 1000,
        layers: both.map((b) => b.layer), kinds: both.map((b) => b.kind), moltens: both.map((b) => (b.molten ? 1 : 0)),
        unders: both.flatMap((b) => b.under[0]), overs: both.flatMap((b) => b.under[1]), airs: both.flatMap((b) => b.air),
        glow, glowFrom: hit.touched.map((c) => c * Math.exp(-since / 2)), seen: 1 - away,
      }, { to: scene, blend: true });
      if (away > 0) {
        const wrecked = hit.mass > 0.136; // the same border as in merge()
        const left = { ...hit.big, heat: 1, scar: hit.scar, ring: hit.big.ring && !wrecked, molten: hit.big.molten || (hit.big.kind === 0 && wrecked) };
        one(left, hit.at.map((c, i) => c + hit.rest[i] * hit.r * hit.near), hit.r * (hit.big.kind === 2 ? 1 : Math.cbrt(1 + hit.mass)), away, { glow: [0, 0, 0], from: [0, 0, 0] });
      }
    }

    [scene, ...down].slice(0, -1).forEach((from, i) => gpu.run(smaller, { size, from, first: i ? 0 : 1 }, { to: down[i] }));
    for (let i = up.length - 1; i >= 0; i--) {
      gpu.run(smaller, { size, from: i ? down[i - 1] : scene, first: i ? 0 : 1 }, { to: up[i] });
      gpu.run(larger, { size, from: up[i + 1] ?? down[5] }, { to: up[i], blend: true });
    }
    const near = hit ? hit.near : 0;
    gpu.wipe(width, height);
    gpu.run(develop, { ...frameOf(kit), scene, spread: up[0], maps, way: v.way.flat(), space: kit.camera ? mix(0.62, 0.94, near) : 1, stars: kit.camera ? mix(0.35, 1, near) : 1 });
    return v;
  }

  function write(g, text, x, y) {
    g.font = kit.look.font.replace(/\d+px/, '19px');
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineWidth = 4;
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0, 0, 0, 0.75)';
    const at = clamp(x, 90, kit.width - 90);
    g.strokeText(text, at, y);
    g.fillStyle = '#fff';
    g.fillText(text, at, y);
    g.textAlign = 'left';
  }

  function draw(g, now, dt) {
    if (hit) goOn(dt);
    else {
      if (chase) hunt(now, dt);
      const two = system.step(dt / 1000 * (kit.calm.matches ? 0.4 : 1));
      if (two) begin(...two);
    }
    const most = PIXELS * (kit.slow ? 0.45 : 1);
    const k = Math.min(kit.stage.width / kit.width, Math.sqrt(most / (kit.width * kit.height)));
    const v = paint(now, Math.round(kit.width * k), Math.round(kit.height * k));
    g.drawImage(gpu.canvas, 0, 0, kit.width, kit.height);
    if (hit) return;
    // The roads they follow, and the names of what you hold or point at.
    g.lineWidth = 1;
    const balls = system.bodies.map((b) => ({ ...toScreen([b.x, 0, b.z], v), r: system.size(b) * v.unit }));
    for (const { orbit } of BODIES) {
      if (!orbit) continue;
      g.beginPath();
      for (let i = 0, on = false; i <= 240; i++) {
        const a = i / 240 * Math.PI * 2;
        const p = toScreen([orbit * Math.cos(a), 0, orbit * Math.sin(a)], v);
        const free = !balls.some((b) => Math.hypot(b.x - p.x, b.y - p.y) < b.r);
        if (free) g[on ? 'lineTo' : 'moveTo'](p.x, p.y);
        on = free;
      }
      g.strokeStyle = 'rgba(170, 195, 255, 0.16)';
      g.stroke();
    }
    for (const { body } of holders.values()) if (body) named.add(body);
    if (hover && !holders.size) { const b = at(hover, 10); if (b) named.add(b); }
    for (const b of named) {
      const p = toScreen([b.x, 0, b.z], v);
      write(g, `${b.name[0].toUpperCase()}${b.name.slice(1)}`, p.x, p.y - system.size(b) * v.unit - 12);
    }
    named.clear();
  }

  // --- Your hands ------------------------------------------------------------------------------------------------

  const holders = new Map(); // hand or pointer → { p, body, off }; without a body it turns the view
  const named = new Set();
  let hover = null;
  let chase = null; // a planet that flies to another by itself

  // The planet at a place on the screen. The Sun stays where it is.
  function at(p, reach) {
    const v = view();
    let best = null;
    for (const b of system.bodies) {
      if (b.kind === 2 || b.held) continue;
      const s = toScreen([b.x, 0, b.z], v);
      const off = Math.hypot(s.x - p.x, s.y - p.y) - system.size(b) * v.unit;
      if (off < reach && off < (best?.off ?? Infinity)) best = { b, off };
    }
    return best?.b ?? null;
  }

  function pointer(type, p, e) {
    const id = e.pointerId;
    if (type === 'down') {
      const body = hit ? null : at(e.aim ?? p, e.reach ?? (e.pointerType === 'mouse' ? 10 : 26));
      const one = { p, body };
      holders.set(id, one);
      if (!body) return;
      kit.understood();
      if (chase?.b === body) chase = null;
      system.take(body);
      const [mine, yours] = [body, toPlane(p)];
      one.off = { x: mine.x - yours.x, z: mine.z - yours.z };
      // Large planets sound low.
      kit.play(kit.step(Math.round(clamp(16 - body.r * 16, 0, 16))), p, 0.4);
      return;
    }
    if (e.pointerType === 'mouse') hover = type === 'up' && e.type === 'pointerleave' ? null : p;
    const one = holders.get(id);
    if (!one) return type === 'up' ? false : undefined;
    if (one.body) {
      const to = toPlane(p);
      // It slides to the middle of your fingers.
      one.off = { x: one.off.x * 0.9, z: one.off.z * 0.9 };
      system.move(one.body, to.x + one.off.x, to.z + one.off.z, e.timeStamp);
      if (type === 'up') system.drop(one.body, e.timeStamp);
    } else if (type === 'move') turn((p.x - one.p.x) / 260, (p.y - one.p.y) / 260);
    one.p = p;
    if (type === 'up') holders.delete(id);
  }

  function turn(aside, down) {
    if (hit) { hit.yaw -= aside; hit.lift = clamp(hit.lift + down, -1.4, 1.5); }
    else { yaw -= aside; lift = clamp((lift ?? fitting()) + down, 0.3, 1.5); }
  }

  // Two that you did not choose.
  function surprise() {
    if (hit || chase) return;
    const free = system.bodies.filter((b) => b.kind !== 2 && !b.held).sort(() => Math.random() - 0.5);
    if (free.length < 2) { kit.tell('There is one planet left. Clear brings the others back.', true); return; }
    kit.remember();
    chase = { b: free[0], to: free[1], from: performance.now() };
    system.take(free[0]);
  }
  function hunt(now, dt) {
    const { b, to, from } = chase;
    const [dx, dz] = [to.x - b.x, to.z - b.z];
    const far = Math.hypot(dx, dz) || 1;
    const by = Math.min(far, dt / 1000 * 9 * smooth((now - from) / 700));
    system.move(b, b.x + dx / far * by, b.z + dz / far * by, now);
  }

  const hint = () => `${kit.camera ? 'Pinch a planet' : 'Drag a planet'} and let it hit another. Throw it, or let go gently and it goes round the Sun from there.`;

  const drop = () => { holders.clear(); hover = chase = null; };
  return {
    start() {
      drop();
      kit.button('Let two crash', surprise);
    },
    stop() { drop(); if (hit) finish(); for (const b of system.bodies) b.held = false; },
    clear() { drop(); hit = null; yaw = 0; lift = null; system.reset(); kit.tell(hint(), true); },
    save: () => system.save(),
    load(then) { drop(); hit = null; system.load(then); },
    key(name) {
      const by = { ArrowLeft: [-0.08, 0], ArrowRight: [0.08, 0], ArrowUp: [0, -0.06], ArrowDown: [0, 0.06] }[name];
      if (by) turn(...by);
      return Boolean(by);
    },
    targetAt(p, reach) {
      const b = hit ? null : at(p, reach);
      if (!b) return null;
      named.add(b);
      const v = view();
      return { line: [toScreen([b.x, 0, b.z], v)], r: system.size(b) * v.unit + 7 };
    },
    keepsGoing: true, hint, draw, pointer,
    get state() { return { system, hit, crash, view: view(), toScreen, begin }; },
  };
};
