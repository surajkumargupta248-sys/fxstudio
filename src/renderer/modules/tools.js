'use strict';
/* ---- Beat Map ---- */
const beatUI = { file: null, samples: null, markers: [], sens: 1.4, gap: 0.25, fps: 25, audio: null };
const SR = 22050;
/* energy-flux onset detection: peaks above the local average */
function detectBeats(s, sens, minGap) {
  const hop = 512, n = Math.floor(s.length / hop), env = new Float32Array(n);
  let low = 0;
  for (let i = 0, prev = 0; i < n; i++) {
    let e = 0, eb = 0;
    for (let k = i * hop; k < (i + 1) * hop; k++) { low += 0.04 * (s[k] - low); e += s[k] * s[k]; eb += low * low; }
    const v = Math.log1p(100 * Math.sqrt(e / hop)) + 2 * Math.log1p(100 * Math.sqrt(eb / hop));
    env[i] = Math.max(0, v - prev); prev = v;
  }
  const out = [], win = Math.round(SR / hop);
  let last = -1e9;
  for (let i = 1; i < n - 1; i++) {
    if (env[i] < env[i - 1] || env[i] < env[i + 1]) continue;
    let sum = 0, sq = 0, c = 0;
    for (let k = Math.max(0, i - win); k < Math.min(n, i + win); k++) { sum += env[k]; sq += env[k] * env[k]; c++; }
    const mean = sum / c, sd = Math.sqrt(Math.max(0, sq / c - mean * mean)), t = (i * hop) / SR;
    if (env[i] > mean + sens * sd && env[i] > 0.15 && t - last >= minGap) { out.push(t); last = t; }
  }
  return out;
}
function timecode(t, fps) {
  const nominal = Math.round(fps), f = Math.round(t * fps), p = (v) => String(v).padStart(2, '0');
  const s = Math.floor(f / nominal);
  return `${p(Math.floor(s / 3600))}:${p(Math.floor(s / 60) % 60)}:${p(s % 60)}:${p(f % nominal)}`;
}
function ediusCsv(markers, fps) {
  return ['# EDIUS Marker list', '# Format Version 2', `# Created Date: ${new Date().toString().slice(0, 24)}`, '#', '# No, Position, Duration, Comment',
    ...markers.map((t, i) => `"${i + 1}","${timecode(t, fps)}","00:00:00:00","Beat ${i + 1}"`)].join('\r\n') + '\r\n';
}
function beatModule(root) {
  const redraw = () => { root.replaceChildren(); beatModule(root); };
  const tl = el('canvas', { className: 'tl', width: 1600, height: 130 }), info = el('div', { className: 'muted' });
  beatUI.audio ||= new Audio();
  const a = beatUI.audio, dur = () => (beatUI.samples ? beatUI.samples.length / SR : 1);
  const open = async () => {
    const [f] = await api.openFiles('audio'); if (!f) return;
    busy('Audio analyse ho raha hai...', null, null);
    try {
      const buf = await api.audioPcm(f);
      if (buf.byteLength < 4096) throw new Error('Is file me audio nahi mila.');
      beatUI.samples = new Float32Array(buf.buffer.slice(buf.byteOffset, buf.byteOffset + (buf.byteLength & ~3)));
      beatUI.file = f; beatUI.markers = detectBeats(beatUI.samples, beatUI.sens, beatUI.gap);
      /* playback from decoded PCM, so any input format plays */
      const s = beatUI.samples, wav = new DataView(new ArrayBuffer(44 + s.length * 2)), w = (o, t) => [...t].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));
      w(0, 'RIFF'); wav.setUint32(4, 36 + s.length * 2, true); w(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, SR, true); wav.setUint32(28, SR * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); w(36, 'data'); wav.setUint32(40, s.length * 2, true);
      for (let i = 0; i < s.length; i++) wav.setInt16(44 + i * 2, clamp(s[i], -1, 1) * 32767, true);
      a.src = URL.createObjectURL(new Blob([wav.buffer], { type: 'audio/wav' }));
    } catch (e) { fail(e); } finally { idle(); redraw(); }
  };
  const peaks = new Float32Array(1600);
  if (beatUI.samples) for (let i = 0, step = beatUI.samples.length / 1600; i < 1600; i++) for (let k = Math.floor(i * step); k < (i + 1) * step; k += 4) peaks[i] = Math.max(peaks[i], Math.abs(beatUI.samples[k] || 0));
  const timeAt = (e) => { const r = tl.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width) * dur(); };
  const near = (t) => beatUI.markers.findIndex((m) => Math.abs(m - t) < dur() * 0.004);
  tl.onclick = (e) => { a.currentTime = timeAt(e); };
  tl.ondblclick = (e) => { const t = timeAt(e), i = near(t); if (i >= 0) beatUI.markers.splice(i, 1); else beatUI.markers.push(t); beatUI.markers.sort((x, y) => x - y); };
  const exportList = async () => {
    if (!beatUI.markers.length) return toast('Koi marker nahi hai.', true);
    const p = await api.saveText('beat_markers.csv', ediusCsv(beatUI.markers, beatUI.fps));
    if (p) toast('Saved: ' + p);
  };
  root.append(el('section', { className: 'stage' },
    el('h3', {}, 'Beat Map'),
    el('div', { className: 'row' }, el('button', { className: 'pri', onclick: open }, 'Audio / Video kholein'),
      el('button', { onclick: () => { if (beatUI.samples) a.paused ? a.play() : a.pause(); } }, '⏯ Play'),
      el('button', { onclick: () => { if (!beatUI.samples) return; beatUI.markers.push(a.currentTime); beatUI.markers.sort((x, y) => x - y); } }, '+ Marker yahan (M)'),
      el('button', { onclick: () => { beatUI.markers = []; } }, 'Sab markers hatayein'),
      el('button', { className: 'pri', onclick: exportList }, 'EDIUS marker CSV export')),
    tl, info,
    el('div', { style: 'max-width:420px' },
      slider('Sensitivity (kam = zyada beats)', beatUI, 'sens', 0.3, 3, 0.1), slider('Minimum gap (s)', beatUI, 'gap', 0.1, 2, 0.05),
      el('div', { className: 'row', style: 'margin:8px 0' }, el('button', { onclick: () => { if (beatUI.samples) beatUI.markers = detectBeats(beatUI.samples, beatUI.sens, beatUI.gap); } }, 'Dobara detect karein')),
      field('Sequence frame rate (EDIUS project jaisa)', select([23.976, 24, 25, 29.97, 30, 50, 59.94, 60], beatUI.fps, (v) => { beatUI.fps = +v; }))),
    el('p', { className: 'muted' }, 'Timeline: click = seek, double-click = marker add/remove. EDIUS me: Marker palette → Sequence Marker → Import Marker List. (CSV format is machine par EDIUS me test nahi hua hai; drop-frame timecode supported nahi.)')));
  root.onkeyMarker = () => { if (beatUI.samples) { beatUI.markers.push(a.currentTime); beatUI.markers.sort((x, y) => x - y); } };
  loop(tl, () => {
    const x = tl.getContext('2d');
    x.clearRect(0, 0, 1600, 130); x.fillStyle = '#4a5478';
    for (let i = 0; i < 1600; i++) x.fillRect(i, 65 - peaks[i] * 55, 1, peaks[i] * 110 + 1);
    x.fillStyle = '#ffcc33'; for (const m of beatUI.markers) x.fillRect((m / dur()) * 1600, 4, 2, 122);
    x.fillStyle = '#fff'; x.fillRect((a.currentTime / dur()) * 1600 || 0, 0, 2, 130);
    info.textContent = beatUI.file ? `${beatUI.file} | ${beatUI.markers.length} beats | ${a.currentTime.toFixed(2)} / ${dur().toFixed(1)} s` : 'Gaana ya video file kholein.';
  });
}

/* ---- Presets ---- */
let presets = [];
const loadPresets = async () => { presets = (await api.store('presets')) || []; };
const persistPresets = () => api.storeSet('presets', presets);
const validPreset = (p) => p && ['text', 'highlight', 'trending'].includes(p.type) && typeof p.name === 'string' && p.data && typeof p.data === 'object';
async function savePreset(type, data) {
  const n = presets.filter((p) => p.type === type).length + 1;
  presets.push({ id: 'p' + Date.now(), type, name: `My ${type} preset ${n}`, data: JSON.parse(JSON.stringify(data)) });
  await persistPresets();
  toast('Preset save ho gaya. "Favorites & Presets" me naam badal sakte hain.');
}
/* only known keys with matching types are copied, so imported packs cannot inject anything odd */
const merge = (base, extra) => { const o = { ...base }; for (const k of Object.keys(base)) if (extra && typeof extra[k] === typeof base[k]) o[k] = extra[k]; return o; };
function applyPreset(p) {
  if (p.type === 'text') {
    const i = Math.max(0, TEXT_PRESETS.findIndex((t) => t.id === p.data.preset));
    textUI.preset = i; textUI.P = merge(defaultTextParams(TEXT_PRESETS[i]), p.data.P); go('text');
  } else if (p.type === 'highlight') {
    const i = Math.max(0, HL_EFFECTS.findIndex((e) => e.name === p.data.fx));
    hlUI.fx = i; hlUI.P = merge(defaultHlParams(HL_EFFECTS[i]), p.data.P); go('highlight');
  } else { trendUI.P = merge(TREND_DEFAULTS, p.data.P); go('trending'); }
}
function favoritesModule(root) {
  const redraw = () => { root.replaceChildren(); favoritesModule(root); };
  let q = '';
  const table = el('div', { style: 'overflow:auto' });
  const list = () => table.replaceChildren(...presets.filter((p) => `${p.name} ${p.type}`.toLowerCase().includes(q)).sort((a, b) => isFav(b.id) - isFav(a.id)).map((p) =>
    el('div', { className: 'card row', style: 'margin-bottom:6px;cursor:default' },
      el('input', { value: p.name, style: 'width:180px', title: 'Rename', onchange: (e) => { p.name = e.target.value.slice(0, 60) || p.name; persistPresets(); } }),
      el('span', {}, p.type),
      el('button', { onclick: () => applyPreset(p) }, 'Load'),
      el('button', { onclick: () => { toggleFav(p.id); list(); } }, isFav(p.id) ? '★' : '☆'),
      el('button', { onclick: () => { presets = presets.filter((x) => x !== p); persistPresets(); list(); } }, 'Delete'))));
  const fav = [
    ...TEXT_PRESETS.filter((t) => isFav(t.id)).map((t) => [t.name, () => { textUI.preset = TEXT_PRESETS.indexOf(t); textUI.P = defaultTextParams(t); go('text'); }]),
    ...HL_EFFECTS.filter((t) => isFav(t.id)).map((t) => [t.name, () => { hlUI.fx = HL_EFFECTS.indexOf(t); hlUI.P = defaultHlParams(t); go('highlight'); }]),
    ...TRANSITIONS.filter((t) => isFav(t.id)).map((t) => [t.name, () => { trUI.id = t.id; trUI.cat = 'All'; go('transitions'); }]),
  ];
  root.append(el('section', { className: 'lib wide' },
    el('h3', {}, 'Favorite effects'),
    el('div', { className: 'row' }, fav.length ? fav.map(([n, f]) => el('button', { onclick: f }, '★ ' + n)) : el('span', { className: 'muted' }, 'Kisi bhi effect par ★ dabayein.')),
    el('h3', {}, 'Saved presets'),
    el('input', { placeholder: 'Preset search...', oninput: (e) => { q = e.target.value.toLowerCase(); list(); } }),
    el('div', { className: 'row' },
      el('button', { onclick: () => api.saveText('fxstudio_presets.json', JSON.stringify({ app: 'fxstudio', presets }, null, 1)) }, 'Export preset pack'),
      el('button', { onclick: async () => {
        try {
          const t = await api.openText(); if (!t) return;
          const good = (JSON.parse(t).presets || []).filter(validPreset).slice(0, 500);
          presets.push(...good.map((p, i) => ({ id: 'p' + Date.now() + i, type: p.type, name: p.name.slice(0, 60), data: p.data })));
          await persistPresets(); toast(`${good.length} presets import hue.`); redraw();
        } catch (e) { fail(new Error('Preset file sahi nahi hai.')); }
      } }, 'Import preset pack')),
    table));
  list();
}
