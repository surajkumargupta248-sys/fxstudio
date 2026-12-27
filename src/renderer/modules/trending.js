'use strict';
const trendUI = { P: { ...TREND_DEFAULTS }, items: [], files: [], res: 1920, fps: 30, format: 'prores4444', half: false, t: 0, playing: true, out: null };
async function addMedia(files, done) {
  busy('Media import...', null, null);
  for (const f of files) {
    try { trendUI.items.push(fromRGBA(await api.imageData(f))); trendUI.files.push(f); } catch (e) { fail(new Error('Load nahi hua: ' + f)); }
  }
  idle(); done && done();
}
function demoCards() {
  return Array.from({ length: 8 }, (_, i) => {
    const c = canvas(600, 800), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 600, 800);
    g.addColorStop(0, `hsl(${i * 45} 75% 55%)`); g.addColorStop(1, `hsl(${i * 45 + 60} 70% 25%)`);
    x.fillStyle = g; x.fillRect(0, 0, 600, 800); x.fillStyle = '#fff'; x.font = 'bold 200px Segoe UI'; x.textAlign = 'center'; x.fillText(i + 1, 300, 470);
    return c;
  });
}
const demo = [];
function trendingModule(root) {
  const redraw = () => { root.replaceChildren(); trendingModule(root); };
  const P = trendUI.P, view = canvas(16, 9), result = el('div');
  if (!demo.length) demo.push(...demoCards());
  const dims = (long) => { const [a, b] = P.ratio.split(':').map(Number), s = long / Math.max(a, b); return [Math.round(a * s / 2) * 2, Math.round(b * s / 2) * 2]; };
  const size = () => { [view.width, view.height] = dims(trendUI.half ? 480 : 960); };
  const items = () => trendUI.items.length ? trendUI.items : demo;
  const open = async () => addMedia(await api.openFiles('media', true), redraw);
  const save = async () => {
    if (!trendUI.items.length) return toast('Pehle apni photos add karein.', true);
    const [w, h] = dims(trendUI.res), q = { ...P }, fps = trendUI.fps, list = [...trendUI.items];
    try {
      trendUI.out = await exportFrames({ name: q.template, format: trendUI.format, w, h, fps, frames: Math.round(q.duration * fps), draw: (x, i) => drawTrend(x, w, h, i / fps, list, q) });
      outputCard(result, trendUI.out);
    } catch (e) { fail(e); }
  };
  const seek = el('input', { type: 'range', min: 0, max: 1, step: 0.001, oninput: (e) => { trendUI.playing = false; trendUI.t = e.target.value * P.duration; } });
  root.append(
    el('section', { className: 'lib' },
      el('button', { className: 'pri', onclick: open }, '+ Photos / Videos add karein'),
      el('button', { onclick: () => { trendUI.items = []; trendUI.files = []; redraw(); } }, 'Sab hatayein'),
      el('div', { className: 'muted' }, trendUI.items.length ? `${trendUI.items.length} items (video ka pehla frame card banta hai)` : 'Files yahan drag karein. Abhi demo cards dikh rahe hain.'),
      el('div', { className: 'grid' }, TREND_TEMPLATES.map((n) => el('div', { className: 'card' + (P.template === n ? ' on' : ''), onclick: () => { P.template = n; redraw(); } }, thumbTrend(n), el('span', {}, n))))),
    el('section', { className: 'stage' },
      el('div', { className: 'row' }, ['9:16', '4:5', '1:1', '3:4', '16:9'].map((r) => el('button', { className: P.ratio === r ? 'on' : '', onclick: () => { P.ratio = r; redraw(); } }, r)),
        el('button', { className: trendUI.half ? 'on' : '', onclick: () => { trendUI.half = !trendUI.half; redraw(); } }, trendUI.half ? 'Preview: Half' : 'Preview: Full')),
      el('div', { className: 'view' }, view),
      el('div', { className: 'row' }, el('button', { onclick: () => { trendUI.playing = !trendUI.playing; } }, '⏯'), seek)),
    el('section', { className: 'props' },
      el('h3', {}, 'Motion'), slider('Rotation speed', P, 'speed', 0, 4, 0.1), slider('Duration (s)', P, 'duration', 3, 60, 1), slider('Camera zoom', P, 'cameraZoom', -0.3, 0.5, 0.01), slider('Camera sway', P, 'tilt', 0, 0.3, 0.01), slider('Perspective', P, 'perspective', 0.2, 2.5, 0.1),
      el('h3', {}, 'Cards'), slider('Number of cards', P, 'cards', 3, 20, 1), field('Card layout', select(['3:4', '4:5', '1:1', '4:3', '16:9', '9:16'], P.layout, (v) => { P.layout = v; })), slider('Card size', P, 'size', 0.3, 2, 0.05), slider('Card spacing', P, 'spacing', 0.6, 2, 0.05), slider('Card corners', P, 'corner', 0, 0.5, 0.01), slider('Border', P, 'border', 0, 0.03, 0.001),
      field('Border color', el('input', { type: 'color', value: P.borderColor, oninput: (e) => { P.borderColor = e.target.value; } })), slider('Shadow', P, 'shadow', 0, 1, 0.05),
      el('h3', {}, 'Position'), slider('X', P, 'x', 0, 1, 0.01), slider('Y', P, 'y', 0, 1, 0.01), slider('Scale', P, 'scale', 0.3, 2, 0.05),
      field('Background', select([['transparent', 'Transparent'], ['color', 'Solid color']], P.bg, (v) => { P.bg = v; })), field('Background color', el('input', { type: 'color', value: P.bgColor, oninput: (e) => { P.bgColor = e.target.value; } })),
      el('h3', {}, 'Output'), field('Resolution (long side)', select([[1280, '1280'], [1920, '1920'], [3840, '3840']], trendUI.res, (v) => { trendUI.res = +v; })), field('FPS', select([24, 25, 30, 50, 60], trendUI.fps, (v) => { trendUI.fps = +v; })), field('Format', select(FORMATS, trendUI.format, (v) => { trendUI.format = v; })),
      el('div', { className: 'row', style: 'margin-top:10px' }, el('button', { className: 'pri', onclick: save }, 'Save MOV / Add to Bin'), el('button', { onclick: () => savePreset('trending', { P }) }, 'Preset save karein')),
      el('div', { style: 'margin-top:10px' }, result)));
  if (trendUI.out) outputCard(result, trendUI.out);
  size();
  loop(view, (dt) => {
    if (trendUI.playing) { trendUI.t = (trendUI.t + dt) % P.duration; seek.value = trendUI.t / P.duration; }
    const x = view.getContext('2d'); x.clearRect(0, 0, view.width, view.height);
    drawTrend(x, view.width, view.height, trendUI.t, items(), P);
  });
}
function thumbTrend(n) {
  const c = canvas(240, 135);
  drawTrend(c.getContext('2d'), 240, 135, 1.4, demo, { ...TREND_DEFAULTS, template: n });
  return c;
}
