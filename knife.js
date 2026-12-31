// A flat hand as a knife: where the plane through your palm cuts a scan. Vectors are [x, y, z] as you see them on the screen:
// x to the right, y up and z out of the screen towards you. The scan is a box around [0, 0, 0] with a longest side of 2.
(function (root) {
  'use strict';

  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const minus = (a, b) => a.map((v, i) => v - b[i]);
  const unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };
  const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);
  const DEGREE = Math.PI / 180;
  const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(a, b))));

  // Matrices are three rows; `apply` turns a vector and `back` turns it the other way.
  const apply = (m, v) => m.map((row) => dot(row, v));
  const back = (m, v) => [0, 1, 2].map((i) => m[0][i] * v[0] + m[1][i] * v[1] + m[2][i] * v[2]);
  const times = (a, b) => a.map((row) => back(b, row));
  function turn([x, y, z], a) {
    const [s, c] = [Math.sin(a), Math.cos(a)];
    const u = 1 - c;
    return [[c + x * x * u, x * y * u - z * s, x * z * u + y * s], [y * x * u + z * s, c + y * y * u, y * z * u - x * s], [z * x * u - y * s, z * y * u + x * s, c + z * z * u]];
  }

  // MediaPipe's points in metres: x to the left in the mirrored picture, y down, z away from the camera and so towards you.
  const seen = ({ x, y, z }) => [-x, -y, z];

  // Four stretched fingers that lie in one plane with the palm. The thumb may be anywhere.
  function isFlat(world) {
    const p = world.map(seen);
    const normal = unit(cross(minus(p[5], p[0]), minus(p[17], p[0])));
    return [5, 9, 13, 17].every((base) => {
      const first = unit(minus(p[base + 1], p[base]));
      const last = unit(minus(p[base + 3], p[base + 1]));
      return dot(first, last) > 0.8 && Math.abs(dot(unit(minus(p[base + 3], p[base])), normal)) < 0.5;
    });
  }

  // How large the hand is in the picture for its real size. It grows as you reach forward, and turning the hand hardly changes it.
  function scaleOf(points, world) {
    let [flat, real] = [0, 0];
    for (const a of [0, 5, 17]) for (const b of [8, 12, 20]) {
      flat += Math.hypot(points[a].x - points[b].x, points[a].y - points[b].y);
      real += Math.hypot(world[a].x - world[b].x, world[a].y - world[b].y);
    }
    return flat / Math.max(real, 1e-6);
  }

  // Follows one flat hand. `at` is the middle of the palm as [x, y] in the units of the scan.
  function createKnife() {
    let normal = null;
    let depth = 0;
    let size = 0;
    let last = 0;
    return {
      // Returns { normal, offset }: what lies further along the normal than the offset is cut away.
      follow({ points, world }, at, t) {
        const [wrist, index, little] = [0, 5, 17].map((i) => seen(world[i]));
        let now = unit(cross(minus(index, wrist), minus(little, wrist)));
        const big = scaleOf(points, world);
        const dt = Math.min(100, t - last);
        last = t;
        if (!normal) {
          if (now[2] < 0) now = now.map((v) => -v); // cut away the side that you look at
          normal = now;
          size = big;
          depth = 0;
        } else {
          if (dot(now, normal) < 0) now = now.map((v) => -v);
          // Trembling is slow and small, turning your hand is not.
          const away = angle(now, normal) / DEGREE;
          const ease = Math.min(0.75, Math.max(0.06, away / 25)) * dt / 33;
          normal = unit(mix(normal, now, Math.min(1, ease)));
          if (normal[2] < -0.3) normal = normal.map((v) => -v);
          // Reaching forward goes deeper into the scan: a quarter closer to the camera is about half of it.
          depth += (-3.4 * Math.log(big / size) - depth) * Math.min(1, 0.35 * dt / 33);
        }
        return { normal, offset: dot(normal, [at[0], at[1], 0.45 + depth]) };
      },
      lift() { normal = null; },
    };
  }

  // Close to a straight cut it becomes one: within 7 degrees it stays straight, and up to 14 it gives way gradually.
  function snap(normal) {
    const i = [0, 1, 2].reduce((a, b) => (Math.abs(normal[b]) > Math.abs(normal[a]) ? b : a));
    const axis = [0, 0, 0];
    axis[i] = Math.sign(normal[i]);
    const away = angle(normal, axis) / DEGREE;
    if (away >= 14) return normal;
    return unit(mix(axis, normal, Math.max(0, (away - 7) * 2) / Math.max(away, 1e-3)));
  }

  // The corners, in order, of the plane inside a box that reaches from -half to half.
  function outline(normal, offset, half) {
    const corners = [];
    for (let axis = 0; axis < 3; axis++) {
      const [u, v] = [(axis + 1) % 3, (axis + 2) % 3];
      for (const a of [-1, 1]) for (const b of [-1, 1]) {
        const p = [0, 0, 0];
        [p[u], p[v]] = [a * half[u], b * half[v]];
        if (Math.abs(normal[axis]) < 1e-6) continue;
        p[axis] = (offset - dot(normal, p)) / normal[axis];
        if (Math.abs(p[axis]) <= half[axis]) corners.push(p);
      }
    }
    if (corners.length < 3) return [];
    const middle = [0, 1, 2].map((i) => corners.reduce((s, p) => s + p[i], 0) / corners.length);
    const right = unit(minus(corners[0], middle));
    const up = cross(normal, right);
    const around = (p) => Math.atan2(dot(minus(p, middle), up), dot(minus(p, middle), right));
    return corners.sort((p, q) => around(p) - around(q));
  }

  // Ways to look straight at a layer: the scan's x runs to the right of the body, y to its front and z up. The last row faces you.
  const VIEWS = {
    top: [[1, 0, 0], [0, 1, 0], [0, 0, 1]],
    front: [[-1, 0, 0], [0, 0, 1], [0, 1, 0]],
    side: [[0, 1, 0], [0, 0, 1], [1, 0, 0]],
  };

  const api = { VIEWS, dot, unit, apply, back, times, turn, angle, isFlat, createKnife, snap, outline, DEGREE };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirKnife = api;
})(globalThis);
