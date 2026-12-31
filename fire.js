// The fire of DOOM, for Rain. Every cell takes the heat of the one below it, a little cooler and a little to the side, and that
// is all there is to it. After https://github.com/filipedeschamps/doom-fire-algorithm by Filipe Deschamps (MIT, see NOTICE).
(function (root) {
  'use strict';

  // From out (0) to white hot (36): the colours of the game.
  const COLOURS = ['070707', '1f0707', '2f0f07', '470f07', '571707', '671f07', '771f07', '8f2707', '9f2f07', 'af3f07', 'bf4707', 'c74707',
    'df4f07', 'df5707', 'df5707', 'd75f07', 'd75f07', 'd7670f', 'cf6f0f', 'cf770f', 'cf7f0f', 'cf8717', 'c78717', 'c78f17', 'c7971f', 'bf9f1f',
    'bf9f1f', 'bfa727', 'bfa727', 'bfaf2f', 'b7af2f', 'b7b72f', 'b7b737', 'cfcf6f', 'dfdf9f', 'efefc7', 'ffffff'].map((hex) => [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16)));
  const HOT = COLOURS.length - 1;

  function createFire(width, height, random = Math.random) {
    const heat = new Uint8Array(width * height);
    const fuel = new Uint8Array(width * height); // what keeps burning
    return {
      width, height, heat, fuel,
      // One step up. `wind` is how many cells it leans to the right.
      step(wind = 0) {
        for (let y = 0; y < height; y++) {
          const back = random() < 0.5; // two cells can go to one place and the last wins: always in one order, it leans
          for (let k = 0; k < width; k++) {
            const x = back ? width - 1 - k : k;
            const i = y * width + x;
            // Not all of it at the same time, so that it flickers.
            if (fuel[i] > heat[i] && random() < 0.75) heat[i] = fuel[i];
            if (y === height - 1) continue;
            const cooler = Math.floor(random() * 3);
            const to = Math.min(width - 1, Math.max(0, x + Math.floor(random() * 3 - 1 + wind)));
            heat[y * width + to] = Math.max(0, heat[i + width] - cooler);
          }
        }
        // The floor itself goes out when nothing feeds it.
        for (let i = (height - 1) * width; i < heat.length; i++) if (!fuel[i]) heat[i] = Math.max(0, heat[i] - 2);
      },
      // Sets a round spot on fire.
      light(x, y, r, how = HOT) {
        for (let b = Math.max(0, Math.ceil(y - r)); b <= Math.min(height - 1, y + r); b++) {
          for (let a = Math.max(0, Math.ceil(x - r)); a <= Math.min(width - 1, x + r); a++) {
            const i = b * width + a;
            if ((a - x) ** 2 + (b - y) ** 2 <= r * r) heat[i] = Math.max(heat[i], how);
          }
        }
      },
      // Into the bytes of a picture. Where it is out you see through it.
      paint(bytes) {
        for (let i = 0; i < heat.length; i++) {
          const [r, g, b] = COLOURS[heat[i]];
          bytes[i * 4] = r;
          bytes[i * 4 + 1] = g;
          bytes[i * 4 + 2] = b;
          bytes[i * 4 + 3] = Math.min(255, heat[i] * 24);
        }
      },
    };
  }

  // Where things burn: along their upper edge, where the picture gets nearer from one row to the next. `nearness(x, y)` is 0 to 1
  // for a cell. Nearer things burn higher.
  function kindle({ width, height, fuel }, nearness) {
    fuel.fill(0);
    fuel.fill(HOT, (height - 1) * width);
    if (!nearness) return;
    for (let x = 0; x < width; x++) {
      let before = nearness(x, 0);
      let last = -9;
      for (let y = 2; y < height - 1; y += 2) {
        const now = nearness(x, y);
        if (now - before > 0.07 && now > 0.3 && y - last > 8) { fuel[y * width + x] = Math.round(12 + 14 * now); last = y; }
        before = now;
      }
    }
  }

  const api = { HOT, COLOURS, createFire, kindle };
  if (typeof module !== 'undefined') module.exports = api;
  else root.AirFire = api;
})(globalThis);
