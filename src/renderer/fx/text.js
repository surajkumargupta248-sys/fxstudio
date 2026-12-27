'use strict';
/* Text animation engine: preset = entrance style x look. Every frame is a pure function of time. */
const TEXT_ANIMS = {
  'Fade Up': (p) => ({ a: p, dy: (1 - p) * 0.6 }),
  'Drop': (p) => ({ a: p, dy: -(1 - p) * 1.6 }),
  'Typewriter': (p) => ({ a: p > 0.05 ? 1 : 0 }),
  'Zoom In': (p) => ({ a: p, s: 0.2 + 0.8 * p }),
  'Zoom Out': (p) => ({ a: p, s: 2.6 - 1.6 * p }),
  'Slide Left': (p) => ({ a: p, dx: (1 - p) * 4 }),
  'Slide Right': (p) => ({ a: p, dx: -(1 - p) * 4 }),
  'Blur In': (p) => ({ a: p, blur: (1 - p) * 0.35 }),
  'Bounce': (p) => ({ a: clamp(p * 3), dy: -Math.abs(Math.cos(p * Math.PI * 2.5)) * (1 - p) * 1.4 }),
  'Elastic': (p) => ({ a: clamp(p * 3), s: p >= 1 ? 1 : 1 - Math.pow(2, -8 * p) * Math.cos(p * 14) }),
  'Flip': (p) => ({ a: p, sy: Math.max(0.01, p) }),
  'Spin': (p) => ({ a: p, rot: (1 - p) * -2.5, s: 0.4 + 0.6 * p }),
  'Wave': (p, t, i) => ({ a: p, dy: (1 - p) * 0.8 + Math.sin(t * 5 - i * 0.6) * 0.08 }),
  'Scatter': (p, t, i) => ({ a: p, dx: (rand(i) - 0.5) * 8 * (1 - p), dy: (rand(i + 9) - 0.5) * 6 * (1 - p), rot: (rand(i + 3) - 0.5) * 4 * (1 - p) }),
  'Glitch': (p, t, i) => { const j = Math.floor(t * 24); return { a: p < 1 ? (rand(j + i) < p ? 1 : 0.15) : 1, dx: p < 1 ? (rand(j * 3 + i) - 0.5) * (1 - p) * 1.5 : 0 }; },
  'Wipe Reveal': () => ({ wipe: true }),
};
const LOOKS = [
  { n: 'Wedding Gold', cat: 'Wedding', font: 'Segoe Script', main: 'Georgia', c1: '#ffffff', c2: '#f5c96b', glow: '#d99a2b', g: 0.3, deco: 'lines' },
  { n: 'Royal Rose', cat: 'Wedding', font: 'Georgia', main: 'Gabriola', c1: '#ffe4ee', c2: '#ff7aa8', glow: '#ff3d7f', g: 0.35, deco: 'dots' },
  { n: 'Neon Night', cat: 'Neon', font: 'Bahnschrift', main: 'Bahnschrift', c1: '#dffcff', c2: '#41f3ff', glow: '#00e5ff', g: 0.9, deco: 'none' },
  { n: 'Bold Impact', cat: 'Titles', font: 'Arial', main: 'Impact', c1: '#ffffff', c2: '#ffd400', glow: '#000000', g: 0.2, deco: 'bar' },
  { n: 'Cinema Clean', cat: 'Cinematic', font: 'Segoe UI', main: 'Segoe UI', c1: '#cfd6e4', c2: '#ffffff', glow: '#000000', g: 0.25, deco: 'lines', track: 0.18 },
  { n: 'Festival', cat: 'Celebration', font: 'Trebuchet MS', main: 'Arial Black', c1: '#fff36b', c2: '#ff5a36', glow: '#ff2d95', g: 0.5, deco: 'confetti' },
  { n: 'Tech Mono', cat: 'Tech', font: 'Consolas', main: 'Consolas', c1: '#8cffb0', c2: '#2dff6a', glow: '#00ff66', g: 0.6, deco: 'brackets' },
  { n: 'News Lower', cat: 'Lower Third', font: 'Calibri', main: 'Arial', c1: '#ffffff', c2: '#ffffff', glow: '#000000', g: 0.1, deco: 'plate', y: 0.8 },
];
/* 56 presets: each of the 16 animations appears with several different looks */
const TEXT_PRESETS = Array.from({ length: 56 }, (_, i) => {
  const look = LOOKS[i % 8], anim = Object.keys(TEXT_ANIMS)[(i + Math.floor(i / 8)) % 16];
  return { id: 'text' + i, name: `${look.n} ${anim}`, cat: look.cat, anim, look };
});
function defaultTextParams(p) {
  const L = p.look;
  return { line1: 'HAPPY', title: 'WEDDING', font1: L.font, font2: L.main, size: 100, speed: 1, x: 0.5, y: L.y || 0.5, align: 'center', c1: L.c1, c2: L.c2, glow: L.glow, glowAmt: L.g, shadow: 0.5, duration: 5, anim: p.anim };
}
function drawText(x, W, H, t, preset, P) {
  const L = preset.look, anim = TEXT_ANIMS[P.anim] || TEXT_ANIMS['Fade Up'];
  const unit = H * (P.size / 100), lines = [[P.line1, unit * 0.075, P.font1, P.c1, 0], [P.title, unit * 0.14, P.font2, P.c2, 0.45]].filter((l) => l[0]);
  const out = clamp((P.duration - t) / 0.5), cx = P.x * W;
  let y = P.y * H - (lines.length > 1 ? unit * 0.055 : 0), widest = 0;
  const boxes = lines.map(([text, size, font, color, delay], li) => {
    x.font = `bold ${size}px "${font}"`;
    const chars = Array.from(new Intl.Segmenter().segment(text), (s) => s.segment);
    const complex = /[\u0900-\u0D7F\u0600-\u06FF]/.test(text); // Indic/Arabic: keep words shaped
    const parts = complex ? text.split(/(\s+)/) : chars, track = complex ? 0 : (L.track || 0) * size;
    const widths = parts.map((c) => x.measureText(c).width + track);
    const total = widths.reduce((a, b) => a + b, 0) - track;
    const fit = Math.min(1, (W * 0.94) / Math.max(1, total));
    widest = Math.max(widest, total * fit);
    const box = { parts, widths, total, fit, size, font, color, delay, y, li, track };
    y += unit * 0.13;
    return box;
  });
  const left = P.align === 'left' ? cx : P.align === 'right' ? cx - widest : cx - widest / 2;
  drawDeco(x, L, P, t * P.speed, left, widest, boxes, unit, W, H, out);
  for (const b of boxes) {
    const bx = P.align === 'left' ? cx : P.align === 'right' ? cx - b.total * b.fit : cx - (b.total * b.fit) / 2;
    const tt = t * P.speed - b.delay;
    let off = 0;
    x.save();
    x.translate(bx, b.y); x.scale(b.fit, b.fit);
    if (P.anim === 'Wipe Reveal') { x.beginPath(); x.rect(-b.size, -b.size * 1.5, (b.total + b.size * 2) * ease(tt / 1.1), b.size * 3); x.clip(); }
    x.font = `bold ${b.size}px "${b.font}"`; x.textBaseline = 'middle'; x.textAlign = 'center';
    b.parts.forEach((ch, i) => {
      const n = b.parts.length, stagger = P.anim === 'Typewriter' ? i * 0.1 : i * Math.min(0.06, 0.8 / n);
      const k = anim(ease((tt - stagger) / (P.anim === 'Typewriter' ? 0.05 : 0.7)), t * P.speed, i);
      const w = b.widths[i] - b.track;
      x.save();
      x.translate(off + w / 2 + (k.dx || 0) * b.size, (k.dy || 0) * b.size);
      x.rotate(k.rot || 0); x.scale(k.s ?? 1, (k.s ?? 1) * (k.sy ?? 1));
      x.globalAlpha = clamp((k.wipe ? 1 : k.a) * out) * (tt < 0 ? 0 : 1);
      if (k.blur) x.filter = `blur(${k.blur * b.size}px)`;
      x.fillStyle = b.color;
      if (P.shadow) { x.shadowColor = `rgba(0,0,0,${P.shadow})`; x.shadowBlur = b.size * 0.12; x.shadowOffsetY = b.size * 0.07; x.fillText(ch, 0, 0); x.shadowOffsetY = 0; }
      if (P.glowAmt) { x.shadowColor = P.glow; x.shadowBlur = b.size * 0.6 * P.glowAmt; x.fillText(ch, 0, 0); }
      x.shadowBlur = 0; x.fillText(ch, 0, 0);
      x.restore();
      off += b.widths[i];
    });
    x.restore();
  }
}
function drawDeco(x, L, P, t, left, wd, boxes, unit, W, H, out) {
  if (!boxes.length) return;
  const p = ease((t - 0.3) / 0.9), top = boxes[0].y - unit * 0.07, bot = boxes[boxes.length - 1].y + unit * 0.09, mid = left + wd / 2;
  x.save(); x.globalAlpha = out; x.fillStyle = x.strokeStyle = P.c2; x.lineWidth = Math.max(2, H / 360);
  if (L.deco === 'lines') for (const yy of [top, bot]) x.fillRect(mid - (wd / 2) * p, yy, wd * p, x.lineWidth);
  if (L.deco === 'bar') x.fillRect(left, bot, wd * p, unit * 0.018);
  if (L.deco === 'dots') for (let i = 0; i < 21; i++) { x.globalAlpha = out * p * (0.5 + 0.5 * Math.sin(t * 3 + i)); x.beginPath(); x.arc(left + (wd * i) / 20, bot, H / 240, 0, 7); x.fill(); }
  if (L.deco === 'brackets') {
    const a = unit * 0.05, l = left - a * (2 - p), r = left + wd + a * (2 - p); x.globalAlpha = out * p;
    x.beginPath(); x.moveTo(l + a, top); x.lineTo(l, top); x.lineTo(l, bot); x.lineTo(l + a, bot); x.moveTo(r - a, top); x.lineTo(r, top); x.lineTo(r, bot); x.lineTo(r - a, bot); x.stroke();
  }
  if (L.deco === 'plate') { x.globalAlpha = out * 0.85; x.fillStyle = '#c4161c'; x.fillRect(left - unit * 0.04, top, (wd + unit * 0.08) * p, bot - top); }
  if (L.deco === 'confetti') for (let i = 0; i < 90; i++) {
    x.save(); x.globalAlpha = out * clamp(t); x.fillStyle = `hsl(${rand(i) * 360} 90% 60%)`;
    x.translate(rand(i + 1) * W, ((rand(i + 2) + t * (0.08 + rand(i + 3) * 0.15)) % 1) * H); x.rotate(t * 3 + i); x.fillRect(-H / 200, -H / 400, H / 100, H / 200); x.restore();
  }
  x.restore();
}
