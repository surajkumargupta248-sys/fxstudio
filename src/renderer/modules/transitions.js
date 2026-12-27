'use strict';
const trUI = { id: TRANSITIONS[0].id, query: '', cat: 'All', a: null, b: null, dur: 1, hold: 1, res: '1920x1080', fps: 25, format: 'prores4444', overlay: false, t: 0, out: null };
function testCard(label, hue) {
  const c = canvas(960, 540), x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 960, 540);
  g.addColorStop(0, `hsl(${hue} 70% 55%)`); g.addColorStop(1, `hsl(${hue + 50} 70% 20%)`); x.fillStyle = g; x.fillRect(0, 0, 960, 540);
  x.fillStyle = '#fff8'; for (let i = 0; i < 960; i += 80) x.fillRect(i, 0, 2, 540);
  x.fillStyle = '#fff'; x.font = 'bold 300px Segoe UI'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(label, 480, 290);
  return c;
}
let cardA, cardB;
/* a source = {file,isVideo,info,proxy video element | still canvas} */
async function loadSource(file) {
  const info = await api.probe(file), isVideo = info.duration > 0.2 && !/\.(jpe?g|png|webp|bmp)$/i.test(file);
  const still = fromRGBA(isVideo ? await api.frameAt(file, info.duration / 2, 960) : await api.imageData(file));
  return { file, isVideo, info, still };
}
function transitionsModule(root, onlyFav = false) {
  const redraw = () => { root.replaceChildren(); transitionsModule(root, onlyFav); };
  cardA ||= testCard('A', 210); cardB ||= testCard('B', 20);
  const cur = () => TRANSITIONS.find((t) => t.id === trUI.id) || TRANSITIONS[0];
  const view = canvas(960, 540), grid = el('div', { className: 'grid' }), count = el('div', { className: 'muted' }), result = el('div');
  const thumbsNow = [];
  const list = () => {
    const q = trUI.query.toLowerCase();
    const items = TRANSITIONS.filter((t) => (!onlyFav || isFav(t.id)) && (trUI.cat === 'All' || t.cat === trUI.cat) && `${t.name} ${t.cat}`.toLowerCase().includes(q));
    count.textContent = `${items.length} / ${TRANSITIONS.length} transitions`;
    thumbsNow.length = 0;
    grid.replaceChildren(...items.map((t) => {
      const c = canvas(192, 108), paint = (p) => { const x = c.getContext('2d'); x.clearRect(0, 0, 192, 108); x.save(); t.fn(x, cardA, cardB, p, 192, 108); x.restore(); };
      paint(0.42);
      thumbsNow.push({ t, c, paint });
      return el('div', { className: 'card' + (t.id === trUI.id ? ' on' : ''), onclick: (e) => { trUI.id = t.id; trUI.t = 0; for (const n of grid.children) n.classList.remove('on'); e.currentTarget.classList.add('on'); },
        onmouseenter: () => { c.hover = performance.now(); }, onmouseleave: () => { c.hover = 0; paint(0.42); } }, c, el('span', {}, t.name), star(t.id, onlyFav ? list : null));
    }));
  };
  const pick = (k) => async () => {
    const [f] = await api.openFiles('media'); if (!f) return;
    busy('Clip load...', null, null);
    try { trUI[k] = await loadSource(f); } catch (e) { fail(e); } finally { idle(); }
    redraw();
  };
  /* one clip = [A alone: hold] [transition] [B alone: hold] */
  const save = async () => {
    const t = cur(), [w, h] = trUI.res.split('x').map(Number), fps = trUI.fps, overlay = trUI.overlay;
    if (overlay && !t.overlay) return toast('Is transition ko do clips chahiye. Alpha overlay sirf Glow, Light Leak, Flash aur kuch Cinematic effects me hota hai.', true);
    if (!overlay && (!trUI.a || !trUI.b)) return toast('Clip A aur Clip B dono load karein.', true);
    const hold = overlay ? 0 : trUI.hold, total = Math.round((hold * 2 + trUI.dur) * fps), readers = [];
    const source = async (s, startSec) => {
      if (!s.isVideo) return async () => s.still;
      const s0 = Math.min(1, w / s.info.width, h / s.info.height) || 1, sw = Math.round(s.info.width * s0 / 2) * 2, sh = Math.round(s.info.height * s0 / 2) * 2;
      const id = await api.readerOpen(s.file, sw, sh, fps), c = canvas(sw, sh); readers.push(id);
      /* A plays its tail, B plays from its head */
      for (let i = 0; i < Math.round(startSec * fps); i++) if (!await api.readerNext(id)) break;
      return async () => { const data = await api.readerNext(id); if (data) fromRGBA({ data, w: sw, h: sh }, c); return c; };
    };
    const fitTo = (c, key) => { const [o, x] = scratch(key, w, h); x.fillStyle = '#000'; x.fillRect(0, 0, w, h); const s = Math.min(w / c.width, h / c.height); x.drawImage(c, (w - c.width * s) / 2, (h - c.height * s) / 2, c.width * s, c.height * s); return o; };
    try {
      let A = null, B = null;
      if (!overlay) { A = await source(trUI.a, Math.max(0, trUI.a.info.duration - hold - trUI.dur)); B = await source(trUI.b, 0); }
      trUI.out = await exportFrames({ name: t.name, format: trUI.format, w, h, fps, frames: total, draw: async (x, i) => {
        const time = i / fps, p = clamp((time - hold) / trUI.dur);
        if (overlay) return t.fn(x, null, null, i / Math.max(1, total - 1), w, h);
        const a = time < hold + trUI.dur ? fitTo(await A(), 'fa') : null, b = time >= hold ? fitTo(await B(), 'fb') : null;
        if (time < hold) x.drawImage(a, 0, 0); else if (time >= hold + trUI.dur) x.drawImage(b, 0, 0); else t.fn(x, a, b, p, w, h);
      } });
      outputCard(result, trUI.out);
    } catch (e) { fail(e); } finally { readers.forEach((id) => api.readerClose(id)); }
  };
  root.append(
    el('section', { className: 'lib wide' },
      el('div', { className: 'row' }, el('h3', {}, onlyFav ? '★ Favorite Transitions' : 'Effects Library')),
      el('input', { placeholder: 'Effect search...', value: trUI.query, oninput: (e) => { trUI.query = e.target.value; list(); } }),
      el('div', { className: 'row' }, ['All', ...new Set(TRANSITIONS.map((t) => t.cat))].map((c) => el('button', { className: trUI.cat === c ? 'on' : '', onclick: () => { trUI.cat = c; redraw(); } }, c))),
      count, grid),
    el('section', { className: 'props', style: 'width:420px' },
      el('div', { className: 'view', style: 'height:230px;flex:none' }, view),
      el('div', { className: 'row', style: 'margin-top:8px' }, el('button', { onclick: pick('a') }, trUI.a ? '✓ Clip A' : 'Clip A load'), el('button', { onclick: pick('b') }, trUI.b ? '✓ Clip B' : 'Clip B load')),
      el('label', {}, el('input', { type: 'checkbox', checked: trUI.overlay, onchange: (e) => { trUI.overlay = e.target.checked; } }), ' Sirf alpha overlay export karein (bina clips; Glow / Leak / Flash)'),
      slider('Transition (s)', trUI, 'dur', 0.2, 4, 0.1), slider('Clip A / B hold (s)', trUI, 'hold', 0, 5, 0.5),
      field('Resolution', select(['1280x720', '1920x1080', '3840x2160', '1080x1920', '1080x1080'], trUI.res, (v) => { trUI.res = v; })),
      field('FPS', select([23.976, 25, 29.97, 30, 50, 60], trUI.fps, (v) => { trUI.fps = +v; })),
      field('Format', select(FORMATS, trUI.format, (v) => { trUI.format = v; })),
      el('div', { className: 'row', style: 'margin-top:10px' }, el('button', { className: 'pri', onclick: save }, 'Apply / Export for Timeline')),
      el('p', { className: 'muted' }, 'EDIUS me transition direct lagane ka koi public API nahi hai. Yeh ek tayyar clip (A → B) ya alpha overlay banata hai, jise aap timeline par rakhte hain.'),
      result));
  if (trUI.out) outputCard(result, trUI.out);
  list();
  loop(view, (dt) => {
    trUI.t = (trUI.t + dt) % (trUI.dur + 0.8);
    const x = view.getContext('2d'), p = clamp((trUI.t - 0.4) / trUI.dur), t = cur();
    const a = trUI.a?.still || cardA, b = trUI.b?.still || cardB;
    x.clearRect(0, 0, 960, 540); x.save();
    if (trUI.overlay && t.overlay) t.fn(x, null, null, p, 960, 540); else if (p <= 0) x.drawImage(a, 0, 0, 960, 540); else if (p >= 1) x.drawImage(b, 0, 0, 960, 540); else t.fn(x, a, b, p, 960, 540);
    x.restore();
    for (const th of thumbsNow) if (th.c.hover) th.paint(((performance.now() - th.c.hover) / 1200) % 1);
  });
}
