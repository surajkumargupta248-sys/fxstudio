'use strict';
/* AI Video Masking + Subject Highlighter share one clip/matte workflow. */
const clip = { file: null, matte: null, video: null, url: null, boxes: { add: [], remove: [] }, info: null };

async function loadClip(file, redraw) {
  busy('Video load ho rahi hai...', null, null);
  try {
    const p = await api.proxy(file);
    if (!p.info.hasVideo) throw new Error('Video stream nahi mila.');
    Object.assign(clip, { file, matte: null, url: p.url, info: p.info, boxes: { add: [], remove: [] }, packed: false });
    redraw && redraw();
  } catch (e) { fail(e); } finally { idle(); }
}
async function refreshPreview() {
  busy('Preview ban raha hai...', null, null);
  clip.url = await api.mattePreview(clip.matte.id); clip.packed = true;
}
async function track(quality) {
  if (!clip.file) return toast('Pehle video kholein.', true);
  busy('AI model load ho raha hai...', null, () => api.matteCancel());
  try {
    clip.matte = await api.matteStart({ file: clip.file, device: settings.gpu, quality });
    clip.boxes = { add: [], remove: [] };
    await refreshPreview();
    toast(`Tracking poori: ${clip.matte.frames} frames, ${clip.matte.used}`);
    return true;
  } catch (e) { fail(e); } finally { idle(); }
}

/* matte gray bytes -> canvas with that value as alpha */
function alphaCanvas(gray, w, h, key) {
  const [c, x] = scratch(key, w, h), im = x.createImageData(w, h);
  for (let i = 0; i < gray.length; i++) { im.data[i * 4 + 3] = gray[i]; im.data[i * 4] = im.data[i * 4 + 1] = im.data[i * 4 + 2] = 255; }
  x.putImageData(im, 0, 0);
  return c;
}
function cutoutCanvas(src, alpha, feather, W, H) {
  const [c, x] = scratch('cut', W, H);
  x.drawImage(src, 0, 0, W, H); x.globalCompositeOperation = 'destination-in';
  if (feather) x.filter = `blur(${feather * Math.min(W, H) / 540}px)`;
  x.drawImage(alpha, 0, 0, W, H);
  return c;
}

/* export pipeline: decode source + matte frame by frame, composite, encode */
async function exportClip(name, format, long, audio, compose) {
  const i = clip.info, m = clip.matte;
  const s = Math.min(1, long / Math.max(i.width, i.height)), w = Math.round(i.width * s / 2) * 2, h = Math.round(i.height * s / 2) * 2;
  const rid = await api.readerOpen(clip.file, w, h, i.fps), frame = canvas(w, h);
  try {
    return await exportFrames({ name, format, w, h, fps: i.fps, frames: m.frames, audioFrom: audio ? clip.file : null, draw: async (x, n) => {
      const data = await api.readerNext(rid);
      if (!data) return false;
      fromRGBA({ data, w, h }, frame);
      const alpha = alphaCanvas(await api.matteFrame(m.id, n), m.w, m.h, 'al');
      compose(x, frame, alpha, n / i.fps, w, h);
    } });
  } finally { api.readerClose(rid); }
}

function player(onFrame) {
  const video = el('video', { playsInline: true }), view = canvas(640, 360), seek = el('input', { type: 'range', min: 0, max: 1, step: 0.0001, value: 0 });
  const time = el('span', { className: 'muted' }, '0.00s'), play = el('button', {}, '▶ Play');
  if (clip.url) video.src = clip.url;
  video.loop = true;
  /* Chromium only presents frames for a video that is in the page, and only after a seek or play */
  video.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0.01;pointer-events:none';
  video.onloadeddata = () => { video.currentTime = 0.001; };
  const src = canvas(2, 2);
  const msrc = canvas(2, 2);
  const dur = () => video.duration || 1;
  play.onclick = () => { if (!clip.url) return; video.paused ? video.play() : video.pause(); };
  seek.oninput = () => { video.pause(); video.currentTime = +seek.value * dur(); };
  const step = (d) => { video.pause(); video.currentTime = clamp(video.currentTime + d / (clip.info?.fps || 25), 0, dur()); };
  const bar = el('div', { className: 'row' }, el('button', { onclick: () => step(-1), title: 'Pichla frame' }, '⏮'), play, el('button', { onclick: () => step(1), title: 'Agla frame' }, '⏭'), seek, time, video);
  loop(view, () => {
    play.textContent = video.paused ? '▶ Play' : '⏸ Pause';
    if (!video.videoWidth) return;
    if (!video.paused) seek.value = video.currentTime / dur();
    time.textContent = video.currentTime.toFixed(2) + 's';
    const W = video.videoWidth, H = clip.packed ? video.videoHeight / 2 : video.videoHeight;
    if (view.width !== W || view.height !== H) { view.width = W; view.height = H; }
    if (src.width !== W || src.height !== H) { src.width = msrc.width = W; src.height = msrc.height = H; }
    src.getContext('2d').drawImage(video, 0, 0, W, H, 0, 0, W, H);
    let alpha = null;
    if (clip.packed) {
      const mx = msrc.getContext('2d', { willReadFrequently: true });
      mx.drawImage(video, 0, H, W, H, 0, 0, W, H);
      const im = mx.getImageData(0, 0, W, H), d = im.data;
      for (let i = 0; i < d.length; i += 4) d[i + 3] = d[i];
      const [a, ax] = scratch('pa', W, H); ax.putImageData(im, 0, 0); alpha = a;
    }
    const x = view.getContext('2d');
    x.clearRect(0, 0, W, H);
    onFrame(x, src, alpha, video.currentTime, W, H);
  });
  return { video, view, bar, frameIndex: () => Math.round(video.currentTime * (clip.info?.fps || 25)) };
}

const maskUI = { mode: 'Overlay', feather: 2, quality: 960, tool: 'add', format: 'prores4444', out: null };
function maskingModule(root) {
  const redraw = () => { root.replaceChildren(); maskingModule(root); };
  let drag = null;
  const P = player((x, src, alpha, t, W, H) => {
    if (!alpha) x.drawImage(src, 0, 0);
    else if (maskUI.mode === 'Matte') { x.fillStyle = '#000'; x.fillRect(0, 0, W, H); const [a, ax] = scratch('mm', W, H); ax.filter = `blur(${maskUI.feather * Math.min(W, H) / 540}px)`; ax.drawImage(alpha, 0, 0); x.drawImage(a, 0, 0); }
    else if (maskUI.mode === 'Cutout') x.drawImage(cutoutCanvas(src, alpha, maskUI.feather, W, H), 0, 0);
    else if (maskUI.mode === 'Overlay') { x.drawImage(src, 0, 0); const [a, ax] = scratch('ov', W, H); ax.drawImage(alpha, 0, 0); ax.globalCompositeOperation = 'source-in'; ax.fillStyle = 'rgba(255,40,90,.55)'; ax.fillRect(0, 0, W, H); x.drawImage(a, 0, 0); }
    else x.drawImage(src, 0, 0);
    x.lineWidth = Math.max(2, W / 300);
    for (const [k, col] of [['add', '#3dff7a'], ['remove', '#ff4040']]) for (const b of clip.boxes[k]) { x.strokeStyle = col; x.strokeRect(b.x * W, b.y * H, b.w * W, b.h * H); }
    if (drag) { x.strokeStyle = '#fff'; x.strokeRect(drag.x * W, drag.y * H, drag.w * W, drag.h * H); }
  });
  const at = (e) => { const r = P.view.getBoundingClientRect(); return [clamp((e.clientX - r.left) / r.width), clamp((e.clientY - r.top) / r.height)]; };
  let start = null, refFrame = 0;
  P.view.onpointerdown = (e) => { if (!clip.matte) return; P.video.pause(); P.view.setPointerCapture(e.pointerId); start = at(e); };
  P.view.onpointermove = (e) => { if (!start) return; const [x, y] = at(e); drag = { x: Math.min(x, start[0]), y: Math.min(y, start[1]), w: Math.abs(x - start[0]), h: Math.abs(y - start[1]) }; };
  P.view.onpointerup = async () => {
    const b = drag; start = drag = null;
    if (!b || b.w < 0.01 || b.h < 0.01) return;
    refFrame = P.frameIndex(); clip.boxes[maskUI.tool].push(b);
    await applyBoxes();
  };
  const applyBoxes = async () => {
    busy('Selection puri video me track ho rahi hai...', null, null);
    try { await api.matteSelect(clip.matte.id, refFrame, clip.boxes.add, clip.boxes.remove); await refreshPreview(); P.video.src = clip.url; }
    catch (e) { fail(e); } finally { idle(); }
  };
  const open = async () => { const [f] = await api.openFiles('video'); if (f) loadClip(f, redraw); };
  const tool = (id, label) => el('button', { className: maskUI.tool === id ? 'on' : '', onclick: () => { maskUI.tool = id; redraw(); } }, label);
  const result = el('div');
  if (maskUI.out) outputCard(result, maskUI.out);
  const save = (kind) => async () => {
    if (!clip.matte) return toast('Pehle "AI Track" chalayein.', true);
    const f = maskUI.feather;
    const soft = (x, a, w, h) => { if (f) x.filter = `blur(${f * Math.min(w, h) / 540}px)`; x.drawImage(a, 0, 0, w, h); x.filter = 'none'; };
    try {
      maskUI.out = await exportClip(kind, maskUI.format, 3840, kind !== 'Matte', (x, src, alpha, t, w, h) => {
        if (kind === 'Matte') { x.fillStyle = '#000'; x.fillRect(0, 0, w, h); soft(x, alpha, w, h); }
        else if (kind === 'Alpha') x.drawImage(cutoutCanvas(src, alpha, f, w, h), 0, 0);
        else { x.fillStyle = '#00ff00'; x.fillRect(0, 0, w, h); x.drawImage(cutoutCanvas(src, alpha, f, w, h), 0, 0); }
      });
      outputCard(result, maskUI.out);
    } catch (e) { fail(e); }
  };
  root.append(
    el('section', { className: 'stage' },
      el('div', { className: 'row' }, el('button', { className: 'pri', onclick: open }, 'Open Video / EDIUS Clip'),
        el('button', { className: 'pri', onclick: async () => { if (await track(maskUI.quality)) redraw(); } }, '✦ AI Track (poori video)'),
        el('span', { className: 'muted' }, clip.file || 'Video ko yahan drag bhi kar sakte hain')),
      el('div', { className: 'view' }, P.view), P.bar,
      el('div', { className: 'row' }, tool('add', '+ Add Selection (box)'), tool('remove', '− Remove Selection (box)'),
        el('button', { onclick: () => { if (!clip.matte) return; clip.boxes = { add: [], remove: [] }; applyBoxes(); } }, 'Clear Frame / Selection'),
        ['Overlay', 'Matte', 'Cutout', 'Original'].map((m) => el('button', { className: maskUI.mode === m ? 'on' : '', onclick: () => { maskUI.mode = m; redraw(); } }, m)))),
    el('section', { className: 'props' },
      field('Tracking quality', select([[640, 'Fast (640)'], [960, 'Balanced (960)'], [1280, 'High (1280)']], maskUI.quality, (v) => { maskUI.quality = +v; })),
      slider('Feather', maskUI, 'feather', 0, 20, 0.5),
      field('Output format', select(FORMATS, maskUI.format, (v) => { maskUI.format = v; })),
      el('h3', {}, 'Export'),
      el('div', { className: 'row' },
        el('button', { onclick: save('Matte') }, 'Export Matte (B/W)'),
        el('button', { className: 'pri', onclick: save('Alpha') }, 'Export Alpha'),
        el('button', { onclick: save('Cutout') }, 'Cutout (green screen)')),
      el('p', { className: 'muted' }, 'Preview par mouse se box banayein: hara box = sirf yeh vyakti rakhein, laal box = is vyakti ko hatayein. Box banane ke baad selection video me aage-peeche track hoti hai. Jo do log aapas me chipke hon, woh ek hi subject gine jayenge.'),
      result));
}

const hlUI = { fx: 0, P: null, tab: 'Effects', query: '', layers: { background: true, effect: true, subject: true }, format: 'prores4444', quality: 960, res: 1920, out: null, start: null };
function highlightModule(root) {
  const redraw = () => { root.replaceChildren(); highlightModule(root); };
  const cur = () => HL_EFFECTS[hlUI.fx];
  hlUI.P ||= defaultHlParams(cur());
  const P = player((x, src, alpha, t) => {
    if (!alpha) return x.drawImage(src, 0, 0);
    drawHighlight(x, src, cutoutCanvas(src, alpha, hlUI.P.feather, src.width, src.height), t, cur(), hlUI.P, hlUI.layers);
  });
  const panel = el('div', { style: 'flex:1;min-height:0;display:flex;flex-direction:column;gap:6px' });
  const fill = () => {
    panel.replaceChildren();
    if (hlUI.tab === 'Effects') {
      const grid = el('div', { className: 'grid' });
      const list = () => {
        const q = hlUI.query.toLowerCase();
        grid.replaceChildren(...HL_EFFECTS.map((e, i) => [e, i]).filter(([e]) => e.name.toLowerCase().includes(q)).sort((a, b) => isFav(b[0].id) - isFav(a[0].id)).map(([e, i]) =>
          el('div', { className: 'card' + (i === hlUI.fx ? ' on' : ''), onclick: () => { hlUI.fx = i; hlUI.P = { ...defaultHlParams(e), feather: hlUI.P.feather }; list(); } }, hlThumb(e), el('span', {}, e.name), star(e.id, list))));
      };
      panel.append(el('input', { placeholder: 'Effect search...', value: hlUI.query, oninput: (e) => { hlUI.query = e.target.value; list(); } }), grid);
      list();
    } else if (hlUI.tab === 'Controls') {
      const p = hlUI.P;
      panel.append(el('div', { style: 'overflow:auto' },
        slider('Intensity', p, 'intensity', 0, 2, 0.05), slider('Glow', p, 'glow', 0, 3, 0.05), slider('Outline', p, 'outline', 0, 3, 0.05), slider('Speed', p, 'speed', 0, 4, 0.1), slider('Feather', p, 'feather', 0, 15, 0.5),
        field('Color 1', el('input', { type: 'color', value: p.c1, oninput: (e) => { p.c1 = e.target.value; } })),
        field('Color 2', el('input', { type: 'color', value: p.c2, oninput: (e) => { p.c2 = e.target.value; } })),
        el('div', { className: 'row', style: 'margin-top:12px' }, el('button', { onclick: () => { hlUI.P = defaultHlParams(cur()); fill(); } }, 'Reset'),
          el('button', { onclick: () => savePreset('highlight', { fx: cur().name, P: hlUI.P }) }, 'Preset save karein'))));
    } else {
      panel.append(...['effect', 'subject', 'background'].map((k) => el('label', {}, el('input', { type: 'checkbox', checked: hlUI.layers[k], onchange: (e) => { hlUI.layers[k] = e.target.checked; } }), ` ${k} layer`)),
        el('p', { className: 'muted' }, 'Background band karke ProRes export karein to sirf subject + effect transparent milega, jise EDIUS timeline par upar ke track me rakh sakte hain.'));
    }
  };
  fill();
  const result = el('div');
  if (hlUI.out) outputCard(result, hlUI.out);
  const save = async () => {
    if (!clip.matte) return toast('Pehle "Track Entire" chalayein.', true);
    try {
      const fx = cur(), p = { ...hlUI.P }, layers = { ...hlUI.layers };
      hlUI.out = await exportClip(fx.name, hlUI.format, hlUI.res, true, (x, src, alpha, t, w, h) => drawHighlight(x, src, cutoutCanvas(src, alpha, p.feather, w, h), t, fx, p, layers));
      outputCard(result, hlUI.out);
    } catch (e) { fail(e); }
  };
  root.append(
    el('section', { className: 'lib' }, el('div', { className: 'row' }, ['Effects', 'Controls', 'Layers'].map((t) => el('button', { className: hlUI.tab === t ? 'on' : '', onclick: () => { hlUI.tab = t; redraw(); } }, t))), panel),
    el('section', { className: 'stage' },
      el('div', { className: 'row' }, el('button', { className: 'pri', onclick: async () => { const [f] = await api.openFiles('video'); if (f) loadClip(f, redraw); } }, 'Open Video'),
        el('button', { className: 'pri', onclick: async () => { if (await track(hlUI.quality)) redraw(); } }, 'Track Entire'),
        el('button', { onclick: () => { clip.matte = null; clip.packed = false; if (clip.file) loadClip(clip.file, redraw); } }, 'Clear'),
        el('span', { className: 'muted' }, clip.matte ? `Tracked (${clip.matte.used})` : clip.file ? 'Ab "Track Entire" dabayein' : 'Video kholein')),
      el('div', { className: 'view' }, P.view), P.bar),
    el('section', { className: 'props' },
      field('Human detection model', select([[640, 'RVM Fast'], [960, 'RVM Balanced'], [1280, 'RVM High detail']], hlUI.quality, (v) => { hlUI.quality = +v; })),
      field('Output format', select(FORMATS, hlUI.format, (v) => { hlUI.format = v; })),
      field('Max resolution', select([[1280, '720p'], [1920, '1080p'], [3840, '4K / source']], hlUI.res, (v) => { hlUI.res = +v; })),
      el('div', { className: 'row', style: 'margin-top:12px' }, el('button', { className: 'pri', onclick: save }, 'Save / Export')),
      el('div', { style: 'margin-top:10px' }, result)));
}
/* thumbnails: a generic figure with the real effect applied */
const thumbs = new Map();
function hlThumb(e) {
  if (!thumbs.has(e.id)) {
    const c = canvas(160, 90), x = c.getContext('2d');
    const src = canvas(160, 90), s = src.getContext('2d'), g = s.createLinearGradient(0, 0, 160, 90);
    g.addColorStop(0, '#345'); g.addColorStop(1, '#765'); s.fillStyle = g; s.fillRect(0, 0, 160, 90);
    const cut = canvas(160, 90), k = cut.getContext('2d'); k.fillStyle = '#b98b73'; k.beginPath(); k.arc(80, 32, 13, 0, 7); k.fill(); k.fillStyle = '#35415e'; k.beginPath(); k.roundRect(58, 47, 44, 50, 16); k.fill();
    s.drawImage(cut, 0, 0);
    drawHighlight(x, src, cut, 1.3, e, { ...defaultHlParams(e), glow: 0.8 });
    thumbs.set(e.id, c);
  }
  return thumbs.get(e.id);
}
