'use strict';
/* Motion graphics from user photos. items = canvases. Deterministic in t. */
const TREND_TEMPLATES = ['3D Carousel', 'Moon Dial', 'Cover Flow', 'Card Stack', 'Photo Slideshow', 'Film Strip'];
const TREND_DEFAULTS = { template: '3D Carousel', cards: 8, size: 1, spacing: 1, corner: 0.06, speed: 1, duration: 8, perspective: 1, x: 0.5, y: 0.5, scale: 1, cameraZoom: 0.08, tilt: 0.05, layout: '3:4', border: 0.008, borderColor: '#ffffff', shadow: 0.5, bg: 'transparent', bgColor: '#101018', ratio: '16:9' };
function card(item, w, h, P) {
  const [c, x] = scratch('card' + (item.fxId ??= Math.random()), Math.round(w), Math.round(h));
  x.beginPath(); x.roundRect(0, 0, c.width, c.height, P.corner * Math.min(w, h)); x.clip();
  const s = Math.max(c.width / item.width, c.height / item.height);
  x.drawImage(item, (c.width - item.width * s) / 2, (c.height - item.height * s) / 2, item.width * s, item.height * s);
  if (P.border) { x.strokeStyle = P.borderColor; x.lineWidth = P.border * Math.min(w, h) * 4; x.stroke(); }
  return c;
}
function drawTrend(x, W, H, t, items, P) {
  if (P.bg === 'color') { x.fillStyle = P.bgColor; x.fillRect(0, 0, W, H); }
  if (!items.length) return;
  const n = Math.max(1, Math.round(P.cards)), item = (i) => items[((i % items.length) + items.length) % items.length];
  const [rw, rh] = P.layout.split(':').map(Number), base = Math.min(W * 0.34, H * 0.55) * P.size, cw = base * Math.min(1, rw / rh), ch = (cw * rh) / rw;
  const prog = clamp(t / P.duration), turn = t * P.speed;
  x.save();
  x.translate(W * P.x, H * P.y); const z = P.scale * (1 + P.cameraZoom * ease(prog)); x.scale(z, z); x.rotate(P.tilt * Math.sin(t * 0.6));
  const shadow = () => { x.shadowColor = `rgba(0,0,0,${P.shadow})`; x.shadowBlur = H * 0.03; x.shadowOffsetY = H * 0.012; };
  const draw = (c, px, py, sc = 1, rot = 0, alpha = 1) => { x.save(); x.translate(px, py); x.rotate(rot); x.scale(sc, sc); x.globalAlpha = clamp(alpha); shadow(); x.drawImage(c, -c.width / 2, -c.height / 2); x.restore(); };
  if (P.template === '3D Carousel') {
    const R = Math.max(cw, (n * cw * 1.08) / (Math.PI * 2)) * P.spacing, f = (W * 1.2) / Math.max(0.2, P.perspective);
    const list = Array.from({ length: n }, (_, i) => ({ i, a: (i / n) * Math.PI * 2 + turn * 0.6 })).sort((a, b) => Math.cos(a.a) - Math.cos(b.a));
    for (const { i, a } of list) {
      const c = card(item(i), cw, ch, P), N = 40, depth = Math.cos(a);
      x.save(); x.globalAlpha = 0.45 + 0.55 * (depth + 1) / 2;
      const pt = (u) => { const off = (u - 0.5) * cw, X = R * Math.sin(a) + off * Math.cos(a), Z = R * Math.cos(a) - off * Math.sin(a) - R, s = f / (f - Z); return [X * s, s]; };
      for (let k = 0; k < N; k++) { const [a0, s0] = pt(k / N), [a1, s1] = pt((k + 1) / N), s = (s0 + s1) / 2; const lo = Math.min(a0, a1), wd = Math.abs(a1 - a0) + 0.8; x.drawImage(c, (k / N) * c.width, 0, c.width / N, c.height, lo, (-ch * s) / 2, wd, ch * s); }
      x.restore();
    }
  } else if (P.template === 'Moon Dial') {
    const R = H * 0.75 * P.spacing, step = Math.asin(Math.min(0.9, (cw * 0.62) / R)) * 2;
    const head = turn * 0.8;
    const order = [];
    for (let k = -Math.ceil(n / 2); k <= Math.ceil(n / 2); k++) order.push(k + Math.floor(head));
    order.sort((a, b) => Math.abs(b - head) - Math.abs(a - head));
    for (const i of order) { const a = (i - head) * step; if (Math.abs(a) > 1.6) continue; const s = 1.15 - Math.min(0.45, Math.abs(a) * 0.5); draw(card(item(i), cw, ch, P), Math.sin(a) * R, R - Math.cos(a) * R, s, a, 1.3 - Math.abs(a) * 0.8); }
  } else if (P.template === 'Cover Flow') {
    const head = turn * 0.7, cur = Math.floor(head) + ease(head % 1), ids = [];
    for (let k = -Math.floor(n / 2); k <= Math.floor(n / 2) + 1; k++) ids.push(Math.floor(head) + k);
    ids.sort((a, b) => Math.abs(b - cur) - Math.abs(a - cur));
    for (const i of ids) { const d = i - cur, c = card(item(i), cw, ch, P); x.save(); x.translate(Math.sign(d) * (Math.min(1, Math.abs(d)) * cw * 0.85 + Math.max(0, Math.abs(d) - 1) * cw * 0.38) * P.spacing, 0); const sc = 1.25 - Math.min(1, Math.abs(d)) * 0.4; x.scale(sc * (1 - Math.min(1, Math.abs(d)) * 0.45), sc); x.globalAlpha = clamp(1.6 - Math.abs(d) * 0.3); shadow(); x.drawImage(c, -cw / 2, -ch / 2); x.restore(); }
  } else if (P.template === 'Card Stack') {
    const head = turn * 0.6, k = Math.floor(head), f = head - k, fly = ease(f * 1.6 - 0.6);
    for (let d = Math.min(n, 6) - 1; d >= 0; d--) { const i = k + d; if (d === 0) draw(card(item(i), cw * 1.3, ch * 1.3, P), fly * W * 0.75, -fly * H * 0.1, 1, fly * 0.5, 1 - fly * 0.5); else { const q = d - fly; draw(card(item(i), cw * 1.3, ch * 1.3, P), (rand(i) - 0.5) * cw * 0.12 * P.spacing, -q * ch * 0.04 * P.spacing, 1 - q * 0.05, (rand(i + 5) - 0.5) * 0.18, 1); } }
  } else if (P.template === 'Photo Slideshow') {
    const per = P.duration / n, i = Math.min(n - 1, Math.floor(t / per)), f = (t - i * per) / per;
    const big = (k, a, q) => { const s = (H * 0.8 * P.size) / ch; const c = card(item(k), cw * s, ch * s, P); draw(c, (k % 2 ? 1 : -1) * q * H * 0.02, 0, 1 + q * 0.08, 0, a); };
    if (i > 0 && f < 0.25) big(i - 1, 1, 1);
    big(i, i > 0 ? clamp(f / 0.25) : clamp(f / 0.15), f);
  } else {
    const w = cw * 0.9, h = ch * 0.9, gap = w * 1.08 * P.spacing;
    for (const [row, dir] of [[-1, 1], [1, -1]]) {
      const shift = turn * gap * 0.6 * dir, first = Math.floor((-W / 2 - shift) / gap) - 1;
      for (let i = first; i < first + Math.ceil(W / gap) + 3; i++) draw(card(item(i + (row > 0 ? Math.floor(n / 2) : 0)), w, h, P), i * gap + shift, row * h * 0.56, 1, 0);
    }
  }
  x.restore();
}
