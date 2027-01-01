// Two planets that hit each other, worked out on the graphics chip. Both are made of bits that pull on each other, push back when
// they are pressed together and get hot when they are stopped. The bits give their weight and speed to a grid (the FLIP method),
// so that they need not look for their neighbours. Every bit remembers where it was on its planet, so the map tears along.
// The largest planet has radius 1 and mass 1.
(function (root) {
  'use strict';
  const HALF = 3.2; // the grid goes from -HALF to HALF; further out bits only fall
  const STIFF = 12; // the speed of sound squared
  const FLIP = 0.96; // how much of its own speed a bit keeps; the rest turns into heat
  const DENSE = 3 / (4 * Math.PI); // mass in a block of 1
  const FAR = 10; // from your eye to the middle, for the perspective
  const MOST = 0.011; // the longest step that stays calm
  const WIDE = 2.5; // of a bit on the screen, in times the distance between two bits

  // The grid of 64 x 64 x 64 lies in one texture as 8 x 8 layers, and the coarse one for gravity of 16 x 16 x 16 as 4 x 4.
  const GRID = `
    const float HALF = ${HALF};
    vec4 cell(sampler2D s, ivec3 c) {
      if (any(lessThan(c, ivec3(0))) || any(greaterThan(c, ivec3(63)))) return vec4(0);
      return texelFetch(s, ivec2(c.x + (c.z & 7) * 64, c.y + (c.z >> 3) * 64), 0);
    }
    vec4 between(sampler2D s, vec3 p, float n, float side) {
      vec3 g = (p / HALF * .5 + .5) * n;
      if (any(lessThan(g, vec3(.5))) || any(greaterThan(g, vec3(n - .5)))) return vec4(0);
      float z = g.z - .5, k = min(floor(z), n - 2.);
      vec2 a = (vec2(mod(k, side), floor(k / side)) * n + g.xy) / (n * side);
      vec2 b = (vec2(mod(k + 1., side), floor((k + 1.) / side)) * n + g.xy) / (n * side);
      return mix(textureLod(s, a, 0.), textureLod(s, b, 0.), z - k);
    }
    vec4 grid(sampler2D s, vec3 p) { return between(s, p, 64., 8.); }`;
  const START = `#version 300 es
    precision highp float;
    precision highp int;
    precision highp sampler2D;
    ${GRID}`;
  const BIT = `
    layout(location = 0) in vec4 a; // place, heat in 1000 K
    layout(location = 1) in vec4 b; // speed, which planet
    layout(location = 2) in vec4 c; // where it was on its planet (the surface is 1, a ring further out), its own random number
    uniform vec2 share; // how much of a cell one bit of each planet fills
    uniform vec2 star;
    bool ring() { return dot(c.xyz, c.xyz) > 1.1; }`;
  // To the screen: bits nearer to you are larger.
  const VIEW = `
    uniform vec3 way[3];
    uniform vec2 middle, pixels; // in pixels, y down
    uniform float unit;
    vec3 turned(vec3 p) { return vec3(dot(way[0], p), dot(way[1], p), dot(way[2], p)); }
    vec4 onScreen(vec3 q, out float near) {
      near = ${FAR.toFixed(1)} / max(6.5, ${FAR.toFixed(1)} - q.z);
      vec2 at = middle + vec2(q.x, -q.y) * unit * near;
      return vec4(at.x / pixels.x * 2. - 1., 1. - at.y / pixels.y * 2., clamp(-q.z / 12., -1., 1.), 1);
    }`;

  function createCrash(gpu, count) {
    const { gl, link } = gpu;
    if (!gpu.floats) throw new Error('This browser cannot draw into floating point textures');

    const give = link(`${START}${BIT}
      flat out vec4 gives;
      flat out vec3 corner; // the first of four cells in the texture, and the share of this layer
      flat out vec2 part;
      void main() {
        vec3 g = (a.xyz / HALF * .5 + .5) * 64. - .5;
        vec3 k = floor(g), f = g - k;
        float layer = k.z + float(gl_InstanceID);
        gl_PointSize = 2.;
        if (any(lessThan(k, vec3(0))) || any(greaterThan(k, vec3(62)))) { gl_Position = vec4(3, 3, 3, 1); return; }
        corner = vec3(vec2(mod(layer, 8.), floor(layer / 8.)) * 64. + k.xy, gl_InstanceID == 0 ? 1. - f.z : f.z);
        part = f.xy;
        float w = (b.w < .5 ? share.x : share.y) * (ring() ? .03 : 1.);
        gives = vec4(b.xyz, 1) * w;
        gl_Position = vec4((corner.xy + 1.) / 512. * 2. - 1., 0, 1);
      }`, `#version 300 es
      precision highp float;
      flat in vec4 gives;
      flat in vec3 corner;
      flat in vec2 part;
      out vec4 result;
      void main() {
        vec2 second = step(.5, floor(gl_FragCoord.xy) - corner.xy);
        vec2 w = mix(1. - part, part, second);
        result = gives * corner.z * w.x * w.y;
      }`);

    // Mass in large cells, then what every large cell pulls on every other.
    const gather = gpu.program(`
      uniform sampler2D before;
      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        ivec3 c = ivec3(at & 15, (at.y >> 4) * 4 + (at.x >> 4)) * 4;
        float sum = 0.;
        for (int z = 0; z < 4; z++) for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) {
          ivec3 q = c + ivec3(x, y, z);
          sum += texelFetch(before, ivec2(q.x + (q.z & 7) * 64, q.y + (q.z >> 3) * 64), 0).a;
        }
        result = vec4(sum, 0, 0, 1);
      }`);
    const attract = gpu.program(`
      uniform sampler2D masses;
      uniform float weight; // of one full small cell
      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        vec3 me = vec3(at & 15, (at.y >> 4) * 4 + (at.x >> 4));
        vec3 sum = vec3(0);
        for (int y = 0; y < 64; y++) for (int x = 0; x < 64; x++) {
          float m = texelFetch(masses, ivec2(x, y), 0).r;
          if (m <= 0.) continue;
          vec3 d = vec3(x & 15, y & 15, (y >> 4) * 4 + (x >> 4)) - me;
          float q = dot(d, d) + .3;
          sum += d * m / (q * sqrt(q));
        }
        result = vec4(sum * weight / ${((HALF / 8) ** 2).toFixed(4)}, 1);
      }`);
    // What a cell does to the speed of everything in it, and how fast it is pressed together.
    const push = gpu.program(`${GRID}
      uniform sampler2D before, gravity;
      float press(float full) { float x = max(0., full - 1.); return ${STIFF.toFixed(1)} * (x + x * x * 2.); }
      void main() {
        ivec2 at = ivec2(gl_FragCoord.xy);
        ivec3 c = ivec3(at & 63, (at.y >> 6) * 8 + (at.x >> 6));
        vec4 me = cell(before, c);
        vec3 slope = vec3(0);
        float apart = 0.;
        for (int i = 0; i < 3; i++) {
          ivec3 e = ivec3(i == 0, i == 1, i == 2);
          vec4 p = cell(before, c + e), m = cell(before, c - e);
          slope[i] = press(p.a) - press(m.a);
          if (p.a > .2 && m.a > .2) apart += p[i] / p.a - m[i] / m.a;
        }
        const float two = ${(4 * HALF / 64).toFixed(4)};
        vec3 pull = between(gravity, ((vec3(c) + .5) / 64. * 2. - 1.) * HALF, 16., 4.).xyz;
        vec3 by = -slope / two / max(me.a, .6);
        result = vec4(pull + by * min(1., 60. / (length(by) + 1e-4)), apart / two);
      }`);
    const move = link(`${START}${BIT}
      out vec4 newA, newB;
      uniform sampler2D before, change;
      uniform float dt, mass, warm;
      void main() {
        vec3 p = a.xyz, v = b.xyz;
        float heat = a.w, mine = b.w < .5 ? star.x : star.y;
        bool inside = all(lessThan(abs(p), vec3(HALF * .9)));
        vec4 all_ = inside ? grid(before, p) : vec4(0);
        vec4 by = inside ? grid(change, p) : vec4(-p * mass / pow(dot(p, p) + .3, 1.5), 0);
        v += by.xyz * dt;
        float full = all_.a;
        if (full > .02) {
          // Towards the speed of what is around it. What gets lost becomes heat.
          vec3 common_ = all_.xyz / full + by.xyz * dt;
          // Stuff that is crushed sticks to what is around it, so it does not spring back.
          float stick = min(.5, ((1. - ${FLIP}) * smoothstep(.1, .7, full) + .22 * smoothstep(1.02, 1.3, full)) * dt / .008);
          vec3 off = v - common_;
          v -= off * stick;
          heat += dot(off, off) * stick * 4. * warm;
          float squeeze = max(0., -by.w - .25);
          if (full > .7) heat += squeeze * squeeze * dt * .5 * warm;
        }
        // It only cools where it can shine into space.
        float open_ = 1. - smoothstep(.25, .95, full);
        heat -= (.012 + .45 * open_) * dt * pow(max(heat - .25, 0.), 2.2) * .5;
        if (star.x > .5 && full > .6) heat += 6. * dt; // and it melts what falls in
        // A star makes its own heat, but not in what it loses.
        newA = vec4(p + v * dt, clamp(heat, mine > .5 && full > .5 ? 5.5 : 0., 6.));
        newB = vec4(v, b.w);
      }`, '#version 300 es\nvoid main() {}', ['newA', 'newB']);

    // Which way a bit faces: where there is less of everything.
    const SEEN = `${START}${BIT}${VIEW}
      uniform sampler2D before;
      uniform vec2 broad; // of a bit, per planet
      const float e = ${(2 * HALF / 64 * 0.9).toFixed(4)};
      vec3 facing(vec3 p, out float around) {
        vec3 n; around = 0.;
        for (int i = 0; i < 3; i++) {
          vec3 d = vec3(i == 0, i == 1, i == 2) * e;
          float x = grid(before, p + d).a, y = grid(before, p - d).a;
          n[i] = y - x; around += (x + y) / 6.;
        }
        return n;
      }
      bool hidden(vec3 n, float around) {
        float long_ = length(n);
        return (around > .9 && long_ < .28) || (around > .3 && dot(n, way[2]) < -.45 * long_ && long_ > .3);
      }
      float breadth(float around) { return (b.w < .5 ? broad.x : broad.y) * (ring() ? .3 : mix(.05 + .17 * fract(c.w * 37.) * fract(c.w * 91.), 1., smoothstep(.06, .45, around))); }`;
    const front = link(`${SEEN}
      flat out vec2 about;
      void main() {
        float around, near;
        vec3 n = facing(a.xyz, around), q = turned(a.xyz);
        gl_Position = onScreen(q, near);
        gl_PointSize = max(1., 2. * breadth(around) * .5 * unit * near);
        about = vec2(q.z, b.w + 1.);
        if (hidden(n, around)) gl_Position = vec4(3, 3, 3, 1);
      }`, `#version 300 es
      precision highp float;
      flat in vec2 about;
      out vec4 result;
      void main() {
        vec2 d = gl_PointCoord * 2. - 1.;
        if (dot(d, d) > 1.) discard;
        result = vec4(about, 0, 1);
      }`);
    const skin = link(`${SEEN}
      flat out vec4 was, turnedTo;
      flat out vec4 about; // depth, planet, size, how full it is here
      void main() {
        float around, near;
        vec3 n = facing(a.xyz, around), q = turned(a.xyz);
        gl_Position = onScreen(q, near);
        float size = breadth(around);
        gl_PointSize = max(1.5, 2. * size * unit * near);
        was = vec4(c.xyz, a.w);
        turnedTo = vec4(turned(n) * 2.5, around);
        about = vec4(q.z, b.w + 1., size, around);
        if (hidden(n, around)) gl_Position = vec4(3, 3, 3, 1);
      }`, `#version 300 es
      precision highp float;
      uniform sampler2D first;
      flat in vec4 was, turnedTo, about;
      layout(location = 0) out vec4 place;
      layout(location = 1) out vec4 facing;
      layout(location = 2) out vec4 more;
      void main() {
        vec2 d = gl_PointCoord * 2. - 1.;
        float far = dot(d, d);
        vec4 top = texelFetch(first, ivec2(gl_FragCoord.xy), 0);
        if (far > 1. || (top.a > .5 && (abs(top.y - about.y) > .5 || top.x - about.x > about.z * 2.))) discard;
        float w = exp(-far * 3.) - .049;
        vec3 ball = vec3(d.x, -d.y, sqrt(1. - far)) * mix(.5, .05, smoothstep(.1, .45, about.w));
        place = vec4(was.xyz * w, w);
        facing = vec4((turnedTo.xyz + ball) * w, was.w * w);
        more = vec4(turnedTo.w, about.y, about.x, dot(was.xyz, was.xyz)) * w;
      }`);
    // Glowing vapour and dust around it.
    const cloud = link(`${SEEN}
      uniform vec3 dust[2];
      uniform vec3 sunlight;
      flat out vec4 colour;
      flat out float depth;
      vec3 hot(float t) {
        vec3 c = vec3(1., clamp(.39 * log(t * 10.) - .632, 0., 1.), t < 1.9 ? 0. : clamp(.543 * log(t * 10. - 10.) - 1.196, 0., 1.));
        float k = t * .45; k *= k * k;
        return c * c * k / (1. + k * .16);
      }
      void main() {
        float around, near;
        facing(a.xyz, around);
        vec3 q = turned(a.xyz);
        gl_Position = onScreen(q, near);
        float thin = (1. - smoothstep(.12, .55, around)) * smoothstep(.0, .05, around); // one lone bit is only a spark
        float size = mix(.07, .2, fract(c.w * 7.3)) * (.6 + .5 * smoothstep(.8, 4., a.w));
        gl_PointSize = min(2. * size * unit * near, 220.);
        // The same light spread over a wider puff is thinner.
        float k = thin * (b.w < .5 ? broad.x : broad.y) * 9. * (ring() ? .1 : 1.);
        vec3 dusty = (b.w < .5 ? dust[0] : dust[1]) * (.25 + .5 * max(0., dot(normalize(a.xyz + 1e-4), sunlight)));
        float cold = 1. - smoothstep(1.2, 2.6, a.w);
        vec3 shine = hot(max(a.w, .3));
        if ((b.w < .5 ? star.x : star.y) > .5) { shine = vec3(1., .42, .1) * min(6., dot(shine, vec3(.6))); k *= .45; }
        colour = vec4(shine * .05 * k + dusty * .05 * k * cold, .05 * k * (.25 + .75 * cold));
        depth = q.z;
        if (thin < .02 || all(lessThan(colour, vec4(.0004)))) gl_Position = vec4(3, 3, 3, 1);
      }`, `#version 300 es
      precision highp float;
      uniform sampler2D first;
      uniform vec2 whole;
      flat in vec4 colour;
      flat in float depth;
      out vec4 result;
      void main() {
        vec2 d = gl_PointCoord * 2. - 1.;
        float far = dot(d, d);
        if (far > 1.) discard;
        vec4 top = textureLod(first, gl_FragCoord.xy / whole, 0.);
        float before = top.a > .5 ? smoothstep(-.12, .12, depth - top.x) : 1.;
        result = colour * (1. - far) * (1. - far) * before;
      }`);

    // --- The bits ------------------------------------------------------------------------------------

    const fixed = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, fixed);
    gl.bufferData(gl.ARRAY_BUFFER, count * 16, gl.STATIC_DRAW);
    const buffers = [0, 1].map(() => {
      const buffer = gl.createBuffer();
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, count * 32, gl.DYNAMIC_COPY);
      const array = gl.createVertexArray();
      gl.bindVertexArray(array);
      for (const place of [0, 1]) { gl.enableVertexAttribArray(place); gl.vertexAttribPointer(place, 4, gl.FLOAT, false, 32, place * 16); }
      gl.bindBuffer(gl.ARRAY_BUFFER, fixed);
      gl.enableVertexAttribArray(2);
      gl.vertexAttribPointer(2, 4, gl.FLOAT, false, 16, 0);
      return { buffer, array };
    });
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    const feedback = gl.createTransformFeedback();

    const before = gpu.texture({ width: 512, height: 512, float: true });
    const change = gpu.texture({ width: 512, height: 512, float: true });
    const masses = gpu.texture({ width: 64, height: 64, float: true, near: true });
    const gravity = gpu.texture({ width: 64, height: 64, float: true });
    let now = null; // what both planets are made of
    let film = null;

    // planets: two of { at, speed, axis (three rows that turn the room to the planet), q (radius), kind, ring }.
    function begin(planets) {
      const sizes = planets.map(({ q }) => q ** 3);
      const least = Math.max(0.16, sizes[1] / (sizes[0] + sizes[1]));
      const counts = [count - Math.round(count * least), Math.round(count * least)];
      const state = new Float32Array(count * 8);
      const places = new Float32Array(count * 4);
      // Evenly spread, without the clumps of chance (the R3 sequence of Martin Roberts).
      const spread = (k) => [0.8191725134, 0.6710436067, 0.5497004779].map((step) => (0.5 + step * k) % 1);
      let [i, next] = [0, 1];
      planets.forEach(({ at, speed, axis, q, kind, ring }, which) => {
        const n = counts[which];
        const rings = ring ? Math.round(n * 0.14) : 0;
        counts[which] = n - rings;
        for (let k = 0; k < n; k++, i++) {
          let [u, v, w] = k < rings ? [Math.random(), Math.random(), Math.random()] : spread(next++);
          const turn = v * Math.PI * 2;
          const was = [0, 0, 0];
          let own = [0, 0, 0]; // speed in its own ring
          let heat;
          if (k < rings) {
            const r = Math.sqrt(1.55 + u * 3.5);
            was[0] = r * Math.cos(turn); was[1] = (w - 0.5) * 0.01; was[2] = r * Math.sin(turn);
            const round = Math.sqrt(sizes[which] / (r * q));
            own = [-Math.sin(turn) * round, 0, Math.cos(turn) * round];
            heat = 0.1;
          } else {
            while (Math.hypot(u - 0.5, v - 0.5, w - 0.5) > 0.5) [u, v, w] = spread(next++);
            [u, v, w].forEach((x, j) => { was[j] = x * 2 - 1; });
            const r = Math.hypot(...was);
            // Inside it is hot already. Gas has no crust.
            heat = kind === 2 ? 5.8 : kind === 1 ? 0.25 + 2.2 * Math.max(0, 0.9 - r) : r > 0.95 ? 0.3 : 0.9 + 2.4 * (0.95 - r);
          }
          const out = (p) => [0, 1, 2].map((j) => axis[0][j] * p[0] + axis[1][j] * p[1] + axis[2][j] * p[2]);
          const [p, s] = [out(was), out(own)];
          state.set([at[0] + p[0] * q, at[1] + p[1] * q, at[2] + p[2] * q, heat, speed[0] + s[0], speed[1] + s[1], speed[2] + s[2], which], i * 8);
          places.set([...was, (k * 0.6180339887) % 1], i * 4);
        }
      });
      for (const [buffer, data] of [[buffers[0].buffer, state], [fixed, places]]) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
      }
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      const block = counts.map((n, k) => 4 / 3 * Math.PI * sizes[k] / n); // the room one bit takes
      now = {
        share: block.map((v) => v / (2 * HALF / 64) ** 3), broad: block.map((v) => Math.cbrt(v) * WIDE),
        star: planets.map(({ kind }) => (kind === 2 ? 1 : 0)), mass: sizes[0] + sizes[1],
      };
    }

    function use(program, values) {
      gl.useProgram(program.id);
      let unit = 0;
      for (const [name, value] of Object.entries(values)) {
        const at = program.at[name];
        if (!at) continue;
        if (value.kind) {
          gl.activeTexture(gl.TEXTURE0 + unit);
          gl.bindTexture(value.kind, value.id);
          gl.uniform1i(at, unit++);
        } else if (!value.length) gl.uniform1f(at, value);
        else if (value.length === 2 && !value[0].length) gl.uniform2fv(at, value);
        else gl.uniform3fv(at, value.flat());
      }
    }
    const open = (frame, width, height) => {
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
      gl.viewport(0, 0, width, height);
      gl.disable(gl.SCISSOR_TEST);
      gl.clearColor(0, 0, 0, 0);
    };
    const add = (on, second = gl.ONE) => { gl[on ? 'enable' : 'disable'](gl.BLEND); gl.blendFunc(gl.ONE, second); };
    const unbind = () => { gl.bindVertexArray(null); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST); gl.bindFramebuffer(gl.FRAMEBUFFER, null); };

    const frames = new Map();
    function frameOf(made, depth = null) {
      const key = made[0];
      if (!frames.has(key)) {
        const frame = gl.createFramebuffer();
        gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
        made.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t.id, 0));
        gl.drawBuffers(made.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
        if (depth) gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, depth);
        frames.set(key, frame);
      }
      return frames.get(key);
    }

    function giveAll() {
      open(frameOf([before]), 512, 512);
      gl.clear(gl.COLOR_BUFFER_BIT);
      add(true);
      use(give, { share: now.share });
      gl.bindVertexArray(buffers[0].array);
      gl.drawArraysInstanced(gl.POINTS, 0, count, 2);
      unbind();
    }

    // Lets `time` go by. `warm` 0 keeps everything as cold as it is, for planets that have not met yet.
    function advance(time, warm = 1) {
      const steps = Math.ceil(time / MOST);
      for (let i = 0; i < steps; i++) {
        giveAll();
        // shortcut: gravity once for every two steps, it hardly changes in between. Each step if planets ever go much faster.
        if (i % 2 === 0) {
          gpu.run(gather, { size: [1, 1], before }, { to: masses });
          gpu.run(attract, { size: [1, 1], masses, weight: DENSE * (2 * HALF / 64) ** 3 }, { to: gravity });
        }
        gpu.run(push, { size: [1, 1], before, gravity }, { to: change });
        gl.bindFramebuffer(gl.FRAMEBUFFER, null); // it reads what was just drawn
        use(move, { before, change, dt: time / steps, mass: now.mass, star: now.star, warm });
        gl.bindVertexArray(buffers[0].array);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, feedback);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, buffers[1].buffer);
        gl.enable(gl.RASTERIZER_DISCARD);
        gl.beginTransformFeedback(gl.POINTS);
        gl.drawArrays(gl.POINTS, 0, count);
        gl.endTransformFeedback();
        gl.disable(gl.RASTERIZER_DISCARD);
        gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, null);
        gl.bindTransformFeedback(gl.TRANSFORM_FEEDBACK, null);
        buffers.reverse();
        unbind();
      }
    }

    // What you see of it: textures with where every point of the skin was, which way it faces, how hot it is, and the vapour.
    // view: { way, middle, unit, width, height } in pixels.
    function look({ way, middle, unit, width, height }, { dust, sunlight }) {
      if (film?.width !== width || film?.height !== height) {
        if (film) {
          for (const t of [film.first, ...film.skin, film.vapour]) { gl.deleteFramebuffer(frames.get(t)); frames.delete(t); gpu.drop(t); }
          gl.deleteRenderbuffer(film.depth);
        }
        const make = (share = 1, near = true) => gpu.texture({ width: Math.ceil(width * share), height: Math.ceil(height * share), float: true, near });
        film = { width, height, first: make(), skin: [make(), make(), make()], vapour: make(0.5, false), depth: gl.createRenderbuffer() };
        gl.bindRenderbuffer(gl.RENDERBUFFER, film.depth);
        gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, width, height);
      }
      giveAll();
      const seen = { way, middle, unit, pixels: [width, height], before, broad: now.broad, star: now.star };
      gl.bindVertexArray(buffers[0].array);
      open(frameOf([film.first], film.depth), width, height);
      gl.enable(gl.DEPTH_TEST);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      add(false);
      use(front, seen);
      gl.drawArrays(gl.POINTS, 0, count);
      gl.disable(gl.DEPTH_TEST);
      open(frameOf(film.skin), width, height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      add(true);
      use(skin, { ...seen, first: film.first });
      gl.drawArrays(gl.POINTS, 0, count);
      const { vapour } = film;
      open(frameOf([vapour]), vapour.width, vapour.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      add(true, gl.ONE_MINUS_SRC_ALPHA);
      use(cloud, { ...seen, middle: middle.map((v) => v / 2), unit: unit / 2, pixels: [vapour.width, vapour.height], first: film.first, whole: [vapour.width, vapour.height], dust, sunlight });
      gl.drawArrays(gl.POINTS, 0, count);
      unbind();
      const [place, facing, more] = film.skin;
      return { place, facing, more, vapour, before };
    }

    // Where most of it lies: the middle of what is left.
    function heart() {
      const all = bits();
      let at = [0, 0, 0];
      for (const reach of [2.2, 1.5, 1.2, 1.2]) {
        const sum = [0, 0, 0, 0];
        for (let i = 0; i < all.length; i += 8) {
          if (Math.hypot(all[i] - at[0], all[i + 1] - at[1], all[i + 2] - at[2]) > reach) continue;
          const w = now.share[all[i + 7]];
          for (let k = 0; k < 3; k++) sum[k] += all[i + k] * w;
          sum[3] += w;
        }
        if (sum[3]) at = sum.slice(0, 3).map((v) => v / sum[3]);
      }
      return at;
    }

    // The bits themselves, eight numbers each: place, heat, speed, which planet.
    function bits() {
      const all = new Float32Array(count * 8);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffers[0].buffer);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, all);
      gl.bindBuffer(gl.ARRAY_BUFFER, null);
      return all;
    }

    return { begin, advance, look, heart, bits };
  }

  root.AirCrash = { createCrash, GRID, FAR };
})(globalThis);
