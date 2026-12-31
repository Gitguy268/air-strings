// The videos of Time. A clip is one file with every picture on its own, so that any moment opens as fast as the next one.
(function (root) {
  'use strict';
  const { palmOf } = typeof module !== 'undefined' ? require('./pointer.js') : root.AirPointer;

  // Gap between thumb and index as a share of the palm: touching, and as wide as most people hold it without trying.
  const SHUT = 0.22;
  const WIDE = 0.95;

  // Where in time a hand is: 0 with the fingers closed, 1 with them open.
  function momentOf(points) {
    const gap = Math.hypot(points[4].x - points[8].x, points[4].y - points[8].y) / palmOf(points);
    return Math.min(1, Math.max(0, (gap - SHUT) / (WIDE - SHUT)));
  }

  // How many pictures, how long each one is (32 bits, little-endian), and then the pictures one after the other.
  function unpack(buffer) {
    const view = new DataView(buffer);
    const count = view.getUint32(0, true);
    const start = 4 + 4 * count;
    const sizes = start < buffer.byteLength ? Array.from({ length: count }, (_, i) => view.getUint32(4 + 4 * i, true)) : [];
    if (!count || sizes.reduce((sum, size) => sum + size, start) !== buffer.byteLength) throw new Error('This clip is not complete');
    let from = start;
    return sizes.map((size) => new Uint8Array(buffer, (from += size) - size, size));
  }

  const api = { momentOf, unpack };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirClips = api;
})(globalThis);
