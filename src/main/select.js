'use strict';
/* Box based subject selection, tracked forward and backward through the matte by connected-component overlap. */
const fs = require('fs');

function components(a, w, h) {
  const lab = new Int32Array(w * h), stack = new Int32Array(w * h), sizes = [0];
  let k = 0;
  for (let i = 0; i < a.length; i++) {
    if (lab[i] || a[i] < 96) continue;
    let top = 0, size = 0; k++; stack[top++] = i; lab[i] = k;
    while (top) {
      const p = stack[--top], x = p % w; size++;
      const push = (q) => { if (!lab[q] && a[q] >= 96) { lab[q] = k; stack[top++] = q; } };
      if (x > 0) push(p - 1);
      if (x < w - 1) push(p + 1);
      if (p >= w) push(p - w);
      if (p < w * (h - 1)) push(p + w);
    }
    sizes.push(size);
  }
  return { lab, sizes };
}

function dilate(m, w, h, r) {
  const t = new Uint8Array(w * h), o = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, last = -1e9; x < w; x++) { if (m[y * w + x]) last = x; if (x - last <= r) t[y * w + x] = 1; }
  for (let y = 0; y < h; y++) for (let x = w - 1, last = 1e9; x >= 0; x--) { if (m[y * w + x]) last = x; if (last - x <= r) t[y * w + x] = 1; }
  for (let x = 0; x < w; x++) {
    for (let y = 0, last = -1e9; y < h; y++) { if (t[y * w + x]) last = y; if (y - last <= r) o[y * w + x] = 1; }
    for (let y = h - 1, last = 1e9; y >= 0; y--) { if (t[y * w + x]) last = y; if (last - y <= r) o[y * w + x] = 1; }
  }
  return o;
}

/* boxes: [{x,y,w,h} normalised]. add = keep these subjects, remove = erase these subjects. */
function select({ src, out, w, h, frames, ref, add = [], remove = [] }) {
  const n = w * h, fin = fs.openSync(src, 'r'), fout = fs.openSync(out, 'w');
  const buf = Buffer.alloc(n);
  const read = (i) => { fs.readSync(fin, buf, 0, n, i * n); return buf; };
  const boxMask = (boxes) => {
    const m = new Uint8Array(n);
    for (const b of boxes) {
      const x0 = Math.max(0, Math.floor(b.x * w)), x1 = Math.min(w, Math.ceil((b.x + b.w) * w));
      const y0 = Math.max(0, Math.floor(b.y * h)), y1 = Math.min(h, Math.ceil((b.y + b.h) * h));
      for (let y = y0; y < y1; y++) m.fill(1, y * w + x0, y * w + x1);
    }
    return m;
  };
  const r = Math.max(2, Math.round(w / 100));
  const pick = (lab, sizes, seed, inBox) => {
    const hit = new Array(sizes.length).fill(0);
    for (let i = 0; i < n; i++) if (lab[i] && seed[i]) hit[lab[i]]++;
    // inside the user's box a component needs 30% of itself in the box; while tracking any real overlap counts
    return hit.map((c, k) => k > 0 && c > Math.max(8, sizes[k] * (inBox ? 0.3 : 0.15)));
  };
  const pass = (from, to, step) => {
    let keep = add.length ? boxMask(add) : null, drop = remove.length ? boxMask(remove) : null;
    for (let i = from; step > 0 ? i <= to : i >= to; i += step) {
      const a = read(i), { lab, sizes } = components(a, w, h), first = i === ref;
      const k = keep && pick(lab, sizes, keep, first), d = drop && pick(lab, sizes, drop, first);
      const sel = new Uint8Array(n);
      const nk = new Uint8Array(n), nd = new Uint8Array(n);
      let anyK = false, anyD = false;
      for (let p = 0; p < n; p++) {
        const l = lab[p];
        if (!l) continue;
        const isDrop = d && d[l], isKeep = !isDrop && (!k || k[l]);
        if (isKeep) { sel[p] = 1; nk[p] = 1; anyK = true; }
        if (isDrop) { nd[p] = 1; anyD = true; }
      }
      const soft = dilate(sel, w, h, 3); // keeps the soft alpha edge of kept subjects
      const o = Buffer.alloc(n);
      for (let p = 0; p < n; p++) if (soft[p]) o[p] = a[p];
      fs.writeSync(fout, o, 0, n, i * n);
      if (keep && anyK) keep = dilate(nk, w, h, r);
      if (drop && anyD) drop = dilate(nd, w, h, r);
    }
  };
  ref = Math.max(0, Math.min(frames - 1, ref | 0));
  if (ref > 0) pass(ref, 0, -1);
  pass(ref, frames - 1, 1);
  fs.closeSync(fin); fs.closeSync(fout);
}
module.exports = { select, components };
