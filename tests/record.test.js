const test = require('node:test');
const assert = require('node:assert/strict');
const { PARTS, READ_MS } = require('../record.js');

test('the prompts of the recorder are in order, fit their part and take about four minutes', () => {
  assert.equal(new Set(PARTS.map((p) => p.id)).size, PARTS.length);
  for (const { id, ms, cues = [] } of PARTS) {
    cues.forEach((c, i) => {
      assert.ok(c.t < ms && (!i || c.t > cues[i - 1].t), `${id}: cue ${i} at ${c.t}`);
      if (c.want === 'open') assert.equal(cues[i - 1].want, 'pinch', `${id}: open without a pinch`);
    });
  }
  const total = PARTS.reduce((s, p) => s + p.ms + READ_MS, 0) / 60000;
  assert.ok(total > 3 && total < 4.5, `${total} minutes`);
});
