'use strict';
const $ = (s, r = document) => r.querySelector(s);
function el(tag, props = {}, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e && k !== 'list') e[k] = v;
    else e.setAttribute(k, v);
  }
  e.append(...kids.flat().filter((x) => x !== null && x !== undefined && x !== false));
  return e;
}
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const ease = (t) => { t = clamp(t); return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const rand = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
const canvas = (w, h) => el('canvas', { width: w, height: h });
const cache = new Map();
/* reusable scratch canvas, cleared and reset on every request */
function scratch(key, w, h) {
  let c = cache.get(key);
  if (!c) { c = canvas(w, h); cache.set(key, c); }
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  const x = c.getContext('2d');
  x.setTransform(1, 0, 0, 1, 0, 0); x.globalAlpha = 1; x.globalCompositeOperation = 'source-over'; x.filter = 'none'; x.shadowBlur = 0; x.shadowColor = 'transparent';
  x.clearRect(0, 0, w, h);
  return [c, x];
}

function toast(msg, err) {
  const d = el('div', { className: err ? 'err' : '' }, msg);
  $('#toast').append(d);
  setTimeout(() => d.remove(), err ? 12000 : 5000);
}
const fail = (e) => { const m = String(e.message || e).replace(/^Error invoking remote method '\w+': (Error: )?/, ''); if (!/cancel/i.test(m)) toast(m, true); window.api.log(m); };

let cancelBusy = null;
function busy(text, frac, onCancel) {
  $('#busy').hidden = false;
  $('#busyText').textContent = text;
  if (frac === undefined || frac === null) $('#busyBar').removeAttribute('value'); else $('#busyBar').value = frac;
  if (onCancel !== undefined) { cancelBusy = onCancel; $('#busyCancel').hidden = !onCancel; }
}
const idle = () => { $('#busy').hidden = true; cancelBusy = null; };

const settings = { gpu: '0', favorites: [], outDir: '', wheel: null };
const saveSettings = () => window.api.storeSet('settings', settings).catch(fail);
const isFav = (id) => settings.favorites.includes(id);
function toggleFav(id) {
  settings.favorites = isFav(id) ? settings.favorites.filter((x) => x !== id) : [...settings.favorites, id];
  saveSettings();
}
function star(id, after) {
  return el('i', { className: 'star' + (isFav(id) ? ' on' : ''), title: 'Favorite', onclick: (e) => { e.stopPropagation(); toggleFav(id); e.target.classList.toggle('on'); after && after(); } }, '★');
}

const FORMATS = [['prores4444', 'ProRes 4444 MOV (alpha)'], ['qtrle', 'QuickTime Animation MOV (alpha)'], ['png', 'PNG sequence (alpha)'], ['h264', 'H.264 MP4 (no alpha)']];
const select = (opts, value, onchange) => {
  const s = el('select', { onchange: () => onchange && onchange(s.value) }, opts.map((o) => { const [v, t] = Array.isArray(o) ? o : [o, o]; return el('option', { value: v }, t); }));
  s.value = String(value); return s;
};
const field = (label, input) => el('label', {}, label, input);
function slider(label, obj, key, min, max, step, onchange) {
  const out = el('span', {}, ' ' + obj[key]);
  return el('label', {}, label, out, el('input', { type: 'range', min, max, step, value: obj[key], oninput: (e) => { obj[key] = +e.target.value; out.textContent = ' ' + obj[key]; onchange && onchange(); } }));
}

/* Renders `frames` frames through draw(ctx,i) into ffmpeg. Used by every module's export. */
async function exportFrames({ name, format, w, h, fps, frames, draw, audioFrom }) {
  let stop = false;
  const c = canvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
  busy('Export ho raha hai...', 0, () => { stop = true; });
  const id = await window.api.encOpen({ name, format, w, h, fps, audioFrom });
  try {
    for (let i = 0; i < frames; i++) {
      if (stop) throw new Error('cancelled');
      x.setTransform(1, 0, 0, 1, 0, 0); x.clearRect(0, 0, w, h);
      x.save(); const more = await draw(x, i); x.restore();
      if (more === false) break;
      if (format === 'h264') { x.save(); x.globalCompositeOperation = 'destination-over'; x.fillStyle = '#000'; x.fillRect(0, 0, w, h); x.restore(); }
      await window.api.encWrite(id, x.getImageData(0, 0, w, h).data);
      busy(`Export: frame ${i + 1} / ${frames}`, (i + 1) / frames);
    }
    return await window.api.encClose(id);
  } catch (e) { await window.api.encAbort(id); throw e; }
  finally { idle(); }
}

/* "Add to Bin": EDIUS has no public API, so the finished file is offered for native drag & drop. */
function outputCard(box, p) {
  box.replaceChildren(el('div', { className: 'out' },
    el('div', {}, 'Saved: ' + p),
    el('div', { className: 'row' },
      el('button', { className: 'drag', draggable: true, ondragstart: (e) => { e.preventDefault(); window.api.startDrag(p); } }, '⇲ EDIUS Bin me drag karein'),
      el('button', { onclick: () => window.api.reveal(p) }, 'Folder me dikhayein'))));
}

function fromRGBA({ data, w, h }, c = canvas(w, h)) {
  c.width = w; c.height = h;
  c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(data.buffer, data.byteOffset, w * h * 4), w, h), 0, 0);
  return c;
}

/* animation loop that stops when its canvas leaves the page */
function loop(node, fn) {
  let last = performance.now(), started = false;
  const tick = (now) => {
    if (node.isConnected) started = true; else if (started) return;
    const dt = Math.min(0.1, (now - last) / 1000); last = now;
    try { fn(dt); } catch (e) { console.error(e); }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}
