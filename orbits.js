// The solar system of Planets, without a page: orbits, what you do with a planet, when two touch and what is left of them.
// Everything moves in one flat plane (x to the right, z towards you). Sizes and distances are squeezed: at the real scale the
// Earth would be smaller than a pixel.
(function (root) {
  'use strict';
  const PULL = 2.35; // of the sun: the Earth goes round in about 24 seconds, the others follow from Kepler's third law
  const EDGE = 12; // further out a planet turns back
  const GENTLE = 0.7; // let go slower than this and a planet goes round from where it is
  const THROW = 0.3; // how much of the speed of your hand a planet takes along
  const FASTEST = 3;
  const STEP = 1 / 120;

  // layer: its map. kind: 0 rock, 1 gas, 2 star. lean: of its axis, in degrees. day: seconds for one turn here.
  // under: two colours of the rock or gas below the surface. air: the glow along its edge.
  const BODIES = [
    { id: 'sun', name: 'the Sun', r: 1, orbit: 0, kind: 2, lean: 7, day: 60, under: [[1, 0.5, 0.2], [1, 0.7, 0.3]], air: [0, 0, 0] },
    { id: 'mercury', name: 'Mercury', r: 0.24, orbit: 1.6, kind: 0, lean: 0, day: 40, under: [[0.16, 0.13, 0.12], [0.33, 0.27, 0.23]], air: [0, 0, 0] },
    { id: 'venus', name: 'Venus', r: 0.36, orbit: 2.35, kind: 0, lean: 177, day: 50, under: [[0.2, 0.12, 0.07], [0.42, 0.27, 0.14]], air: [0.95, 0.75, 0.4] },
    { id: 'earth', name: 'Earth', r: 0.38, orbit: 3.25, kind: 0, lean: 23, day: 14, under: [[0.14, 0.1, 0.08], [0.34, 0.24, 0.17]], air: [0.3, 0.55, 1] },
    { id: 'mars', name: 'Mars', r: 0.28, orbit: 4.05, kind: 0, lean: 25, day: 14, under: [[0.2, 0.09, 0.05], [0.42, 0.2, 0.11]], air: [0.5, 0.3, 0.2] },
    { id: 'jupiter', name: 'Jupiter', r: 0.8, orbit: 5.35, kind: 1, lean: 3, day: 9, under: [[0.45, 0.28, 0.16], [0.8, 0.62, 0.42]], air: [0.6, 0.45, 0.3] },
    { id: 'saturn', name: 'Saturn', r: 0.66, orbit: 7.7, kind: 1, lean: 27, day: 9, under: [[0.5, 0.36, 0.18], [0.85, 0.7, 0.44]], air: [0.6, 0.5, 0.3], ring: true },
    { id: 'uranus', name: 'Uranus', r: 0.5, orbit: 9.75, kind: 1, lean: 98, day: 11, under: [[0.15, 0.4, 0.48], [0.4, 0.72, 0.78]], air: [0.4, 0.75, 0.85] },
    { id: 'neptune', name: 'Neptune', r: 0.48, orbit: 10.9, kind: 1, lean: 28, day: 11, under: [[0.05, 0.14, 0.5], [0.2, 0.4, 0.85]], air: [0.25, 0.45, 1] },
  ].map((body, layer) => ({ ...body, layer }));

  const round = (r) => Math.sqrt(PULL / r); // the speed of a circle

  function createSystem() {
    let bodies = [];
    let rest = 0;

    function reset() {
      bodies = BODIES.map((b, i) => {
        const at = i * 2.4 + 0.5; // the golden angle: nobody starts behind somebody else
        const [c, s] = [Math.cos(at), Math.sin(at)];
        const v = b.orbit ? round(b.orbit) : 0;
        return { ...b, x: b.orbit * c, z: b.orbit * s, vx: -v * s, vz: v * c, turn: i, held: false, loose: false, big: 1, heat: 0, scar: null, trace: [] };
      });
    }

    const size = (b) => b.r * b.big;

    function advance(dt) {
      for (const b of bodies) {
        b.turn += dt / b.day * Math.PI * 2;
        b.heat *= Math.exp(-dt / 25);
        b.big += ((b.held ? 1.5 : 1) - b.big) * (1 - Math.exp(-dt * 7));
        if (b.held || b.kind === 2) continue;
        const d = Math.hypot(b.x, b.z) || 1e-6;
        let pull = -PULL / (d * d * d + 0.05);
        if (d > EDGE) pull -= (d - EDGE) * 0.8 / d;
        b.vx += b.x * pull * dt;
        b.vz += b.z * pull * dt;
        if (b.loose) {
          // A planet that was thrown hard slows down until the sun can keep it.
          const [v, most] = [Math.hypot(b.vx, b.vz), 1.25 * round(Math.max(d, 1))];
          if (v > most) { const k = 1 - Math.min(1, dt * 0.9) * (1 - most / v); b.vx *= k; b.vz *= k; }
          for (const other of bodies) {
            if (other === b || other.kind === 2) continue;
            const [dx, dz] = [other.x - b.x, other.z - b.z];
            const gap = Math.hypot(dx, dz) || 1e-6;
            const near = size(b) + size(other);
            // Just missing each other is no fun: close by they pull.
            if (gap < near * 2.2) { b.vx += dx / gap * 2.4 * dt; b.vz += dz / gap * 2.4 * dt; }
          }
        }
        b.x += b.vx * dt;
        b.z += b.vz * dt;
      }
    }

    // Two that touch, the largest first, or null.
    function touching() {
      for (let i = 0; i < bodies.length; i++) {
        for (let j = i + 1; j < bodies.length; j++) {
          const [a, b] = [bodies[i], bodies[j]];
          if (Math.hypot(a.x - b.x, a.z - b.z) < size(a) + size(b)) return a.r >= b.r ? [a, b] : [b, a];
        }
      }
      return null;
    }

    // Moves everything on and returns two planets that hit each other, if any.
    function step(seconds) {
      rest = Math.min(rest + seconds, 0.1);
      while (rest >= STEP) {
        rest -= STEP;
        advance(STEP);
        const hit = touching();
        if (hit) { rest = 0; return hit; }
      }
      return null;
    }

    function take(b) { b.held = true; b.trace = []; }
    function move(b, x, z, t) {
      b.trace.push({ x, z, t });
      while (t - b.trace[0].t > 120) b.trace.shift();
      const [from, seconds] = [b.trace[0], (t - b.trace[0].t) / 1000];
      b.x = x;
      b.z = z;
      b.vx = seconds > 0.02 ? (x - from.x) / seconds * THROW : 0;
      b.vz = seconds > 0.02 ? (z - from.z) / seconds * THROW : 0;
    }
    function drop(b, t) {
      b.held = false;
      if (!b.trace.length || t - b.trace.at(-1).t > 120) b.vx = b.vz = 0;
      const speed = Math.hypot(b.vx, b.vz);
      const d = Math.hypot(b.x, b.z) || 1e-6;
      b.loose = speed >= GENTLE;
      if (b.loose) { const k = Math.min(1, FASTEST / speed); b.vx *= k; b.vz *= k; }
      else [b.vx, b.vz] = [-b.z / d * round(d), b.x / d * round(d)];
    }

    // What is left: one body with the mass and the momentum of both. Returns it.
    function merge(big, small, scar = null) {
      const [m, n] = [big.r ** 3, small.r ** 3];
      const share = n / (m + n);
      Object.assign(big, { held: false, loose: big.kind !== 2, heat: 1, scar });
      bodies = bodies.filter((b) => b !== small);
      if (big.kind === 2) return big; // the Sun does not notice
      for (const k of ['x', 'z', 'vx', 'vz']) big[k] += (small[k] - big[k]) * share;
      big.r = Math.cbrt(m + n);
      if (share > 0.12) {
        big.name = [big.name, small.name].join(' and ').replace(/What is left of |,? and (?=.* and )/g, (found) => (found.startsWith('What') ? '' : ', '));
        big.name = `What is left of ${big.name}`;
        if (big.kind === 0) big.molten = true;
        big.ring = false;
      }
      return big;
    }

    reset();
    return {
      step, take, move, drop, merge, reset, size,
      get bodies() { return bodies; },
      save: () => structuredClone(bodies),
      load(then) { bodies = structuredClone(then); for (const b of bodies) b.held = false; },
    };
  }

  // How two bodies meet, for crash.js. The largest has radius 1 and mass 1 and their common centre stands still.
  // slant: 0 is straight on, 1 only just touches. speed: in times the speed at which they can escape from each other, and bodies
  // that fall together from far away never meet slower than that.
  function impactOf(big, small, size = (b) => b.r) {
    const q = size(small) / size(big);
    const mass = q ** 3;
    const away = [small.x - big.x, small.z - big.z];
    const gap = Math.hypot(...away) || 1;
    const n = gap > 1e-6 ? away.map((v) => v / gap) : [1, 0];
    const u = [small.vx - big.vx, small.vz - big.vz];
    const fast = Math.hypot(...u);
    let way = fast > 0.05 ? u.map((v) => v / fast) : n.map((v) => -v);
    const into = -(way[0] * n[0] + way[1] * n[1]);
    const side = n[0] * way[1] - n[1] * way[0];
    // Grazing would only scratch them, so it is never more than this.
    const slant = Math.sign(side) * Math.min(0.55, into > 0 ? Math.abs(side) : 0);
    const c = Math.sqrt(1 - slant * slant);
    way = [-n[0] * c - n[1] * slant, -n[1] * c + n[0] * slant];
    const escape = Math.sqrt(2 * (1 + mass) / (1 + q));
    const speed = 1.05 + 0.5 * Math.min(1, fast / 3);
    return { q, mass, n, way, slant, speed, velocity: speed * escape };
  }

  const api = { BODIES, EDGE, createSystem, impactOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirOrbits = api;
})(globalThis);
