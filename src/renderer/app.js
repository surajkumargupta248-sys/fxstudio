'use strict';
const PAGES = [
  ['masking', 'AI Video Masking', maskingModule], ['transitions', 'Transitions / Effects', (r) => transitionsModule(r)], ['text', 'Text Animation', textModule],
  ['highlight', 'Subject Highlighter', highlightModule], ['trending', 'Trending Animation', trendingModule], ['favorites', 'Favorites & Presets', favoritesModule],
  ['beat', 'Beat Map', beatModule], ['wheel', 'Command Wheel', wheelModule], ['help', 'EDIUS / Help', helpModule],
];
let page = 'masking';
function go(id) {
  page = id;
  document.querySelectorAll('video').forEach((v) => v.pause());
  beatUI.audio?.pause();
  const main = $('#main'), root = el('div', { style: 'display:flex;flex:1;min-width:0' });
  main.replaceChildren(root);
  PAGES.find((p) => p[0] === id)[2](root);
  for (const b of $('#navlist').children) b.classList.toggle('on', b.dataset.id === id);
}

/* ---- Command wheel ---- */
const COMMANDS = {
  'Open video': async () => { const [f] = await api.openFiles('video'); if (f) { await loadClip(f); go('masking'); } },
  'AI Track': async () => { go('masking'); if (await track(maskUI.quality)) go('masking'); },
  'Masking': () => go('masking'), 'Transitions': () => go('transitions'), 'Text': () => go('text'), 'Highlighter': () => go('highlight'),
  'Trending': () => go('trending'), 'Beat Map': () => go('beat'), 'Favorites': () => go('favorites'), 'Output folder': () => api.reveal(),
  'Play / Pause': () => { [...document.querySelectorAll('#main button')].find((b) => /Play|Pause|⏯/.test(b.textContent))?.click(); },
  'Help': () => go('help'),
};
const DEFAULT_WHEEL = ['Open video', 'AI Track', 'Text', 'Highlighter', 'Transitions', 'Trending', 'Beat Map', 'Output folder'];
const wheelSlots = () => (Array.isArray(settings.wheel) && settings.wheel.length === 8 && settings.wheel.every((c) => COMMANDS[c]) ? settings.wheel : DEFAULT_WHEEL);
function toggleWheel(force) {
  const w = $('#wheel');
  w.hidden = force === undefined ? !w.hidden : !force;
  if (w.hidden) return;
  const run = (name) => { w.hidden = true; Promise.resolve(COMMANDS[name]()).catch(fail); };
  w.replaceChildren(el('div', { className: 'ring' },
    wheelSlots().map((name, i) => { const a = (i / 8) * Math.PI * 2 - Math.PI / 2; return el('button', { style: `left:${220 + Math.cos(a) * 158}px;top:${220 + Math.sin(a) * 158}px`, onclick: () => run(name) }, `${i + 1}. ${name}`); }),
    el('button', { className: 'hub pri', onclick: () => toggleWheel(false) }, 'Band')));
  w.onclick = (e) => { if (e.target === w) w.hidden = true; };
}
function wheelModule(root) {
  const slots = [...wheelSlots()];
  root.append(el('section', { className: 'lib wide', style: 'max-width:460px' }, el('h3', {}, 'Command Wheel customize karein'),
    el('p', { className: 'muted' }, 'App ke andar Ctrl+Space, ya kisi bhi program (jaise EDIUS) se Ctrl+Alt+W. Wheel khulne par 1-8 keys bhi chalti hain.'),
    el('div', { style: 'overflow:auto' }, slots.map((s, i) => field(`Slot ${i + 1}`, select(Object.keys(COMMANDS), s, (v) => { slots[i] = v; settings.wheel = slots; saveSettings(); })))),
    el('button', { className: 'pri', onclick: () => toggleWheel(true) }, 'Wheel kholein')));
}

function helpModule(root) {
  const info = el('p', { className: 'muted' });
  api.info().then((i) => { info.textContent = `Version ${i.version} | FFmpeg: ${i.ffmpeg ? 'OK' : 'MISSING'} | AI model: ${i.model ? 'OK' : 'MISSING'} | Output: ${i.outDir} | Log: ${i.log}`; });
  const h = (t, p) => [el('h3', {}, t), el('p', { className: 'muted', style: 'white-space:pre-line' }, p)];
  root.append(el('section', { className: 'lib wide', style: 'overflow:auto;max-width:760px' },
    h('EDIUS ke saath kaise use karein', '1. EDIUS se source clip ki file Explorer se is app par drag karein (ya Open Video).\n2. Effect banayein aur Export karein.\n3. Hare box ka "EDIUS Bin me drag karein" button pakad kar EDIUS Bin me chhodein, ya EDIUS me Add File karein.\n4. Transparent clip ko upar wale video track par rakhein.'),
    h('Seema (limitation)', 'Yeh alag (standalone) app hai, EDIUS plugin nahi. EDIUS project (.ezp) ya timeline ko yeh app padhta/badalta nahi. EDIUS 8/9/X/11 ke saath iski testing abhi nahi hui hai. Agar aapka EDIUS ProRes 4444 ka alpha nahi dikhata, to format me "QuickTime Animation" ya "PNG sequence" chunein.'),
    h('Status', ''), info,
    el('div', { className: 'row' }, el('button', { onclick: async () => { const d = await api.pickDir(); if (d) { settings.outDir = d; await saveSettings(); go('help'); } } }, 'Output folder badlein'))));
}

(async () => {
  Object.assign(settings, (await api.store('settings')) || {});
  await loadPresets();
  $('#navlist').append(...PAGES.map(([id, label]) => el('button', { 'data-id': id, onclick: () => go(id) }, label)));
  const gpus = await api.gpuList(), names = gpus.length ? gpus : ['Default GPU'];
  const sel = $('#gpu');
  sel.append(...names.map((n, i) => el('option', { value: String(i) }, `GPU ${i}: ${n.slice(0, 40)}`)), el('option', { value: 'cpu' }, 'CPU only'));
  sel.value = settings.gpu; if (!sel.value) sel.value = '0';
  sel.onchange = () => { settings.gpu = sel.value; saveSettings(); };
  $('#openOut').onclick = () => api.reveal();
  $('#busyCancel').onclick = () => cancelBusy && cancelBusy();
  api.on('matteProgress', (p) => busy(`AI tracking: frame ${p.count} / ~${p.total} (${p.used})`, p.total ? p.count / p.total : null));
  api.on('wheel', () => toggleWheel(true));
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey && e.code === 'Space') { e.preventDefault(); return toggleWheel(); }
    if (!$('#wheel').hidden) {
      if (e.key === 'Escape') toggleWheel(false);
      else if (/^[1-8]$/.test(e.key)) { toggleWheel(false); Promise.resolve(COMMANDS[wheelSlots()[e.key - 1]]()).catch(fail); }
      return;
    }
    if (page === 'beat' && e.key.toLowerCase() === 'm') $('#main > div').onkeyMarker?.();
  });
  document.addEventListener('dragover', (e) => e.preventDefault());
  document.addEventListener('drop', async (e) => {
    e.preventDefault();
    if (!$('#busy').hidden) return;
    const files = [...e.dataTransfer.files].map((f) => api.pathFor(f)).filter(Boolean);
    if (!files.length) return;
    if (page === 'trending') return addMedia(files, () => go('trending'));
    const target = page === 'highlight' ? 'highlight' : 'masking';
    await loadClip(files[0]); go(target);
  });
  /* recovery: restore the last working state, autosave every 15 s */
  const rec = await api.store('recovery');
  if (rec) {
    try {
      if (rec.text) { textUI.preset = clamp(rec.text.preset | 0, 0, TEXT_PRESETS.length - 1); textUI.P = merge(defaultTextParams(TEXT_PRESETS[textUI.preset]), rec.text.P); }
      if (rec.trend) trendUI.P = merge(TREND_DEFAULTS, rec.trend);
      if (rec.markers) beatUI.markers = rec.markers.filter((n) => typeof n === 'number');
    } catch {}
  }
  setInterval(() => api.storeSet('recovery', { text: { preset: textUI.preset, P: textUI.P }, trend: trendUI.P, markers: beatUI.markers }).catch(() => {}), 15000);
  go('masking');
  window.fxReady = true;
})().catch(fail);
