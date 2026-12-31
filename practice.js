// The first time you use your hands: first the page learns how your pinch looks, then you do the real thing once.
(function (root) {
  'use strict';

  // Where to pinch and where to go from there, as shares of the picture. Tree and Table tennis explain themselves.
  const LESSONS = {
    strings: { way: [[0.32, 0.42], [0.68, 0.5]], move: 'Keep pinching and go to the ring.', last: 'Now flick a finger through the string.' },
    panes: { way: [[0.32, 0.32], [0.68, 0.66]], move: 'Keep pinching and go to the ring.' },
    vanish: { way: [[0.33, 0.34], [0.67, 0.34], [0.67, 0.68], [0.33, 0.68], [0.33, 0.34]], move: 'Keep pinching and follow the ring.' },
  };
  const NEAR = 85;
  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function create({ createFit, tell, undo, hands, size, top, known, keep, setFit, onChange }) {
    let name = null;
    let step = null; // 'learn', 'pinch', 'move', 'open', 'last' or null
    let at = 0; // the point of the way you are going to
    let learn = null;
    let learned = 0;
    let seenAt = -1;

    const points = () => {
      const { width, height } = size();
      const [high, room] = [top(), height - top()];
      return LESSONS[name].way.map(([x, y]) => ({ x: x * width, y: high + y * room }));
    };

    function go(next) {
      step = next;
      if (step === 'learn') { learn = createFit(); learned = 0; tell('Hold up one hand. Pinch thumb and index finger three times, slowly.'); }
      if (step === 'pinch') { at = 0; tell('Pinch the dot.'); }
      if (step === 'move') { at = 1; tell(LESSONS[name].move); }
      if (step === 'open') tell('Open your fingers.');
      if (step === 'last') tell(LESSONS[name].last);
    }

    function begin(mode, again = false) {
      const fresh = again || !known('pinch');
      if (!fresh && (!LESSONS[mode] || known(`practised ${mode}`))) return;
      name = mode;
      onChange(true);
      go(fresh ? 'learn' : 'pinch');
    }

    function end() {
      if (!step) return;
      if (step === 'learn' && !known('pinch')) keep('pinch', 'null'); // skipped: do not ask again, use the usual pinch
      if (LESSONS[name]) keep(`practised ${name}`, 'yes');
      step = null;
      onChange(false);
    }

    // The points between the fingers of the hands that hold, and what you do with them.
    function on(what, p) {
      if (!step || step === 'learn') return;
      if (what === 'down' && step === 'pinch' && dist(p, points()[0]) < NEAR) go('move');
      else if (what === 'move' && step === 'move' && dist(p, points()[at]) < NEAR * 0.7) {
        at++;
        if (at === points().length) go('open');
      } else if (what === 'up' && step === 'move') {
        undo();
        go('pinch');
        tell('That was too early. Pinch the dot, and keep your fingers together.');
      } else if (what === 'up' && step === 'open') {
        if (LESSONS[name].last) go('last'); else end();
      } else if (what === 'play' && step === 'last') end();
    }

    function watch() {
      const hand = [...hands()].sort((a, b) => b.palm - a.palm)[0];
      if (!hand || hand.seen === seenAt) return;
      seenAt = hand.seen;
      const { done, fit } = learn(hand.past.at(-1).gap);
      learned = done;
      if (!fit) return;
      setFit(fit);
      keep('pinch', JSON.stringify(fit));
      if (LESSONS[name]) go('pinch'); else end();
    }

    function draw(g) {
      if (step === 'learn') watch();
      if (!step || step === 'last') return;
      const colour = '#ffd866';
      const ring = (p, r, share, w) => {
        for (const [wide, paint] of [[w + 4, 'rgba(0, 0, 0, 0.55)'], [w, colour]]) {
          g.beginPath();
          g.arc(p.x, p.y, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * share);
          g.lineWidth = wide;
          g.strokeStyle = paint;
          g.stroke();
        }
      };
      g.lineCap = 'round';
      if (step === 'learn') {
        const { width, height } = size();
        for (let i = 0; i < 3; i++) {
          const p = { x: width / 2 + (i - 1) * 74, y: height * 0.8 };
          ring(p, 24, 1, 4);
          if (i >= learned) continue;
          g.beginPath();
          g.arc(p.x, p.y, 16, 0, 7);
          g.fillStyle = colour;
          g.fill();
        }
        return;
      }
      const way = points();
      if (step === 'pinch') {
        g.beginPath();
        g.arc(way[0].x, way[0].y, 18, 0, 7);
        g.fillStyle = colour;
        g.fill();
        ring(way[0], 34, 1, 4);
      } else if (step === 'move') {
        g.setLineDash([3, 14]);
        g.lineWidth = 5;
        g.strokeStyle = colour;
        g.beginPath();
        way.slice(at - 1).forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](p.x, p.y));
        g.stroke();
        g.setLineDash([]);
        ring(way[at], 40, 1, 5);
      }
    }

    return { begin, end, on, draw, get takes() { return step === 'learn'; }, get step() { return step; } };
  }

  const api = { create };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirPractice = api;
})(globalThis);
