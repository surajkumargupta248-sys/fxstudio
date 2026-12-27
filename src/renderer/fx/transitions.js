'use strict';
/* Transitions: draw(x, A, B, p, W, H). A/B may be null -> overlay-only (alpha) rendering. */
const TRANSITIONS = [];
function addT(cat, name, fn, overlay = false) { TRANSITIONS.push({ id: 'tr:' + name, name, cat, fn, overlay }); }
const img = (x, c, W, H, dx = 0, dy = 0) => { if (c) x.drawImage(c, dx, dy, W, H); };
const half = (A, B, p) => (p < 0.5 ? A : B);
const bell = (p) => Math.sin(clamp(p) * Math.PI);
function cross(x, A, B, p, W, H) { img(x, A, W, H); x.save(); x.globalAlpha = clamp(p); img(x, B, W, H); x.restore(); }
function about(x, W, H, s, rot = 0) { x.translate(W / 2, H / 2); x.rotate(rot); x.scale(s, s); x.translate(-W / 2, -H / 2); }

/* Glow */
for (const [n, col] of [['Warm Glow', '255,170,60'], ['Cool Glow', '80,170,255'], ['Pink Glow', '255,80,180'], ['Gold Glow', '255,215,90'], ['Emerald Glow', '60,255,160'], ['White Bloom', '255,255,255']])
  addT('Glow', n, (x, A, B, p, W, H) => {
    cross(x, A, B, ease(p), W, H); x.save(); x.globalCompositeOperation = 'lighter';
    const c = half(A, B, p); if (c) { x.globalAlpha = bell(p) * 0.8; x.filter = `blur(${bell(p) * H * 0.04}px) brightness(1.6)`; img(x, c, W, H); x.filter = 'none'; }
    const g = x.createRadialGradient(W / 2, H / 2, 0, W / 2, H / 2, W * 0.7); g.addColorStop(0, `rgba(${col},${bell(p)})`); g.addColorStop(1, `rgba(${col},0)`);
    x.globalAlpha = 1; x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
  }, true);
/* Blur */
const blurred = (x, c, W, H, b) => { if (!c) return; x.filter = `blur(${b}px)`; x.drawImage(c, -b * 2, -b * 2, W + b * 4, H + b * 4); x.filter = 'none'; };
addT('Blur', 'Soft Blur', (x, A, B, p, W, H) => blurred(x, half(A, B, p), W, H, bell(p) * H * 0.06));
addT('Blur', 'Heavy Blur', (x, A, B, p, W, H) => blurred(x, half(A, B, p), W, H, bell(p) * H * 0.16));
for (const [n, dx, dy] of [['Motion Blur Left', -1, 0], ['Motion Blur Right', 1, 0], ['Motion Blur Up', 0, -1], ['Motion Blur Down', 0, 1]])
  addT('Blur', n, (x, A, B, p, W, H) => {
    const e = ease(p);
    for (let i = 0; i < 8; i++) {
      const o = e - i * bell(p) * 0.025;
      x.save(); x.globalAlpha = 1 / (i + 1);
      img(x, A, W, H, dx * o * W, dy * o * H); img(x, B, W, H, dx * (o - 1) * W, dy * (o - 1) * H); x.restore();
    }
  });
/* Zoom */
for (const [n, s1, s2, blur] of [['Zoom In', 2.5, 0.4, 0], ['Zoom Out', 0.4, 2.5, 0], ['Zoom Punch', 4, 1.6, 0], ['Zoom Blur In', 2.5, 0.5, 1], ['Zoom Blur Out', 0.5, 2.5, 1], ['Gentle Push', 1.3, 1.3, 0]])
  addT('Zoom', n, (x, A, B, p, W, H) => {
    const e = ease(p), pos = p < 0.5, c = pos ? A : B; if (!c) return;
    const s = pos ? 1 + (s1 - 1) * e * 2 : 1 + (s2 - 1) * (1 - e) * 2;
    x.save(); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); if (blur) x.filter = `blur(${bell(p) * H * 0.025}px)`;
    about(x, W, H, s); img(x, c, W, H); x.restore();
    if (s1 === s2) { x.save(); x.globalAlpha = clamp((p - 0.3) / 0.4); about(x, W, H, 1 + (1 - e) * 0.3); img(x, B, W, H); x.restore(); }
  });
/* Wipe */
function wipe(name, path) {
  addT('Wipe', name, (x, A, B, p, W, H) => {
    img(x, A, W, H); const e = ease(p);
    if (e <= 0 || !B) return;
    x.save(); x.beginPath(); path(x, e, W, H); x.clip(); img(x, B, W, H); x.restore();
  });
}
wipe('Wipe Left', (x, e, W, H) => x.rect(W * (1 - e), 0, W * e, H));
wipe('Wipe Right', (x, e, W, H) => x.rect(0, 0, W * e, H));
wipe('Wipe Up', (x, e, W, H) => x.rect(0, H * (1 - e), W, H * e));
wipe('Wipe Down', (x, e, W, H) => x.rect(0, 0, W, H * e));
wipe('Circle Open', (x, e, W, H) => x.arc(W / 2, H / 2, (e * Math.hypot(W, H)) / 2, 0, 7));
wipe('Diamond Open', (x, e, W, H) => { const r = e * (W + H) / 2; x.moveTo(W / 2, H / 2 - r); x.lineTo(W / 2 + r, H / 2); x.lineTo(W / 2, H / 2 + r); x.lineTo(W / 2 - r, H / 2); });
wipe('Clock Wipe', (x, e, W, H) => { x.moveTo(W / 2, H / 2); x.arc(W / 2, H / 2, W + H, -Math.PI / 2, -Math.PI / 2 + e * Math.PI * 2); });
wipe('Venetian Blinds', (x, e, W, H) => { for (let i = 0; i < 12; i++) x.rect(0, (i * H) / 12, W, (H / 12) * e + 1); });
wipe('Vertical Blinds', (x, e, W, H) => { for (let i = 0; i < 16; i++) x.rect((i * W) / 16, 0, (W / 16) * e + 1, H); });
wipe('Barn Doors', (x, e, W, H) => x.rect(W / 2 - (W * e) / 2, 0, W * e, H));
wipe('Checkerboard', (x, e, W, H) => { const s = W / 16; for (let i = 0; i < 16; i++) for (let j = 0; j * s < H; j++) { const k = clamp(e * 2 - ((i + j) % 2)) ; if (k) x.rect(i * s, j * s, s * k + 1, s + 1); } });
wipe('Pixel Dissolve', (x, e, W, H) => { const s = W / 48; for (let i = 0; i < 48; i++) for (let j = 0; j * s < H; j++) if (rand(i * 97 + j) < e) x.rect(i * s, j * s, s + 1, s + 1); });
wipe('Diagonal Wipe', (x, e, W, H) => { const d = e * (W + H); x.moveTo(0, 0); x.lineTo(d, 0); x.lineTo(d - H, H); x.lineTo(0, H); });
/* Spin */
for (const [n, turns, zoom] of [['Spin Clockwise', 1, 0], ['Spin Counter', -1, 0], ['Spin Zoom In', 1, 1.5], ['Spin Zoom Out', -1, -0.8], ['Half Spin', 0.5, 0], ['Double Spin', 2, 0.6]])
  addT('Spin', n, (x, A, B, p, W, H) => {
    const e = ease(p), c = half(A, B, p); if (!c) return;
    x.save(); x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.filter = `blur(${bell(p) * H * 0.012}px)`;
    const a = (p < 0.5 ? e : e - 1) * Math.PI * 2 * turns;
    about(x, W, H, Math.max(0.05, 1 + zoom * bell(p)), a); img(x, c, W, H); x.restore();
  });
/* Light leaks */
for (const [n, h1, h2, dir] of [['Amber Leak', 30, 45, 1], ['Red Leak', 0, 20, -1], ['Violet Leak', 270, 320, 1], ['Teal Leak', 170, 200, -1], ['Sunset Leak', 15, 330, 1], ['Rainbow Leak', 0, 220, -1]])
  addT('Light Leak', n, (x, A, B, p, W, H) => {
    cross(x, A, B, ease(p * 2 - 0.5), W, H); x.save(); x.globalCompositeOperation = 'lighter';
    for (let i = 0; i < 6; i++) {
      const px = W * (dir > 0 ? -0.3 + p * 1.6 : 1.3 - p * 1.6) + (rand(i + h1) - 0.5) * W * 0.6, py = rand(i + h2) * H, r = H * (0.4 + rand(i) * 0.6);
      const g = x.createRadialGradient(px, py, 0, px, py, r), h = i % 2 ? h1 : h2;
      g.addColorStop(0, `hsla(${h},100%,60%,${bell(p) * 0.85})`); g.addColorStop(1, `hsla(${h},100%,50%,0)`); x.fillStyle = g; x.fillRect(0, 0, W, H);
    }
    x.restore();
  }, true);
/* Flash */
const flash = (x, W, H, a, col) => { x.save(); x.globalAlpha = clamp(a); x.fillStyle = col; x.fillRect(0, 0, W, H); x.restore(); };
for (const [n, col, k] of [['White Flash', '#fff', 1], ['Black Dip', '#000', 1], ['Gold Flash', '#ffd36b', 1], ['Blue Flash', '#7fc4ff', 1], ['Double Flash', '#fff', 2], ['Strobe Flash', '#fff', 5]])
  addT('Flash', n, (x, A, B, p, W, H) => { img(x, half(A, B, p), W, H); flash(x, W, H, k === 1 ? bell(p) * bell(p) : Math.pow(Math.sin(p * Math.PI * k), 2), col); }, true);
/* Glitch */
for (const [n, bands, amp, rgb, blocks] of [['Slice Glitch', 24, 0.15, 0, 0], ['RGB Split', 1, 0, 1, 0], ['Digital Tear', 60, 0.3, 1, 0], ['Block Glitch', 8, 0.05, 0, 40], ['VHS Glitch', 120, 0.04, 1, 4], ['Data Mosh', 14, 0.4, 0, 25]])
  addT('Glitch', n, (x, A, B, p, W, H) => {
    const c = half(A, B, p), k = bell(p), f = Math.floor(p * 30); if (!c) return;
    const [s, sx] = scratch('gl', W, H); img(sx, c, W, H);
    for (let i = 0; i < bands; i++) { const h = H / bands, o = bands > 1 && rand(i + f * 7) > 0.4 ? (rand(i * 3 + f) - 0.5) * W * amp * k * 2 : 0; x.drawImage(s, 0, i * h, W, h + 1, o, i * h, W, h + 1); }
    if (rgb) for (const [col, d] of [['#ff0000', -1], ['#00ffff', 1]]) {
      const [t, tx] = scratch('gc' + d, W, H); tx.drawImage(s, 0, 0); tx.globalCompositeOperation = 'multiply'; tx.fillStyle = col; tx.fillRect(0, 0, W, H);
      x.save(); x.globalCompositeOperation = 'screen'; x.globalAlpha = k * 0.7; x.drawImage(t, d * W * 0.04 * k, 0); x.restore();
    }
    for (let i = 0; i < blocks * k; i++) { const bw = W * (0.05 + rand(i + f) * 0.2), bh = H * (0.02 + rand(i * 2 + f) * 0.08); x.drawImage(s, rand(i * 5 + f) * (W - bw), rand(i * 7 + f) * (H - bh), bw, bh, rand(i * 11 + f) * (W - bw), rand(i * 13 + f) * (H - bh), bw, bh); }
  });
/* Cinematic */
addT('Cinematic', 'Cross Dissolve', (x, A, B, p, W, H) => cross(x, A, B, p, W, H));
addT('Cinematic', 'Letterbox Close', (x, A, B, p, W, H) => { img(x, half(A, B, p), W, H); x.fillStyle = '#000'; const h = (H / 2) * bell(p); x.fillRect(0, 0, W, h + 1); x.fillRect(0, H - h - 1, W, h + 1); }, true);
addT('Cinematic', 'Iris Close', (x, A, B, p, W, H) => { img(x, half(A, B, p), W, H); x.save(); x.fillStyle = '#000'; x.beginPath(); x.rect(0, 0, W, H); x.arc(W / 2, H / 2, (Math.hypot(W, H) / 2) * Math.abs(1 - 2 * ease(p)), 0, 7, true); x.fill(); x.restore(); }, true);
addT('Cinematic', 'Film Burn', (x, A, B, p, W, H) => { cross(x, A, B, ease(p * 3 - 1), W, H); x.save(); for (let i = 0; i < 30; i++) { const px = rand(i) * W, py = rand(i + 50) * H, r = H * 0.35 * bell(p) * (0.4 + rand(i + 9)); if (r < 1) continue; const g = x.createRadialGradient(px, py, 0, px, py, r); g.addColorStop(0, 'rgba(255,250,220,.95)'); g.addColorStop(0.5, 'rgba(255,130,20,.7)'); g.addColorStop(1, 'rgba(120,20,0,0)'); x.fillStyle = g; x.fillRect(0, 0, W, H); } x.restore(); }, true);
for (const [n, dx, dy] of [['Smooth Slide Left', -1, 0], ['Smooth Slide Up', 0, -1]]) addT('Cinematic', n, (x, A, B, p, W, H) => { const e = ease(p); img(x, A, W, H, dx * e * W * 0.3, dy * e * H * 0.3); img(x, B, W, H, dx * (e - 1) * W, dy * (e - 1) * H); });
/* 3D (perspective drawn in vertical strips) */
function face(x, c, W, H, angle, radius) {
  if (!c) return;
  const N = 96, f = W * 1.8, project = (u) => {
    const lx = (u - 0.5) * W, X = lx * Math.cos(angle) + radius * Math.sin(angle), Z = -lx * Math.sin(angle) + radius * Math.cos(angle) - radius, s = f / (f - Z);
    return [W / 2 + X * s, s];
  };
  if (Math.cos(angle) <= 0.02) return;
  const [s0, sx] = scratch('3d' + (angle < 0), W, H); img(sx, c, W, H);
  for (let i = 0; i < N; i++) { const [a, sa] = project(i / N), [b, sb] = project((i + 1) / N), s = (sa + sb) / 2; if (b > a) x.drawImage(s0, (i / N) * W, 0, W / N, H, a, H / 2 - (H * s) / 2, b - a + 1, H * s); }
}
const black = (x, W, H) => { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); };
for (const [n, d] of [['Cube Left', -1], ['Cube Right', 1]]) addT('3D', n, (x, A, B, p, W, H) => { const a = ease(p) * (Math.PI / 2) * d; black(x, W, H); face(x, A, W, H, a, W / 2); face(x, B, W, H, a - (d * Math.PI) / 2, W / 2); });
for (const [n, d] of [['Flip Left', -1], ['Flip Right', 1]]) addT('3D', n, (x, A, B, p, W, H) => { const e = ease(p); black(x, W, H); if (e < 0.5) face(x, A, W, H, e * Math.PI * d, 0); else face(x, B, W, H, (e - 1) * Math.PI * d, 0); });
addT('3D', 'Swing Door', (x, A, B, p, W, H) => { const e = ease(p); img(x, B, W, H); if (!A || e >= 1) return; x.save(); x.translate(0, H / 2); x.transform(1 - e, e * 0.25, 0, 1, 0, 0); x.translate(0, -H / 2); img(x, A, W, H); x.restore(); });
addT('3D', 'Page Fold', (x, A, B, p, W, H) => { const e = ease(p); img(x, B, W, H); if (!A || e >= 1) return; x.drawImage(A, 0, 0, A.width * (1 - e), A.height, 0, 0, W * (1 - e), H); const g = x.createLinearGradient(W * (1 - e), 0, W * (1 - e) + W * 0.12, 0); g.addColorStop(0, 'rgba(0,0,0,.6)'); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(W * (1 - e), 0, W * 0.12, H); });
