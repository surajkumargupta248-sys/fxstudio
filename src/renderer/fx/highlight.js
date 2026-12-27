'use strict';
/* Subject highlighter: src = video frame canvas, cut = same frame with AI matte as alpha. */
const HL_EFFECTS = [
  ['Neon Aura', 'aura', '#00e5ff', '#8a5cff'], ['Cyber Edge', 'edge', '#00ffc8', '#00a2ff'], ['Dual Neon', 'dual', '#ff2bd6', '#00e5ff'],
  ['Neon Pulse', 'pulse', '#39ff14', '#00ffa2'], ['Electric Halo', 'electric', '#7fd4ff', '#ffffff'], ['Divine Aura', 'divine', '#ffe9a8', '#ffffff'],
  ['Solar Shield', 'shield', '#ffb000', '#ff4d00'], ['Cosmic Halo', 'cosmic', '#9d6bff', '#ff7ad9'], ['Mystic Glow', 'mystic', '#b44dff', '#3dffd0'],
  ['Plasma Aura', 'plasma', '#ff3b7f', '#4d6bff'], ['Holo Edge', 'holo', '#66ffff', '#ff66ff'], ['Cyber Scan', 'scan', '#00ff9d', '#00e5ff'],
  ['Digital Ghost', 'ghost', '#66d9ff', '#ff4d88'], ['Quantum Trace', 'trace', '#ffffff', '#00c8ff'], ['Matrix Halo', 'matrix', '#00ff41', '#b6ffb6'],
  ['Cinema Focus', 'focus', '#ffffff', '#000000'], ['Noir Spotlight', 'noir', '#ffffff', '#000000'], ['Color Isolation', 'isolate', '#ffffff', '#000000'],
  ['Velvet Shadow', 'velvet', '#3a0a2e', '#000000'], ['Phantom Focus', 'phantom', '#9fb4ff', '#0a0f2a'], ['Spectrum Pulse', 'spectrum', '#ff0000', '#0000ff'],
].map(([name, type, c1, c2], i) => ({ id: 'hl' + i, name, type, c1, c2, cat: i < 15 ? 'Glow & Tech' : 'Focus & Mood' }));
const defaultHlParams = (e) => ({ intensity: 1, glow: 1, outline: 1, speed: 1, feather: 2, c1: e.c1, c2: e.c2 });

function silhouette(cut, color, key) {
  const [c, x] = scratch(key, cut.width, cut.height);
  x.drawImage(cut, 0, 0); x.globalCompositeOperation = 'source-in'; x.fillStyle = color; x.fillRect(0, 0, c.width, c.height);
  return c;
}
/* ring of width r around the subject */
function outlineOf(cut, color, r, key) {
  const sil = silhouette(cut, color, key + 's'), [c, x] = scratch(key, cut.width, cut.height);
  for (let i = 0; i < 16; i++) x.drawImage(sil, Math.cos((i / 16) * Math.PI * 2) * r, Math.sin((i / 16) * Math.PI * 2) * r);
  x.globalCompositeOperation = 'destination-out'; x.drawImage(cut, 0, 0);
  return c;
}
function glowDraw(x, img, blur, alpha, passes = 2) {
  x.save(); x.globalCompositeOperation = 'lighter'; x.globalAlpha = clamp(alpha);
  x.filter = `blur(${Math.max(0, blur)}px)`;
  for (let i = 0; i < passes; i++) x.drawImage(img, 0, 0);
  x.restore();
}

/* layers = {background, effect, subject} booleans */
function drawHighlight(x, src, cut, t, fx, P, layers = { background: true, effect: true, subject: true }) {
  const W = x.canvas.width, H = x.canvas.height, u = Math.min(W, H) / 540, tt = t * P.speed, I = P.intensity, G = P.glow, O = P.outline;
  const moody = ['focus', 'noir', 'isolate', 'velvet', 'phantom'].includes(fx.type);
  if (layers.background) {
    x.save();
    if (layers.effect) {
      if (fx.type === 'focus') x.filter = `blur(${8 * u * I}px) brightness(${1 - 0.3 * clamp(I)})`;
      if (fx.type === 'noir') x.filter = `grayscale(1) brightness(${1 - 0.6 * clamp(I)}) contrast(1.2)`;
      if (fx.type === 'isolate') x.filter = `grayscale(${clamp(I)})`;
      if (fx.type === 'velvet') x.filter = `brightness(${1 - 0.55 * clamp(I)}) saturate(.6)`;
      if (fx.type === 'phantom') x.filter = `grayscale(.8) blur(${4 * u * I}px) brightness(.55)`;
    }
    x.drawImage(src, 0, 0, W, H); x.restore();
    if (layers.effect && (fx.type === 'velvet' || fx.type === 'noir' || fx.type === 'phantom')) {
      const g = x.createRadialGradient(W / 2, H * 0.45, H * 0.15, W / 2, H * 0.5, Math.max(W, H) * 0.7);
      g.addColorStop(0, 'transparent'); g.addColorStop(1, P.c1);
      x.save(); x.globalAlpha = clamp(0.75 * I); x.fillStyle = g; x.fillRect(0, 0, W, H); x.restore();
    }
  }
  if (layers.effect) {
    const ring = (col, r, key) => outlineOf(cut, col, Math.max(1, r * u), key);
    const pulse = 0.5 + 0.5 * Math.sin(tt * 6);
    switch (fx.type) {
      case 'aura': glowDraw(x, ring(P.c1, 9, 'a'), 14 * u * G, I); glowDraw(x, ring(P.c2, 20, 'b'), 28 * u * G, I * 0.8); glowDraw(x, ring('#fff', 2 * O, 'c'), 1, I, 1); break;
      case 'edge': glowDraw(x, ring(P.c1, 3 * O, 'a'), 6 * u * G, I); x.drawImage(ring(P.c2, 1.5 * O, 'b'), 0, 0); break;
      case 'dual': { const d = 8 * u; for (const [col, sx, k] of [[P.c1, -d, 'a'], [P.c2, d, 'b']]) { const o = ring(col, 5 * O, k); x.save(); x.translate(sx, 0); glowDraw(x, o, 9 * u * G, I); x.restore(); } break; }
      case 'pulse': { const o = ring(P.c1, (3 + 9 * pulse) * O, 'a'); glowDraw(x, o, (6 + 20 * pulse) * u * G, I); glowDraw(x, ring(P.c2, 2, 'b'), 2, I, 1); break; }
      case 'electric': {
        const o = ring(P.c1, 6 * O, 'a'), [c, y] = scratch('el', W, H), sh = Math.max(2, Math.round(5 * u)), f = Math.floor(tt * 18);
        for (let r = 0; r < H; r += sh) y.drawImage(o, 0, r, W, sh, (rand(r + f * 13) - 0.5) * 18 * u * I, r, W, sh);
        glowDraw(x, c, 10 * u * G, I); glowDraw(x, c, 0, I, 1); break;
      }
      case 'divine': {
        x.save(); x.globalCompositeOperation = 'lighter'; x.translate(W / 2, H * 0.3);
        for (let i = 0; i < 18; i++) { x.rotate(Math.PI / 9 + (i ? 0 : tt * 0.2)); x.globalAlpha = clamp(0.09 * I * (0.6 + 0.4 * Math.sin(tt * 2 + i))); x.fillStyle = P.c1; x.beginPath(); x.moveTo(0, 0); x.lineTo(W, -W * 0.05); x.lineTo(W, W * 0.05); x.fill(); }
        x.restore(); glowDraw(x, ring(P.c1, 12, 'a'), 24 * u * G, I); glowDraw(x, ring(P.c2, 2 * O, 'b'), 3, I, 1); break;
      }
      case 'shield': for (let i = 3; i >= 1; i--) { const o = ring(i % 2 ? P.c1 : P.c2, i * 11, 'a' + i); glowDraw(x, o, 4 * u * G, I * (0.35 + 0.65 * (((tt * 1.5 - i / 3) % 1 + 1) % 1)), 1); } break;
      case 'cosmic':
      case 'mystic': {
        glowDraw(x, ring(P.c1, 14, 'a'), 22 * u * G, I); glowDraw(x, ring(P.c2, 4 * O, 'b'), 7 * u * G, I * 0.8, 1);
        const [c, y] = scratch('st', W, H);
        for (let i = 0; i < 260; i++) {
          const a = rand(i) * 7 + tt * (fx.type === 'cosmic' ? 0.35 : -0.15), rr = (0.15 + rand(i + 1) * 0.45) * H;
          const px = fx.type === 'cosmic' ? W / 2 + Math.cos(a) * rr : rand(i + 2) * W + Math.sin(tt + i) * 20 * u;
          const py = fx.type === 'cosmic' ? H / 2 + Math.sin(a) * rr : (((rand(i + 3) - tt * 0.07) % 1) + 1) % 1 * H;
          y.fillStyle = i % 2 ? P.c1 : P.c2; y.beginPath(); y.arc(px, py, (1 + rand(i + 4) * 2.5) * u, 0, 7); y.fill();
        }
        glowDraw(x, c, 1, I, 1); break;
      }
      case 'plasma': {
        const o = ring(P.c1, 16, 'a'), [c, y] = scratch('pl', W, H);
        y.drawImage(o, 0, 0); y.globalCompositeOperation = 'source-atop';
        for (let i = 0; i < 9; i++) { const px = W * (0.5 + 0.45 * Math.sin(tt * (0.7 + i * 0.13) + i)), py = H * (0.5 + 0.45 * Math.cos(tt * (0.9 + i * 0.11) + i * 2)); const g = y.createRadialGradient(px, py, 0, px, py, H * 0.3); g.addColorStop(0, i % 2 ? P.c2 : '#ffffff'); g.addColorStop(1, 'transparent'); y.fillStyle = g; y.fillRect(0, 0, W, H); }
        glowDraw(x, c, 9 * u * G, I); break;
      }
      case 'holo': {
        const o = ring(P.c1, 5 * O, 'a'), [c, y] = scratch('ho', W, H);
        y.drawImage(o, 0, 0); y.globalCompositeOperation = 'source-in';
        const g = y.createLinearGradient(0, (tt * 120 * u) % H - H, 0, (tt * 120 * u) % H + H);
        for (let i = 0; i <= 8; i++) g.addColorStop(i / 8, i % 2 ? P.c1 : P.c2);
        y.fillStyle = g; y.fillRect(0, 0, W, H); glowDraw(x, c, 8 * u * G, I); glowDraw(x, c, 0, I, 1); break;
      }
      case 'ghost': { for (const [col, dir, k] of [[P.c1, -1, 'a'], [P.c2, 1, 'b']]) { x.save(); x.translate(dir * (18 + 10 * Math.sin(tt * 3)) * u, 0); glowDraw(x, silhouette(cut, col, k), 3 * u * G, 0.45 * I, 1); x.restore(); } break; }
      case 'trace': {
        const o = ring(P.c2, 3 * O, 'a'), [c, y] = scratch('tr', W, H);
        y.drawImage(o, 0, 0); y.globalCompositeOperation = 'destination-in'; y.beginPath(); y.moveTo(W / 2, H / 2);
        for (let i = 0; i < 3; i++) { const a = tt * 3 + (i * Math.PI * 2) / 3; y.moveTo(W / 2, H / 2); y.arc(W / 2, H / 2, W + H, a, a + 0.8); }
        y.fill(); glowDraw(x, ring(P.c1, 1.5 * O, 'b'), 1, 0.45 * I, 1); glowDraw(x, c, 10 * u * G, I); glowDraw(x, c, 0, I, 1); break;
      }
      case 'matrix': {
        glowDraw(x, ring(P.c1, 10, 'a'), 15 * u * G, I);
        const [c, y] = scratch('mx', W, H), s = Math.max(8, Math.round(15 * u)); y.font = `bold ${s}px Consolas, monospace`;
        for (let cx = 0, i = 0; cx < W; cx += s, i++) { const head = ((tt * (0.25 + rand(i) * 0.5) + rand(i + 7)) % 1.4) * H; for (let k = 0; k < 14; k++) { y.globalAlpha = 1 - k / 14; y.fillStyle = k ? P.c1 : P.c2; y.fillText(String.fromCharCode(0x30a0 + Math.floor(rand(i * 31 + k + Math.floor(tt * 8)) * 90)), cx, head - k * s); } }
        const halo = ring('#fff', 60, 'h'); y.globalAlpha = 1; y.globalCompositeOperation = 'destination-in'; y.drawImage(halo, 0, 0);
        glowDraw(x, c, 0, I, 1); break;
      }
      case 'spectrum': { const hue = (tt * 90) % 360; for (let i = 0; i < 4; i++) glowDraw(x, ring(`hsl(${(hue + i * 80) % 360} 100% 60%)`, (4 + i * 8 + 4 * pulse) * O, 's' + i), (3 + i * 3) * u * G, I * (1 - i * 0.18), 1); break; }
      case 'scan': glowDraw(x, ring(P.c1, 3 * O, 'a'), 7 * u * G, I); break;
      case 'focus': glowDraw(x, ring(P.c1, 3 * O, 'a'), 10 * u * G, 0.35 * I, 1); break;
      case 'noir': glowDraw(x, ring(P.c1, 4 * O, 'a'), 16 * u * G, 0.5 * I, 1); break;
      case 'isolate': x.drawImage(ring(P.c1, 2 * O, 'a'), 0, 0); break;
      case 'velvet': glowDraw(x, ring('#ff4fb0', 6 * O, 'a'), 20 * u * G, 0.5 * I, 1); break;
      case 'phantom': glowDraw(x, ring(P.c1, 8 * O, 'a'), 18 * u * G, I, 1); break;
    }
  }
  if (layers.subject) x.drawImage(cut, 0, 0, W, H);
  if (layers.effect && (fx.type === 'scan' || fx.type === 'holo')) {
    const [c, y] = scratch('sc', W, H), pos = ((tt * 0.45) % 1) * H;
    y.fillStyle = P.c1;
    for (let r = (tt * 40) % 6; r < H; r += 6 * Math.max(1, u)) { y.globalAlpha = 0.18; y.fillRect(0, r, W, 2 * u); }
    if (fx.type === 'scan') { const g = y.createLinearGradient(0, pos - 80 * u, 0, pos); g.addColorStop(0, 'transparent'); g.addColorStop(1, P.c2); y.globalAlpha = 1; y.fillStyle = g; y.fillRect(0, pos - 80 * u, W, 80 * u); y.fillStyle = '#fff'; y.fillRect(0, pos, W, 2 * u); }
    y.globalAlpha = 1; y.globalCompositeOperation = 'destination-in'; y.drawImage(cut, 0, 0);
    glowDraw(x, c, 0, 0.8 * I, 1);
  }
}
