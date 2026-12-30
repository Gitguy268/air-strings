// Turns a line drawn in the air into a window: four straight edges if it was meant as a rectangle, else as drawn.
(function (root) {
  'use strict';

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const lengthOf = (path) => path.reduce((sum, p, i) => sum + (i ? dist(p, path[i - 1]) : 0), 0);
  const areaOf = (at) => Math.abs(at.reduce((s, p, i) => { const q = at[(i + 1) % at.length]; return s + p.x * q.y - q.x * p.y; }, 0)) / 2;

  // `count` points at equal distances along a path.
  function spread(path, count) {
    const step = lengthOf(path) / (count - 1);
    const out = [{ ...path[0] }];
    let left = step;
    for (let i = 1; i < path.length; i++) {
      let from = path[i - 1];
      let d = dist(from, path[i]);
      while (d >= left && out.length < count) {
        const k = left / d;
        from = { x: from.x + (path[i].x - from.x) * k, y: from.y + (path[i].y - from.y) * k };
        out.push(from);
        d -= left;
        left = step;
      }
      left -= d;
    }
    while (out.length < count) out.push({ ...path.at(-1) });
    return out;
  }

  // Where the line comes back closest to an earlier point, so that ends that overshoot or cross fall away.
  function close(points) {
    let best = { d: dist(points[0], points.at(-1)), from: 0, to: points.length - 1 };
    const most = Math.floor(points.length * 0.25);
    for (let i = 0; i < most; i++) {
      for (let k = points.length - most; k < points.length; k++) {
        const d = dist(points[i], points[k]);
        if (d < best.d - 2) best = { d, from: i, to: k };
      }
    }
    return points.slice(best.from, best.to + 1);
  }

  // The straight line with the least total distance to the points: a point on it and its direction.
  function fitLine(points) {
    const n = points.length;
    const mx = points.reduce((s, p) => s + p.x, 0) / n;
    const my = points.reduce((s, p) => s + p.y, 0) / n;
    let [xx, xy, yy] = [0, 0, 0];
    for (const p of points) { xx += (p.x - mx) ** 2; xy += (p.x - mx) * (p.y - my); yy += (p.y - my) ** 2; }
    const turn = Math.atan2(2 * xy, xx - yy) / 2;
    return { x: mx, y: my, dx: Math.cos(turn), dy: Math.sin(turn) };
  }

  function meet(a, b) {
    const cross = a.dx * b.dy - a.dy * b.dx;
    if (Math.abs(cross) < 0.2) return null;
    const k = ((b.x - a.x) * b.dy - (b.y - a.y) * b.dx) / cross;
    return { x: a.x + a.dx * k, y: a.y + a.dy * k };
  }

  const offLine = (p, l) => Math.abs((p.x - l.x) * l.dy - (p.y - l.y) * l.dx);

  // Splits the loop at four points and moves them until the four straight pieces fit best.
  function fourSides(loop) {
    const n = loop.length;
    const piece = (from, to) => { const out = []; for (let i = from; i !== to; i = (i + 1) % n) out.push(loop[i]); return out; };
    const cost = (from, to) => {
      const part = piece(from, to);
      if (part.length < 5) return Infinity;
      const line = fitLine(part);
      return part.reduce((s, p) => s + offLine(p, line) ** 2, 0);
    };
    let best = null;
    for (let start = 0; start < n / 4; start += 3) {
      let cuts = [0, 1, 2, 3].map((k) => (start + Math.round(k * n / 4)) % n);
      const total = () => cuts.reduce((s, c, i) => s + cost(c, cuts[(i + 1) % 4]), 0);
      let now = total();
      for (let step = Math.round(n / 10); step >= 1; step = step > 1 ? step >> 1 : 0) {
        for (let again = true; again;) {
          again = false;
          for (let i = 0; i < 4; i++) {
            for (const way of [-step, step]) {
              const before = cuts;
              cuts = cuts.map((c, k) => (k === i ? (c + way + n) % n : c));
              const then = total();
              if (then < now - 1e-6) { now = then; again = true; } else cuts = before;
            }
          }
        }
      }
      if (!best || now < best.cost) best = { cost: now, cuts };
    }
    const lines = best.cuts.map((c, i) => {
      const part = piece(c, best.cuts[(i + 1) % 4]);
      const trim = Math.floor(part.length * 0.12); // corners are drawn round
      return fitLine(part.slice(trim, part.length - trim));
    });
    const corners = lines.map((line, i) => meet(lines[(i + 3) % 4], line));
    if (corners.some((c) => !c)) return null;
    return { corners, off: Math.sqrt(best.cost / n) };
  }

  // How far the loop is from an ellipse of its own size, the shape a rectangle is most easily mistaken for.
  function offEllipse(loop) {
    const n = loop.length;
    const mx = loop.reduce((s, p) => s + p.x, 0) / n;
    const my = loop.reduce((s, p) => s + p.y, 0) / n;
    let [xx, xy, yy] = [0, 0, 0];
    for (const p of loop) { xx += (p.x - mx) ** 2 / n; xy += (p.x - mx) * (p.y - my) / n; yy += (p.y - my) ** 2 / n; }
    const det = xx * yy - xy * xy || 1e-9;
    const radius = (p) => Math.sqrt((yy * (p.x - mx) ** 2 - 2 * xy * (p.x - mx) * (p.y - my) + xx * (p.y - my) ** 2) / det / 2);
    const mean = loop.reduce((s, p) => s + radius(p), 0) / n;
    return Math.sqrt(loop.reduce((s, p) => s + ((radius(p) / mean - 1) * Math.hypot(p.x - mx, p.y - my)) ** 2, 0) / n);
  }

  // Returns { corners, straight } or null when the line is too short to be a window.
  function fitWindow(path, smallest = 70) {
    if (path.length < 6 || lengthOf(path) < smallest * 3) return null;
    const loop = close(spread(path, 96));
    const xs = loop.map((p) => p.x);
    const ys = loop.map((p) => p.y);
    if (Math.max(...xs) - Math.min(...xs) < smallest || Math.max(...ys) - Math.min(...ys) < smallest) return null;
    const even = spread([...loop, loop[0]], 81).slice(0, 80);
    const four = fourSides(even);
    const size = Math.sqrt(areaOf(even));
    if (four) {
      const angles = four.corners.map((c, i) => {
        const [p, q] = [four.corners[(i + 3) % 4], four.corners[(i + 1) % 4]];
        return Math.acos(((p.x - c.x) * (q.x - c.x) + (p.y - c.y) * (q.y - c.y)) / (dist(p, c) * dist(q, c) || 1)) * 180 / Math.PI;
      });
      const fair = areaOf(four.corners) / (areaOf(even) || 1);
      if (four.off < 0.05 * size && four.off < offEllipse(even) && angles.every((a) => a > 50 && a < 130) && fair > 0.8 && fair < 1.3) {
        return { corners: four.corners, straight: true };
      }
    }
    if (areaOf(even) < smallest * smallest * 0.6) return null;
    return { corners: spread([...even, even[0]], 13).slice(0, 12), straight: false };
  }

  const api = { fitWindow, areaOf, lengthOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirStrokes = api;
})(globalThis);
