// Rain: drops, snow or sparks fall through your room and land on what the camera sees, or it burns there with the fire of DOOM
// (fire.js). A pinch gathers it.
AirModes.rain = (kit) => {
  'use strict';
  const { createGL } = AirGL;
  const { createDepth, sizeOf } = AirDepth;
  const { createFire, kindle } = AirFire;
  const COUNT = matchMedia('(pointer: coarse)').matches ? 16000 : 65000;
  const SLOW_MS = 220; // a depth picture that takes longer is no use
  const REACH = 0.34; // how far a pinch gathers, in heights of the picture
  // pull: heights per second squared. fall: the speed they start with. bounce: what is left of it. stay: seconds after landing.
  // share: how many of the drops take part.
  const KINDS = {
    rain: { name: 'Rain', pull: 2.6, fall: 1.5, bounce: 0.22, slip: 0.985, stay: 0.9, wide: 0.85, long: 0.02, glow: 0.62, share: 0.75, colours: [0.82, 0.91, 1, 0.82, 0.91, 1], dark: 0.4, notes: 150 },
    snow: { name: 'Snow', pull: 0.05, fall: 0.2, bounce: 0, slip: 0, stay: 9, wide: 2.9, long: 0, glow: 0.75, share: 1, colours: [1, 1, 1, 1, 1, 1], dark: 0.34, notes: 330 },
    sparks: { name: 'Sparks', pull: 1.5, fall: 0.55, bounce: 0.55, slip: 0.97, stay: 1.2, wide: 1.3, long: 0.016, glow: 0.9, share: 0.3, colours: [1, 0.8, 0.35, 1, 0.22, 0.05], dark: 0.5, notes: 200 },
    fire: { name: 'Fire', burns: true, dark: 0.45, notes: 210 },
  };

  const gpu = createGL();
  const { gl } = gpu;
  const depth = gpu.texture();
  gpu.fillBytes(depth, { width: 1, height: 1, data: new Uint8Array(1) });

  // --- The drops, moved and drawn on the graphics chip ----------------------------------------------

  // Two vec4 for each drop: place and speed, in heights of the picture; then how near it is (0 to 1), how long it still has,
  // what it does (0 falls, 1 has landed, 2 is behind something) and its own random number.
  const COMMON = `#version 300 es
    precision highp float;
    precision highp sampler2D;
    uniform sampler2D depth;
    uniform vec4 box; // the camera picture, in heights
    float seen(vec2 p) {
      vec2 at = vec2(1. - (p.x - box.x) / box.z, (p.y - box.y) / box.w);
      return textureLod(depth, at, 0.).r; // above the picture it goes on as at its edge
    }
    // The upper edge of a thing sticks out a little, or a sofa close to a wall would catch almost nothing.
    float nearness(vec2 p) {
      float d = seen(p);
      return d + .16 * smoothstep(.012, .05, d - seen(p - vec2(0, .035)));
    }`;
  const move = link(`${COMMON}
    layout(location = 0) in vec4 a;
    layout(location = 1) in vec4 b;
    out vec4 newA, newB;
    uniform float dt, time, aspect, pull, fall, bounce, slip, stay, thick;
    uniform vec4 hands[4]; // place, 1 gathers and -1 pops, reach
    float hash(float n) { return fract(sin(n * 91.3458 + time * 7.13) * 47453.5453); }
    vec2 rising(vec2 p) { // where it gets nearer to you
      const float e = .022;
      return vec2(nearness(p + vec2(e, 0)) - nearness(p - vec2(e, 0)), nearness(p + vec2(0, e)) - nearness(p - vec2(0, e))) / (2. * e);
    }
    void main() {
      vec2 p = a.xy, v = a.zw;
      float z = b.x, life = b.y, does = b.z, seed = b.w;
      float far = .45 + .75 * z;
      if (life <= 0. || p.y > 1.05 || p.x < -.3 || p.x > aspect + .3) {
        z = mix(.12, 1., hash(seed));
        far = .45 + .75 * z;
        p = vec2(hash(seed + 1.7) * (aspect + .4) - .2, -.02 - hash(seed + 3.1) * .25);
        v = vec2(.06 * sin(time * .3), fall * far * (.85 + .3 * hash(seed + 5.)));
        life = 30.; does = 0.;
      }
      bool gathered = false;
      for (int i = 0; i < 4; i++) {
        vec2 to = hands[i].xy - p;
        float d = length(to) + 1e-4;
        if (hands[i].z > .5 && d < hands[i].w) {
          // Round and round the fingers, on its own small orbit.
          gathered = true;
          float orbit = .025 + .075 * fract(seed * 17.31);
          vec2 want = to / d * (d - orbit) * 9. + vec2(-to.y, to.x) / d * (.5 + .5 * fract(seed * 5.7)) * (fract(seed * 3.3) > .5 ? 1. : -1.);
          v = mix(v, want, 1. - exp(-dt * 11.));
          life = max(life, stay); does = 0.;
        } else if (hands[i].z < -.5 && d < .16) {
          v = -to / d * (.7 + 1.5 * hash(seed)) + vec2(0, -.35);
          does = 0.; life = 30.;
        }
      }
      if (!gathered) {
        v.y += pull * far * dt;
        if (pull < .1) { // snow floats
          v.y = min(v.y, fall * far * 1.3);
          if (does < .5) v.x = mix(v.x, .09 * sin(time * .9 + seed * 40. + p.y * 7.), dt * 2.);
        }
      }
      vec2 before = p;
      p += v * dt;
      if (does > .5 && does < 1.5) life -= dt;
      float d = nearness(p);
      if (z > d) { if (does > 1.5) does = 0.; }
      else if (does < 1.5 && !gathered) {
        vec2 up = rising(p);
        float steep = length(up);
        if (d - z > thick || steep < .7) { does = does > .5 ? 1. : 2.; if (does == 1.) life -= dt * 4.; }
        else {
          vec2 n = -up / steep;
          if (nearness(before) >= z) p = before + n * min(.03, (d - z) / steep); // the thing itself moved
          else {
            vec2 lo = before, hi = p;
            for (int i = 0; i < 4; i++) { vec2 m = (lo + hi) * .5; if (nearness(m) >= z) hi = m; else lo = m; }
            p = lo;
          }
          float into = dot(v, n);
          if (into < 0.) v = (v - n * into) * slip - n * into * bounce;
          if (does < .5) {
            does = 1.;
            life = stay * (.35 + .65 * hash(seed + 9.));
            v += (vec2(hash(seed + 11.) - .5, -hash(seed + 13.) * .6)) * bounce * 1.6;
          }
        }
      }
      newA = vec4(p, v);
      newB = vec4(z, life, does, seed);
    }`, '#version 300 es\nvoid main() {}', ['newA', 'newB']);
  const show = link(`#version 300 es
    precision highp float;
    layout(location = 0) in vec4 a;
    layout(location = 1) in vec4 b;
    uniform float aspect, wide, long_, stay, glow, pixel;
    uniform vec3 colours[2];
    out vec2 at;
    out vec4 colour;
    out float shape;
    void main() {
      vec2 corner = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.;
      float size = wide * pixel * (.45 + .9 * b.x) * (b.z == 1. ? 1.15 : 1.);
      vec2 streak = a.zw * long_;
      float half_ = length(streak) * .5;
      vec2 along = half_ > 1e-5 ? streak / (half_ * 2.) : vec2(0, 1);
      vec2 p = a.xy - streak * .5 + along * corner.y * (half_ + size) + vec2(-along.y, along.x) * corner.x * size;
      at = corner * vec2(1., (half_ + size) / size);
      shape = half_ / size;
      float left = b.z == 1. ? clamp(b.y / (stay * .5), 0., 1.) : 1.;
      float light = b.z == 1. ? 1. : .3 + .5 * b.x;
      colour = b.z > 1.5 ? vec4(0) : vec4(mix(colours[1], colours[0], b.z == 1. ? left : 1.), 1) * light * left * glow;
      gl_Position = b.z > 1.5 ? vec4(2, 2, 2, 1) : vec4(p.x / aspect * 2. - 1., 1. - p.y * 2., 0, 1);
    }`, `#version 300 es
    precision highp float;
    in vec2 at;
    in vec4 colour;
    in float shape;
    out vec4 result;
    void main() {
      float d = length(vec2(at.x, max(0., abs(at.y) - shape)));
      result = colour * smoothstep(1., .35, d);
    }`);

  function link(vertex, fragment, feedback) {
    const id = gl.createProgram();
    for (const [type, code] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
      const made = gl.createShader(type);
      gl.shaderSource(made, code);
      gl.compileShader(made);
      if (!gl.getShaderParameter(made, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(made));
      gl.attachShader(id, made);
    }
    if (feedback) gl.transformFeedbackVaryings(id, feedback, gl.INTERLEAVED_ATTRIBS);
    gl.linkProgram(id);
    if (!gl.getProgramParameter(id, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(id));
    const at = {};
    for (let i = 0; i < gl.getProgramParameter(id, gl.ACTIVE_UNIFORMS); i++) {
      const { name } = gl.getActiveUniform(id, i);
      at[name.replace('[0]', '')] = gl.getUniformLocation(id, name);
    }
    return { id, at };
  }

  const buffers = [0, 1].map(() => {
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, COUNT * 32, gl.DYNAMIC_COPY);
    const arrays = [0, 1].map((each) => {
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      for (const place of [0, 1]) {
        gl.enableVertexAttribArray(place);
        gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 32, place * 16);
        gl.vertexAttribDivisor(place, each);
      }
      return array;
    });
    return { buffer, move: arrays[0], show: arrays[1] };
  });
  gl.bindVertexArray(null);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
  const feedback = gl.createTransformFeedback();

  function scatter() {
    if (KINDS[kind].burns) { fire = null; return; }
    const { fall } = KINDS[kind];
    const aspect = kit.width / kit.height;
    const all = new Float32Array(COUNT * 8);
    for (let i = 0; i < COUNT; i++) {
      const z = 0.12 + 0.88 * Math.random();
      // They come in from above, one after the other.
      all.set([Math.random() * (aspect + 0.4) - 0.2, -Math.random() * 1.3, 0, fall * (0.45 + 0.75 * z), z, 30, 0, Math.random() * 100], i * 8);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0].buffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, all);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
  }

  // --- Where things are ------------------------------------------------------------------------------

  let kind = 'rain';
  let eyes = null; // the depth network, 'loading' or 'off'
  let loading = 0; // how much of the network is here
  let seen = null; // { width, height, data }: the newest depth, 0 far to 255 near
  let took = [];

  // Only when there is no depth: where the person is, from the model that Vanish uses too.
  function person(found) {
    if (!found) return;
    const { width, height, data } = found;
    seen = { width, height, data: data.map((v) => v * 0.78) };
    gpu.fillBytes(depth, seen);
  }
  function useMask(error) {
    console.warn(`Rain lands only on people: ${error.message}`);
    eyes = 'off';
    mode.person = person;
  }

  async function wake() {
    eyes = 'loading';
    try {
      eyes = await createDepth({
        onProgress: (share) => { loading = share; },
        onDepth(found) {
          seen = found;
          gpu.fillBytes(depth, found);
          took.push(found.ms);
          if (took.length < 12) return;
          const typical = took.sort((a, b) => a - b)[6];
          took = [];
          if (typical > SLOW_MS) { eyes.close(); useMask(new Error(`the depth takes ${Math.round(typical)} ms on this device`)); }
        },
        onFail: useMask,
      });
    } catch (error) { useMask(error); }
  }

  let looking = false;
  async function look() {
    const { videoWidth: w, videoHeight: h } = kit.video;
    if (looking || !eyes?.free || !kit.camera || !w) return;
    looking = true;
    try {
      const { width, height } = sizeOf(w, h);
      eyes.picture(await createImageBitmap(kit.video, { resizeWidth: width, resizeHeight: height }));
    } catch { /* the camera just stopped */ } finally { looking = false; }
  }

  function nearnessAt(p) {
    const { x, y, w, h } = kit.cover();
    const [u, v] = [1 - (p.x - x) / w, (p.y - y) / h];
    if (!seen || u < 0 || v < 0 || u >= 1 || v >= 1) return 0;
    return seen.data[Math.floor(v * seen.height) * seen.width + Math.floor(u * seen.width)] / 255;
  }

  // --- Notes -------------------------------------------------------------------------------------------

  // The drops live on the graphics chip, and reading them back is slow. There are so many that one lands wherever one
  // can, so this looks for such a place instead.
  const THICK = 0.36; // how much farther away than a thing a drop may be and still land on it
  let rings = []; // { x, y, t, size }
  let next = 0;
  function landing() {
    const step = kit.height / 60;
    const x = kit.width * (0.04 + 0.92 * Math.random());
    const z = 0.12 + 0.88 * Math.random();
    let before = nearnessAt({ x, y: 0 });
    for (let y = step; y < kit.floor; y += step) {
      const now = nearnessAt({ x, y });
      if (before < z && now >= z) return now - z < THICK && now - before > 0.015 ? { x, y, z } : null;
      before = now;
    }
    return null;
  }
  function ring(now) {
    if (now < next) return;
    const { notes } = KINDS[kind];
    next = now + notes * (0.5 + Math.random());
    for (let tries = 0; tries < 6; tries++) {
      const at = landing();
      if (!at) continue;
      kit.play(kit.step(3 + Math.round((1 - at.y / kit.height) * 16)), at, 0.08 + 0.22 * at.z);
      if (KINDS[kind].burns) fire?.flames.light(at.x / CELL, at.y / CELL, 3); else rings.push({ ...at, t: now });
      return;
    }
  }

  // --- Gathering ----------------------------------------------------------------------------------------

  const gathering = new Map(); // hand or pointer id → { x, y, since }
  let pops = []; // { x, y, frames }
  function pointer(type, p, e) {
    if (type === 'down') { gathering.set(e.pointerId, { ...p, since: performance.now() }); kit.understood(); }
    const mine = gathering.get(e.pointerId);
    if (!mine) return;
    Object.assign(mine, { x: p.x, y: p.y });
    if (type !== 'up') return;
    gathering.delete(e.pointerId);
    pops.push({ x: p.x, y: p.y, frames: KINDS[kind].burns ? 8 : 2 });
    const many = Math.min(5, 1 + Math.floor((performance.now() - mine.since) / 250));
    const low = 2 + Math.round((1 - p.y / kit.height) * 9);
    for (let i = 0; i < many; i++) kit.play(kit.step(low + i * 2), p, 0.5, i * 0.045);
  }

  // --- Fire ------------------------------------------------------------------------------------------------

  const CELL = 5; // frame units
  const STEP = 30; // ms
  const embers = document.createElement('canvas');
  const ink = embers.getContext('2d');
  let fire = null; // { flames, picture, of: the depth it burns on, wait }
  function burn(now, dt) {
    const [across, down] = [Math.ceil(kit.width / CELL), Math.ceil(kit.floor / CELL)];
    if (fire?.flames.width !== across || fire.flames.height !== down) {
      Object.assign(embers, { width: across, height: down });
      fire = { flames: createFire(across, down), picture: ink.createImageData(across, down), of: undefined, wait: 0 };
    }
    const { flames } = fire;
    if (fire.of !== seen) {
      kindle(flames, seen && ((a, b) => nearnessAt({ x: a * CELL, y: b * CELL })));
      fire.of = seen;
    }
    fire.wait = Math.min(3 * STEP, fire.wait + dt * (kit.calm.matches ? 0.4 : 1));
    if (fire.wait < STEP) return;
    for (; fire.wait >= STEP; fire.wait -= STEP) {
      // The longer you hold it, the bigger the ball of fire between your fingers.
      for (const p of gathering.values()) flames.light(p.x / CELL, p.y / CELL, 2 + Math.min(7, (now - p.since) / 300));
      for (const p of pops) flames.light(p.x / CELL, p.y / CELL, 4 + 12 * (1 - p.frames / 8));
      flames.step(0.35 * Math.sin(now / 2300) + 0.2 * Math.sin(now / 700));
    }
    flames.paint(fire.picture.data);
    ink.putImageData(fire.picture, 0, 0);
  }

  // --- Drawing ---------------------------------------------------------------------------------------------

  function drops(now, dt) {
    const it = KINDS[kind];
    const { width: W, height: H } = kit;
    const aspect = W / H;
    const { x, y, w, h } = kit.cover();
    const hands = [...[...gathering.values()].map((p) => [p.x / H, p.y / H, 1, REACH]), ...pops.map((p) => [p.x / H, p.y / H, -1, 0])].slice(0, 4);
    while (hands.length < 4) hands.push([0, 0, 0, 0]);

    const sharp = Math.min(kit.stage.width / W, 1920 / W);
    gpu.wipe(Math.round(W * sharp), Math.round(H * sharp));
    const [from, to] = buffers;
    const count = Math.round(COUNT * it.share * (kit.slow ? 0.5 : 1));
    gl.useProgram(move.id);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, depth.id);
    gl.uniform1i(move.at.depth, 0);
    gl.uniform4f(move.at.box, x / H, y / H, w / H, h / H);
    gl.uniform4fv(move.at.hands, hands.flat());
    const numbers = { dt: Math.max(1, dt) / 1000, time: now / 1000 % 1000, aspect, pull: it.pull, fall: it.fall, bounce: it.bounce, slip: it.slip, stay: it.stay, thick: THICK };
    for (const [name, value] of Object.entries(numbers)) gl.uniform1f(move.at[name], value);
    gl.bindVertexArray(from.move);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, to.buffer);
    gl.enable(gl.RASTERIZER_DISCARD);
    gl.beginTransformFeedback(gl.POINTS);
    gl.drawArrays(gl.POINTS, 0, count);
    gl.endTransformFeedback();
    gl.disable(gl.RASTERIZER_DISCARD);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
    gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
    buffers.reverse();

    gl.useProgram(show.id);
    for (const [name, value] of Object.entries({ aspect, wide: it.wide, long_: it.long, stay: it.stay, glow: it.glow, pixel: 1 / 900 })) gl.uniform1f(show.at[name], value);
    gl.uniform3fv(show.at.colours, it.colours);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE); // light on light
    gl.bindVertexArray(to.show);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
    gl.bindVertexArray(null);
  }

  function draw(g, now, dt) {
    const it = KINDS[kind];
    const { width: W, height: H } = kit;
    look();
    if (!kit.camera && seen) { seen = null; gpu.fillBytes(depth, { width: 1, height: 1, data: new Uint8Array(1) }); }
    if (it.burns) burn(now, dt); else drops(now, dt);
    pops = pops.filter((p) => --p.frames > 0);

    // A darker room, or you would not see them.
    g.fillStyle = `rgba(3, 8, 20, ${kit.camera ? it.dark : 0.75})`;
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = 'lighter';
    if (it.burns) {
      g.imageSmoothingEnabled = false; // squares, as in the game
      g.globalCompositeOperation = 'source-over';
      g.drawImage(embers, 0, 0, embers.width * CELL, embers.height * CELL);
      g.imageSmoothingEnabled = true;
    } else g.drawImage(gpu.canvas, 0, 0, W, H);
    g.globalCompositeOperation = 'source-over';

    if (kit.camera && eyes === 'loading') {
      // Not in the usual place for messages, because that may be teaching you to pinch.
      g.font = kit.look.font.replace(/\d+px/, '15px');
      g.textAlign = 'right';
      g.fillStyle = '#fff';
      g.fillText(`Learning how far away things are: ${Math.round(loading * 100)}%`, W - 14, kit.floor - 14);
      g.textAlign = 'left';
    }
    if (seen) ring(now);
    rings = rings.filter((r) => now - r.t < 450);
    g.lineWidth = 1.5;
    for (const r of rings) {
      const u = (now - r.t) / 450;
      g.strokeStyle = `rgba(255, 255, 255, ${0.8 * (1 - u)})`;
      g.beginPath();
      g.ellipse(r.x, r.y, (4 + 26 * u) * (0.5 + r.z), (2 + 10 * u) * (0.5 + r.z), 0, 0, 7);
      g.stroke();
    }
  }

  const hint = () => (kit.camera ? 'Pinch and hold to gather it. Open your hand to let it burst.' : 'Hold the mouse button to gather it. With the camera it lands on you.');

  const mode = {
    start() {
      kit.choice('Effect', 'rain', Object.fromEntries(Object.entries(KINDS).map(([id, { name }]) => [id, name])), (id) => { kind = id; scatter(); });
      if (!eyes) wake();
    },
    stop() { gathering.clear(); pops = []; rings = []; },
    hint, draw, pointer,
    clear: scatter,
    get state() { return { kind, eyes, seen, gathering, took }; },
  };
  return mode;
};
