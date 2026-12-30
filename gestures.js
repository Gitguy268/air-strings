// What a hand is doing, from its 21 points. Used by the modes, not by the strings themselves.
(function (root) {
  'use strict';
  const { palmOf, curled } = typeof module !== 'undefined' ? require('./pointer.js') : root.AirPointer;

  const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const centreOf = (p) => ({ x: (p[0].x + p[5].x + p[17].x) / 3, y: (p[0].y + p[5].y + p[17].y) / 3 });
  const straight = (p, tip) => !curled(p, tip);

  const isFist = (p) => [8, 12, 16, 20].every((tip) => curled(p, tip));
  // The thumb may lie anywhere while pointing.
  const isPointing = (p) => straight(p, 8) && [12, 16, 20].every((tip) => curled(p, tip));
  const isOpen = (p) => [4, 8, 12, 16, 20].every((tip) => straight(p, tip)) && dist(p[4], p[8]) > 0.5 * palmOf(p);

  // Two hands that make a heart: index tips together, thumb tips together below them, wrists apart.
  function isHeart(p, q) {
    const palm = (palmOf(p) + palmOf(q)) / 2;
    const top = (p[8].y + q[8].y) / 2;
    const bottom = (p[4].y + q[4].y) / 2;
    return dist(p[8], q[8]) < 0.6 * palm && dist(p[4], q[4]) < 0.6 * palm
      && bottom - top > 0.4 * palm && Math.abs(p[0].x - q[0].x) > 0.7 * palm;
  }

  // Goes from 0 to 1 while something is true, and back twice as fast, so one bad frame does not spoil it.
  function createHold(ms) {
    let level = 0;
    let last = null;
    return (on, t) => {
      const dt = last === null ? 0 : Math.min(100, t - last);
      last = t;
      level = Math.min(1, Math.max(0, level + (on ? dt : -2 * dt) / ms));
      return level;
    };
  }

  // Turns drawn by a moving point since the last call, 1 for a full circle whatever its size or place.
  function createTurning() {
    let from = null;
    let heading = null;
    let moved = 0;
    return (p, t, palm) => {
      if (!p || !from || t - moved > 500) {
        if (!p) { from = null; return 0; }
        if (!from || t - moved > 500) { from = { ...p }; heading = null; moved = t; return 0; }
      }
      if (dist(p, from) < 0.18 * palm) return 0;
      const now = Math.atan2(p.y - from.y, p.x - from.x);
      const turn = heading === null ? 0 : Math.atan2(Math.sin(now - heading), Math.cos(now - heading));
      from = { ...p };
      heading = now;
      moved = t;
      // Waving back and forth is half turns, not a circle.
      return Math.abs(turn) > 1.9 ? 0 : turn / (2 * Math.PI);
    };
  }

  // True once when two hands meet fast. The tracker often loses one hand just before they touch.
  function createClap() {
    let last = null; // { d, speed, t }
    let quiet = 0;
    return (hands, t) => {
      let clapped = false;
      if (hands.length === 2 && hands.every((h) => !h.pinched && h.seen === t)) {
        const palm = (hands[0].palm + hands[1].palm) / 2;
        const d = dist(centreOf(hands[0].steady), centreOf(hands[1].steady)) / palm;
        const speed = last && t > last.t && t - last.t < 200 ? (last.d - d) / (t - last.t) * 1000 : last?.t === t ? last.speed : 0;
        clapped = speed > 2.5 && d < 1.4;
        last = { d, speed, t };
      } else if (last && t - last.t < 250) {
        clapped = last.speed > 3 && last.d - last.speed * 0.2 < 1;
      }
      if (!clapped || t < quiet) return false;
      quiet = t + 700;
      last = null;
      return true;
    };
  }

  // A conductor's beat: the hand falls and stops. Returns the seconds since the last beat, or 0 when there is none.
  function createBeat() {
    let top = null;
    let low = null;
    let last = -Infinity;
    return (y, t, palm) => {
      if (top === null || y < top) { top = y; low = y; }
      if (y > low) { low = y; return 0; }
      // It counts as soon as the hand has clearly come up again a little, so the note is not late.
      if (low - y < 0.05 * palm) return 0;
      const fell = low - top;
      top = y;
      low = y;
      if (fell < 0.45 * palm || t - last < 180) return 0;
      const seconds = (t - last) / 1000;
      last = t;
      return Math.min(seconds, 2);
    };
  }

  const api = { centreOf, isFist, isPointing, isOpen, isHeart, createHold, createTurning, createClap, createBeat };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirGestures = api;
})(globalThis);
