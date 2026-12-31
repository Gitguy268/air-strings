// How your hands look on the screen. Every style draws one hand from its 21 points, over whatever is there.
(function (root) {
  'use strict';
  const FINGERS = [[1, 2, 3, 4], [5, 6, 7, 8], [9, 10, 11, 12], [13, 14, 15, 16], [17, 18, 19, 20]];
  const FLESH = [[0, 1, 2, 3, 4], [0, 5, 6, 7, 8], [0, 9, 10, 11, 12], [0, 13, 14, 15, 16], [0, 17, 18, 19, 20], [1, 5, 9, 13, 17], [2, 5], [2, 9, 1, 13]];
  const LIGHT = { x: -0.5, y: -0.85 }; // comes from the upper left, whichever way the hand turns

  const mix = (a, b, k) => ({ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k });
  const wave = (now, ms) => 0.5 + 0.5 * Math.sin(now / ms);

  // The fingers from the farthest to the nearest, so that the nearest is drawn last.
  function order({ world }) {
    if (!world) return FINGERS;
    const depth = (finger) => finger.reduce((sum, i) => sum + (world[i].z ?? 0), 0);
    return [...FINGERS].sort((a, b) => depth(b) - depth(a));
  }

  function disc(g, { x, y }, r, colour) {
    g.fillStyle = colour;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
  }

  // Draws between two points as if a were at 0, 0 and b straight to the right. `lit` is 1 when light falls on the side of negative y.
  function between(g, a, b, paint) {
    const long = Math.hypot(b.x - a.x, b.y - a.y);
    if (long < 0.5) return;
    const [ux, uy] = [(b.x - a.x) / long, (b.y - a.y) / long];
    g.save();
    g.translate(a.x, a.y);
    g.rotate(Math.atan2(uy, ux));
    paint(long, uy * LIGHT.x - ux * LIGHT.y > 0 ? 1 : -1);
    g.restore();
  }
  // From the side in the light to the side in the shade.
  function across(g, half, lit, colours) {
    const shade = g.createLinearGradient(0, -half * lit, 0, half * lit);
    colours.forEach((c, i) => shade.addColorStop(i / (colours.length - 1), c));
    return shade;
  }
  function shape(g, corners) {
    g.beginPath();
    corners.forEach(([x, y], i) => g[i ? 'lineTo' : 'moveTo'](x, y));
    g.closePath();
  }

  function flesh({ points }) {
    const path = new Path2D();
    for (const chain of FLESH) chain.forEach((i, k) => path[k ? 'lineTo' : 'moveTo'](points[i].x, points[i].y));
    return path;
  }

  // --- Exoskeleton -----------------------------------------------------------------

  const STEEL = ['#f4f8fa', '#b4bfc7', '#6b7780', '#2c343a'];
  const DARK = ['#8b959d', '#474f56', '#262b30', '#101316'];
  const AMBER = '#ffa126';

  function rod(g, a, b, half, colours) {
    between(g, a, b, (long, lit) => {
      g.fillStyle = '#0b0d0f';
      g.fillRect(-1, -half - 1.2, long + 2, 2 * half + 2.4);
      g.fillStyle = across(g, half, lit, colours);
      g.fillRect(0, -half, long, 2 * half);
    });
  }

  // One armour shell around a finger bone, with a lamp in it.
  function shell(g, a, b, wide, narrow, glow) {
    between(g, a, b, (long, lit) => {
      const c = Math.min(long * 0.22, wide * 0.6);
      const outline = [[0, -wide * 0.62], [c, -wide], [long - c, -narrow], [long, -narrow * 0.62], [long, narrow * 0.62], [long - c, narrow], [c, wide], [0, wide * 0.62]];
      shape(g, outline);
      g.fillStyle = across(g, wide, lit, STEEL);
      g.fill();
      g.lineJoin = 'round';
      g.lineWidth = 1.6;
      g.strokeStyle = '#0b0d0f';
      g.stroke();
      // The ridge along the back, a facet of its own.
      const [w, n] = [wide * 0.46, narrow * 0.46];
      shape(g, [[c * 0.9, -w], [long - c * 0.9, -n], [long - c * 0.9, n], [c * 0.9, w]]);
      g.fillStyle = across(g, w, lit, DARK);
      g.fill();
      g.lineWidth = 0.8;
      g.strokeStyle = 'rgba(255, 255, 255, 0.35)';
      g.stroke();
      g.lineCap = 'round';
      for (const [size, alpha] of [[wide * 0.42, 0.25], [wide * 0.17, 1]]) {
        g.globalAlpha = alpha * glow;
        g.strokeStyle = size < wide * 0.3 ? '#ffe2a8' : AMBER;
        g.lineWidth = size;
        g.beginPath();
        g.moveTo(long * 0.36, 0);
        g.lineTo(long * 0.64, 0);
        g.stroke();
      }
      g.globalAlpha = 1;
    });
  }

  function hub(g, at, r) {
    disc(g, at, r + 1.4, '#0b0d0f');
    const shade = g.createLinearGradient(at.x + LIGHT.x * r, at.y + LIGHT.y * r, at.x - LIGHT.x * r, at.y - LIGHT.y * r);
    STEEL.forEach((c, i) => shade.addColorStop(i / 3, c));
    disc(g, at, r, shade);
    disc(g, at, r * 0.62, '#171b1f');
    disc(g, at, r * 0.38, '#97a3ab');
  }

  function exoskeleton(g, hand, { now, closed }) {
    const { points: p, palm: s } = hand;
    const middle = mix(p[0], mix(p[5], p[17], 0.5), 0.56);
    const out = (i, k) => mix(middle, p[i], k);

    // The cuff around the wrist, in three rings.
    const wrist = mix(p[9], p[0], 1.02);
    const arm = mix(p[9], p[0], 1.62);
    for (const [from, to, half] of [[0.68, 1.1, 0.37], [0.34, 0.76, 0.35], [0, 0.42, 0.33]]) {
      between(g, mix(wrist, arm, from), mix(wrist, arm, to), (long, lit) => {
        const h = half * s;
        shape(g, [[0, -h * 0.94], [long * 0.2, -h], [long * 0.8, -h], [long, -h * 0.94], [long, h * 0.94], [long * 0.8, h], [long * 0.2, h], [0, h * 0.94]]);
        g.fillStyle = across(g, h, lit, STEEL);
        g.fill();
        g.lineWidth = 1.6;
        g.strokeStyle = '#0b0d0f';
        g.stroke();
        g.fillStyle = 'rgba(255, 161, 38, 0.9)';
        g.fillRect(long * 0.44, -h * 0.5, long * 0.14, h);
      });
    }

    // A piston to every knuckle. It slides out as the finger stretches.
    for (const i of [2, 5, 9, 13, 17]) {
      const [from, to] = [mix(p[0], p[i], 0.12), mix(p[0], p[i], 0.96)];
      rod(g, mix(from, to, 0.45), to, s * 0.026, ['#ffffff', '#cfd8dd', '#7f8b93']);
      rod(g, from, mix(from, to, 0.62), s * 0.055, DARK);
    }

    // The plate on the hand, with a lamp that grows as thumb and index close.
    const heel = mix(p[9], p[0], 1.06);
    const beside = (i) => ({ x: heel.x + (p[i].x - middle.x) * 0.42, y: heel.y + (p[i].y - middle.y) * 0.42 });
    const plate = [beside(5), mix(p[0], p[1], 0.72), out(5, 0.8), out(9, 0.76), out(13, 0.76), out(17, 0.82), beside(17)];
    const inner = plate.map((q) => mix(middle, q, 0.72));
    for (const [corners, colours] of [[plate, STEEL], [inner, DARK]]) {
      const shade = g.createLinearGradient(middle.x + LIGHT.x * s * 0.6, middle.y + LIGHT.y * s * 0.6, middle.x - LIGHT.x * s * 0.6, middle.y - LIGHT.y * s * 0.6);
      colours.forEach((c, i) => shade.addColorStop(i / 3, c));
      shape(g, corners.map((q) => [q.x, q.y]));
      g.fillStyle = shade;
      g.fill();
      g.lineJoin = 'round';
      g.lineWidth = 1.8;
      g.strokeStyle = '#0b0d0f';
      g.stroke();
    }
    g.lineWidth = 1;
    g.strokeStyle = 'rgba(255, 255, 255, 0.28)';
    g.beginPath();
    plate.forEach((q, i) => { g.moveTo(q.x, q.y); g.lineTo(inner[i].x, inner[i].y); });
    g.stroke();
    const lamp = s * (0.12 + 0.05 * closed);
    const shine = g.createRadialGradient(middle.x, middle.y, 0, middle.x, middle.y, lamp * 2.6);
    shine.addColorStop(0, `rgba(255, 190, 90, ${0.75 + 0.2 * wave(now, 420)})`);
    shine.addColorStop(1, 'rgba(255, 150, 30, 0)');
    disc(g, middle, lamp * 2.6, shine);
    disc(g, middle, lamp * 1.18, '#15181b');
    disc(g, middle, lamp, AMBER);
    disc(g, middle, lamp * 0.62, '#fff1cf');

    for (const finger of order(hand)) {
      const thumb = finger[0] === 1;
      const chain = thumb ? finger.slice(1) : finger;
      const wide = s * (thumb ? 0.135 : finger[0] === 17 ? 0.1 : 0.118);
      if (thumb) shell(g, mix(p[1], p[2], 0.05), mix(p[1], p[2], 0.86), wide, wide, 0.7);
      for (let k = 0; k + 1 < chain.length; k++) {
        const [a, b] = [p[chain[k]], p[chain[k + 1]]];
        const last = k + 2 === chain.length;
        const w = wide * (1 - 0.13 * k);
        shell(g, mix(a, b, 0.1), mix(a, b, last ? 1.12 : 0.88), w, w * (last ? 0.72 : 0.9), 0.55 + 0.45 * (thumb || finger[0] === 5 ? closed : 0));
      }
      // The cables that bend the finger run over its joints.
      for (let k = 1; k + 1 < chain.length; k++) {
        const [a, joint, b] = [p[chain[k - 1]], p[chain[k]], p[chain[k + 1]]];
        g.lineCap = 'round';
        for (const [w, colour] of [[s * 0.05, '#0b0d0f'], [s * 0.026, '#ff8a1f']]) {
          g.lineWidth = w;
          g.strokeStyle = colour;
          g.beginPath();
          const [from, to] = [mix(joint, a, 0.42), mix(joint, b, 0.42)];
          g.moveTo(from.x, from.y);
          g.quadraticCurveTo(joint.x, joint.y, to.x, to.y);
          g.stroke();
        }
      }
      chain.slice(0, -1).forEach((i, k) => hub(g, p[i], wide * (k ? 0.66 : 0.86)));
    }
  }

  // --- X-ray -------------------------------------------------------------------------

  function bone(g, a, b, wide, end = false) {
    between(g, a, b, (long) => {
      const [h, m, e] = [wide, wide * 0.52, wide * (end ? 0.62 : 0.86)];
      const k = Math.min(h * 1.1, long * 0.3);
      g.beginPath();
      g.moveTo(h * 0.3, -h);
      g.bezierCurveTo(k * 1.4, -h, k, -m, long * 0.5, -m);
      g.bezierCurveTo(long - k, -m, long - k * 1.2, -e, long - e * 0.3, -e);
      g.bezierCurveTo(long + e * 0.35, -e, long + e * 0.35, e, long - e * 0.3, e);
      g.bezierCurveTo(long - k * 1.2, e, long - k, m, long * 0.5, m);
      g.bezierCurveTo(k, m, k * 1.4, h, h * 0.3, h);
      g.bezierCurveTo(-h * 0.35, h, -h * 0.35, -h, h * 0.3, -h);
      g.closePath();
      // Bone is thickest to look through at its edges.
      const shade = g.createLinearGradient(0, -h, 0, h);
      for (const [at, alpha] of [[0, 0.95], [0.3, 0.72], [0.5, 0.5], [0.7, 0.72], [1, 0.95]]) shade.addColorStop(at, `rgba(222, 240, 255, ${alpha})`);
      g.fillStyle = shade;
      g.fill();
      g.lineWidth = 1.3;
      g.strokeStyle = 'rgba(255, 255, 255, 0.85)';
      g.stroke();
    });
  }
  // The eight small bones of the wrist: how far to the middle knuckle, how far to the little finger, and how large.
  const WRIST = [[0.04, -0.2, 0.1], [0.05, 0, 0.09], [0.07, 0.19, 0.085], [0.11, 0.27, 0.06], [0.17, -0.27, 0.08], [0.2, -0.12, 0.075], [0.2, 0.04, 0.1], [0.2, 0.2, 0.09]];

  function xray(g, hand) {
    const { points: p, palm: s } = hand;
    const [up, side] = [{ x: p[9].x - p[0].x, y: p[9].y - p[0].y }, { x: p[17].x - p[5].x, y: p[17].y - p[5].y }];
    const at = (a, b) => ({ x: p[0].x + up.x * a + side.x * b, y: p[0].y + up.y * a + side.y * b });
    const skin = flesh(hand);
    skin.moveTo(p[0].x, p[0].y);
    const elbow = at(-0.55, 0);
    skin.lineTo(elbow.x, elbow.y);
    g.lineJoin = g.lineCap = 'round';
    for (const [w, colour] of [[0.44, 'rgba(2, 10, 26, 0.6)'], [0.34, 'rgba(24, 78, 140, 0.45)'], [0.22, 'rgba(70, 150, 220, 0.22)']]) {
      g.lineWidth = w * s;
      g.strokeStyle = colour;
      g.stroke(skin);
    }
    bone(g, at(-0.62, -0.17), at(-0.05, -0.17), s * 0.11);
    bone(g, at(-0.62, 0.17), at(-0.05, 0.17), s * 0.085);
    for (const [a, b, r] of WRIST) {
      disc(g, at(a, b), r * s, 'rgba(214, 236, 255, 0.62)');
      g.lineWidth = 1.2;
      g.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      g.stroke();
    }
    [[5, -0.2], [9, -0.05], [13, 0.09], [17, 0.22]].forEach(([i, b]) => bone(g, at(0.29, b), mix(at(0.29, b), p[i], 0.96), s * 0.068));
    for (const finger of order(hand)) {
      for (let k = 0; k < 3; k++) bone(g, mix(p[finger[k]], p[finger[k + 1]], 0.06), mix(p[finger[k]], p[finger[k + 1]], 0.95), s * (0.07 - 0.011 * k), k === 2);
    }
  }

  // --- Neon ------------------------------------------------------------------------------

  let sheet = null;
  function neon(g, hand, { now }) {
    const { points: p, palm: s } = hand;
    const edge = s * 0.45;
    const [xs, ys] = [p.map((q) => q.x), p.map((q) => q.y)];
    const [x, y] = [Math.min(...xs) - edge, Math.min(...ys) - edge];
    const [w, h] = [Math.max(...xs) + edge - x, Math.max(...ys) + edge - y];
    const SIDE = 640; // one size for ever, because making a new sheet for every picture is slow on a phone
    const sharp = Math.min(2, SIDE / Math.max(w, h));
    sheet ??= Object.assign(document.createElement('canvas'), { width: SIDE, height: SIDE });
    const o = sheet.getContext('2d');
    o.setTransform(1, 0, 0, 1, 0, 0);
    o.clearRect(0, 0, SIDE, SIDE);
    o.setTransform(sharp, 0, 0, sharp, -x * sharp, -y * sharp);
    o.lineJoin = o.lineCap = 'round';
    o.globalCompositeOperation = 'source-over';
    const body = flesh(hand);
    // The glow is a few wide faint lines, because a real blur is slow on a phone.
    for (const [more, alpha] of [[34, 0.05], [25, 0.07], [17, 0.1], [10, 0.16], [5, 0.3], [0, 1]]) {
      o.globalAlpha = alpha;
      o.lineWidth = s * 0.3 + more;
      o.stroke(body);
    }
    o.globalCompositeOperation = 'destination-out';
    o.lineWidth = s * 0.3 - 7;
    o.stroke(body);
    o.globalCompositeOperation = 'source-over';
    o.lineWidth = 2.5;
    o.globalAlpha = 0.55;
    for (const finger of FINGERS) {
      o.beginPath();
      finger.forEach((i, k) => o[k ? 'lineTo' : 'moveTo'](p[i].x, p[i].y));
      o.stroke();
    }
    o.globalAlpha = 1;
    o.globalCompositeOperation = 'source-in';
    const colours = o.createLinearGradient(x, y, x + w, y + h);
    const turn = now / 30;
    [0, 0.5, 1].forEach((at) => colours.addColorStop(at, `hsl(${(turn + 180 + at * 200) % 360} 100% 68%)`));
    o.fillStyle = colours;
    o.fillRect(x, y, w, h);
    g.drawImage(sheet, 0, 0, w * sharp, h * sharp, x, y, w, h);
  }

  // --- Cartoon glove ------------------------------------------------------------------------

  function glove(g, hand) {
    const { points: p, palm: s } = hand;
    g.lineJoin = g.lineCap = 'round';
    const line = 5;
    const stroke = (path, w) => {
      for (const [more, colour] of [[2 * line, '#16181d'], [0, '#fdfdfb']]) {
        g.lineWidth = w + more;
        g.strokeStyle = colour;
        g.stroke(path);
      }
    };
    const palm = new Path2D();
    [mix(p[0], p[2], 0.45), mix(p[0], p[5], 0.72), mix(p[0], p[9], 0.76), mix(p[0], p[13], 0.74), mix(p[0], p[17], 0.7), mix(p[0], p[17], 0.25)].forEach((q, i) => palm[i ? 'lineTo' : 'moveTo'](q.x, q.y));
    palm.closePath();
    stroke(palm, s * 0.26);
    for (const finger of order(hand)) {
      const path = new Path2D();
      const root_ = finger[0] === 1 ? mix(p[0], p[1], 0.6) : mix(p[0], p[finger[0]], 0.7);
      path.moveTo(root_.x, root_.y);
      // Through the middle of every bone, so that the finger bends like rubber.
      const chain = finger.map((i) => p[i]);
      for (let k = 0; k < 3; k++) { const m = mix(chain[k], chain[k + 1], k === 2 ? 1 : 0.5); path.quadraticCurveTo(chain[k].x, chain[k].y, m.x, m.y); }
      stroke(path, s * (finger[0] === 1 ? 0.36 : 0.31));
    }
    // The palm hides where the fingers begin.
    g.lineWidth = s * 0.26;
    g.strokeStyle = g.fillStyle = '#fdfdfb';
    g.fill(palm);
    g.stroke(palm);
    // Three seams on the back, and a rolled cuff.
    g.lineWidth = line;
    g.strokeStyle = '#16181d';
    g.beginPath();
    for (const [a, b] of [[5, 9], [9, 13], [13, 17]]) {
      const knuckle = mix(p[a], p[b], 0.5);
      const [from, to] = [mix(p[0], knuckle, 0.52), mix(p[0], knuckle, 0.86)];
      g.moveTo(from.x, from.y);
      g.lineTo(to.x, to.y);
    }
    g.stroke();
    between(g, mix(p[9], p[0], 1.08), mix(p[9], p[0], 1.36), (long) => {
      g.beginPath();
      g.roundRect(0, -s * 0.42, Math.max(long, s * 0.2), s * 0.84, s * 0.12);
      g.fillStyle = '#fdfdfb';
      g.fill();
      g.stroke();
    });
  }

  // --- Hologram ---------------------------------------------------------------------------------

  function hologram(g, hand, { now }) {
    const { points: p, palm: s } = hand;
    const ys = p.map((q) => q.y);
    const [top, bottom] = [Math.min(...ys) - s * 0.3, Math.max(...ys) + s * 0.4];
    const scan = top + (bottom - top) * (now / 1700 % 1);
    // Every bone becomes a small cage: two corners on each side of its joints.
    const cage = [];
    for (const finger of FINGERS) {
      let before = null;
      finger.forEach((i, k) => {
        const [a, b] = [p[finger[Math.max(0, k - 1)]], p[finger[Math.min(3, k + 1)]]];
        const long = Math.hypot(b.x - a.x, b.y - a.y) || 1;
        const w = s * (0.12 - 0.018 * k);
        const [nx, ny] = [-(b.y - a.y) / long * w, (b.x - a.x) / long * w];
        const now_ = [{ x: p[i].x + nx, y: p[i].y + ny }, p[i], { x: p[i].x - nx, y: p[i].y - ny }];
        cage.push([now_[0], now_[2]]);
        if (before) cage.push([before[0], now_[0]], [before[2], now_[2]], [before[1], now_[1]], [before[0], now_[1]], [before[2], now_[1]]);
        before = now_;
      });
    }
    for (const [a, b] of [[0, 1], [0, 5], [0, 9], [0, 13], [0, 17], [5, 9], [9, 13], [13, 17], [1, 5], [1, 9], [2, 5]]) cage.push([p[a], p[b]]);
    g.lineJoin = g.lineCap = 'round';
    const body = flesh(hand);
    g.lineWidth = s * 0.27;
    g.strokeStyle = `rgba(40, 200, 255, ${0.13 + 0.04 * wave(now, 90)})`;
    g.stroke(body);
    for (const [w, alpha] of [[5, 0.16], [1.3, 0.9]]) {
      g.beginPath();
      for (const [a, b] of cage) { g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); }
      g.lineWidth = w;
      g.strokeStyle = `rgba(120, 232, 255, ${alpha})`;
      g.stroke();
    }
    for (const q of p) {
      const near = Math.max(0, 1 - Math.abs(q.y - scan) / (s * 0.5));
      disc(g, q, s * (0.022 + 0.04 * near), near > 0.05 ? '#ffffff' : '#9cf0ff');
    }
    const xs = p.map((q) => q.x);
    const [left, right] = [Math.min(...xs) - s * 0.25, Math.max(...xs) + s * 0.25];
    const beam = g.createLinearGradient(0, scan - s * 0.35, 0, scan);
    beam.addColorStop(0, 'rgba(120, 232, 255, 0)');
    beam.addColorStop(1, 'rgba(120, 232, 255, 0.28)');
    g.fillStyle = beam;
    g.fillRect(left, scan - s * 0.35, right - left, s * 0.35);
    g.fillStyle = 'rgba(210, 250, 255, 0.85)';
    g.fillRect(left, scan, right - left, 1.4);
  }

  // --- Fire ----------------------------------------------------------------------------------------

  const burning = new WeakMap(); // hand → { flames, at }
  let glows = null;
  const FIRE = [[255, 244, 190], [255, 176, 52], [255, 92, 18], [150, 26, 10]];
  function makeGlows() {
    return FIRE.map((c) => {
      const spot = Object.assign(document.createElement('canvas'), { width: 64, height: 64 });
      const o = spot.getContext('2d');
      const shade = o.createRadialGradient(32, 32, 0, 32, 32, 32);
      shade.addColorStop(0, `rgba(${c}, 0.36)`);
      shade.addColorStop(0.4, `rgba(${c}, 0.14)`);
      shade.addColorStop(1, `rgba(${c}, 0)`);
      o.fillStyle = shade;
      o.fillRect(0, 0, 64, 64);
      return spot;
    });
  }
  function fire(g, hand, { now, calm }) {
    const { points: p, palm: s } = hand;
    glows ??= makeGlows();
    if (!burning.has(hand)) burning.set(hand, { flames: [], at: now });
    const it = burning.get(hand);
    const dt = Math.min(50, now - it.at);
    it.at = now;
    for (let n = (calm ? 0.1 : 0.55) * dt; n > 0; n--) {
      if (n < 1 && Math.random() > n) break;
      const chain = FLESH[Math.floor(Math.random() * 5)];
      const k = Math.floor(Math.random() ** 0.75 * 4); // more towards the fingertips
      const from = mix(p[chain[k]], p[chain[k + 1]], Math.random());
      it.flames.push({ x: from.x + (Math.random() - 0.5) * s * 0.16, y: from.y, life: 1, fade: 0.0016 + Math.random() * 0.0016, up: s * (0.0007 + Math.random() * 0.0012), size: s * (0.08 + Math.random() * 0.13), seed: Math.random() * 9 });
    }
    g.save();
    g.lineJoin = g.lineCap = 'round';
    g.lineWidth = s * 0.2;
    g.strokeStyle = 'rgba(70, 14, 4, 0.32)'; // glowing coal under the flames
    g.stroke(flesh(hand));
    g.globalCompositeOperation = 'lighter';
    for (const f of it.flames) {
      f.life -= f.fade * dt;
      f.y -= f.up * dt;
      f.x += Math.sin(now / 130 + f.seed) * 0.02 * dt;
      if (f.life <= 0) continue;
      const r = f.size * (0.5 + 0.8 * Math.sin(Math.PI * Math.sqrt(1 - f.life)));
      g.globalAlpha = Math.min(1, f.life * 1.6);
      g.drawImage(glows[Math.min(3, Math.floor((1 - f.life) * 4))], f.x - r, f.y - r * 1.25, 2 * r, 2.5 * r);
    }
    g.restore();
    it.flames = it.flames.filter((f) => f.life > 0);
  }

  const api = { exoskeleton, xray, neon, glove, hologram, fire };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirHands = api;
})(globalThis);
