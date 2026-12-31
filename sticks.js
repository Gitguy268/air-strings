// When does a stick hit a drum? The camera shows your hand a little late, so waiting until the stick is on the skin is too late.
// This looks at the path so far, works out when the stick gets there, and says so as soon as that is less than one picture away.
(function (root) {
  'use strict';

  const SPEED = 3; // palms per second, down: slower is moving about and not hitting
  const FULL = 22; // this fast is as loud as it gets
  const LOOK = 75; // ms of path that the speed comes from
  const FAR = 160; // ms: never look further ahead than this
  const LIFT = 0.25; // palms that a stick has to come up before it can hit again
  const EDGE = 1.12; // a drum is a little wider for you than it looks

  // The end of the stick you hold: along the back of your hand, and past your knuckles.
  const tipOf = (points) => {
    const [wrist, knuckle] = [points[0], points[9]];
    return { x: knuckle.x + (knuckle.x - wrist.x) * 1.35, y: knuckle.y + (knuckle.y - wrist.y) * 1.35 };
  };

  function createSticks() {
    const sticks = new Map();
    return {
      // A new place of one stick, seen at `t`; `now` is the time you hear a sound that starts at once. Returns null or
      // { pad, force, delay }: the drum, how hard (0 to 1), and in how many ms.
      move(id, p, t, palm, pads, now = t) {
        let s = sticks.get(id);
        if (!s || t - s.path.at(-1).t > 250) sticks.set(id, s = { path: [], low: null });
        if (s.path.length && t <= s.path.at(-1).t) return null;
        const gap = s.path.length ? Math.min(90, t - s.path.at(-1).t) : 0;
        s.path.push({ ...p, t });
        while (s.path.length > 2 && t - s.path[1].t >= LOOK) s.path.shift();
        if (s.low !== null) {
          s.low = Math.max(s.low, p.y);
          if (s.low - p.y < LIFT * palm) return null;
          s.low = null;
        }
        if (s.path.length < 2) return null;
        const from = s.path[0];
        const [vx, vy] = [(p.x - from.x) / (t - from.t), (p.y - from.y) / (t - from.t)];
        const speed = vy * 1000 / palm;
        if (speed < SPEED) return null;
        // From the picture before this one, as nothing was heard then, to one picture from now.
        const before = s.path.at(-2).y;
        const until = Math.min(FAR, now - t + gap);
        let first = null;
        for (const pad of pads) {
          const wait = (pad.y - p.y) / vy;
          if (pad.y < before || wait > until) continue;
          if (Math.abs(p.x + vx * wait - pad.x) > pad.rx * EDGE) continue;
          if (!first || wait < first.wait) first = { pad, wait };
        }
        if (!first) return null;
        s.low = p.y;
        return { pad: first.pad, force: Math.min(1, 0.35 + 0.65 * (speed - SPEED) / (FULL - SPEED)), delay: Math.max(0, t + first.wait - now) };
      },
      forget(keep) { for (const id of sticks.keys()) if (!keep.has(id)) sticks.delete(id); },
    };
  }

  const api = { createSticks, tipOf };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirSticks = api;
})(globalThis);
