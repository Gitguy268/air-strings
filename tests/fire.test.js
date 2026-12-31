// The fire in Rain: it rises, cools and goes out, and it burns on the upper edge of things.
const test = require('node:test');
const assert = require('node:assert/strict');
const { HOT, COLOURS, createFire, kindle } = require('../fire.js');
const { seeded } = require('./hand.js');

const mean = (list) => list.reduce((a, b) => a + b, 0) / list.length;
const rowOf = (fire, y) => mean([...fire.heat.subarray(y * fire.width, (y + 1) * fire.width)]);

test('there are 37 colours, and only those heats', () => {
  assert.equal(COLOURS.length, 37);
  const fire = createFire(60, 80, seeded(1));
  kindle(fire);
  for (let i = 0; i < 200; i++) fire.step(Math.sin(i / 9));
  assert.ok(fire.heat.every((h) => h <= HOT));
});

test('it is hot below and cold above, and goes out without fuel', () => {
  const fire = createFire(60, 80, seeded(2));
  kindle(fire);
  for (let i = 0; i < 150; i++) fire.step();
  assert.ok(rowOf(fire, 78) > 28);
  assert.ok(rowOf(fire, 78) > rowOf(fire, 66) && rowOf(fire, 66) > rowOf(fire, 55));
  assert.ok(rowOf(fire, 20) < 0.5, 'flames do not fill the picture');
  fire.fuel.fill(0);
  for (let i = 0; i < 150; i++) fire.step();
  assert.ok(fire.heat.every((h) => h === 0));
});

test('it stands straight without wind, leans with it, and never comes back in on the other side', () => {
  const lean = (wind) => {
    const fire = createFire(81, 60, seeded(3));
    let [sum, weight] = [0, 0];
    for (let i = 0; i < 120; i++) {
      fire.light(40, 58, 2);
      fire.step(wind);
      for (let x = 0; x < 81; x++) { const h = fire.heat[45 * 81 + x]; sum += h * (x - 40); weight += h; }
    }
    return sum / weight;
  };
  assert.ok(Math.abs(lean(0)) < 0.8, `leans ${lean(0)}`);
  assert.ok(lean(0.6) > 3 && lean(-0.6) < -3);
  const fire = createFire(40, 40, seeded(4));
  for (let i = 0; i < 40; i++) { fire.light(38, 38, 1); fire.step(1); }
  assert.ok([...Array(40).keys()].every((y) => fire.heat[y * 40] === 0));
});

test('things burn along their upper edge, and nearer things higher', () => {
  const fire = createFire(40, 60, seeded(5));
  // Something near on the left from row 20, something farther on the right from row 30, and a floor that comes nearer slowly.
  kindle(fire, (x, y) => (x < 15 && y >= 20 ? 0.9 : x > 25 && y >= 30 ? 0.5 : y / 600));
  const [left, right] = [fire.fuel[20 * 40 + 5], fire.fuel[30 * 40 + 30]];
  assert.ok(left > right && right > 0);
  assert.equal(fire.fuel.filter((f) => f).length, 40 + 15 + 14, 'only the floor and the two edges');
});
