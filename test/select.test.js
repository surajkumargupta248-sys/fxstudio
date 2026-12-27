'use strict';
/* two separate moving blobs: removing / adding one must be tracked through all frames, both directions */
const fs = require('fs'), os = require('os'), path = require('path'), assert = require('assert');
const { select } = require('../src/main/select');
const w = 100, h = 60, frames = 30, d = fs.mkdtempSync(path.join(os.tmpdir(), 'sel-'));
const src = path.join(d, 'a.gray'), out = path.join(d, 'b.gray');
const all = Buffer.alloc(w * h * frames);
for (let f = 0; f < frames; f++) for (let y = 10; y < 50; y++) for (const x0 of [5 + f, 55 + f]) all.fill(255, f * w * h + y * w + x0, f * w * h + y * w + x0 + 12);
fs.writeFileSync(src, all);
const count = (f, from, to) => { const b = fs.readFileSync(out); let n = 0; for (let y = 0; y < h; y++) for (let x = from; x < to; x++) if (b[f * w * h + y * w + x]) n++; return n; };
for (const mode of ['remove', 'add']) {
  select({ src, out, w, h, frames, ref: 15, [mode]: [{ x: 0.18, y: 0, w: 0.16, h: 1 }] });
  for (const f of [0, 15, 29]) {
    const left = count(f, 0, 50 + Math.floor(f / 2)), total = count(f, 0, w);
    if (mode === 'remove') assert.strictEqual(total, 480, `remove frame ${f}: ${total}`);
    else assert.strictEqual(total, 480, `add frame ${f}: ${total}`);
    const firstSubject = fs.readFileSync(out)[f * w * h + 20 * w + 5 + f];
    assert.strictEqual(firstSubject > 0, mode === 'add', `${mode} frame ${f} wrong subject (${left})`);
  }
}
console.log('PASS selection tracking on two separate subjects');
