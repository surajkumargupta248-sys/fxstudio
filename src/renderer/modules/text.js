'use strict';
const textUI = { preset: 0, P: null, query: '', cat: 'All', res: '1920x1080', fps: 25, format: 'prores4444', t: 0, playing: true, out: null };
function textModule(root) {
  const cur = () => TEXT_PRESETS[textUI.preset];
  textUI.P ||= defaultTextParams(cur());
  const view = canvas(960, 540), grid = el('div', { className: 'grid' }), props = el('section', { className: 'props' });
  const result = el('div');
  const list = () => {
    const q = textUI.query.toLowerCase();
    grid.replaceChildren(...TEXT_PRESETS.map((p, i) => [p, i]).filter(([p]) => (textUI.cat === 'All' || p.cat === textUI.cat || (textUI.cat === 'Favorites' && isFav(p.id))) && `${p.name} ${p.look.font} ${p.look.main} ${p.anim}`.toLowerCase().includes(q)).map(([p, i]) => {
      const c = canvas(240, 135);
      drawText(c.getContext('2d'), 240, 135, 3, p, { ...defaultTextParams(p), size: 120, y: 0.5 });
      return el('div', { className: 'card' + (i === textUI.preset ? ' on' : ''), title: 'Click: preview, double-click: edit',
        onclick: (e) => { pick(i); for (const n of grid.children) n.classList.remove('on'); e.currentTarget.classList.add('on'); },
        ondblclick: () => { pick(i); $('input', props).select(); } }, c, el('span', {}, p.name), star(p.id));
    }));
  };
  const pick = (i) => {
    if (i !== textUI.preset) {
      const { line1, title, duration } = textUI.P;
      textUI.preset = i; textUI.P = { ...defaultTextParams(cur()), line1, title, duration };
      form();
    }
    textUI.t = 0;
  };
  const fonts = ['Segoe UI', 'Segoe Script', 'Georgia', 'Gabriola', 'Impact', 'Arial', 'Arial Black', 'Bahnschrift', 'Consolas', 'Calibri', 'Trebuchet MS', 'Times New Roman', 'Verdana', 'Comic Sans MS', 'Nirmala UI', 'Mangal'];
  const form = () => {
    const P = textUI.P;
    const txt = (label, k) => field(label, el('input', { value: P[k], oninput: (e) => { P[k] = e.target.value; } }));
    const col = (label, k) => field(label, el('input', { type: 'color', value: P[k], oninput: (e) => { P[k] = e.target.value; } }));
    props.replaceChildren(el('h3', {}, cur().name),
      txt('First line', 'line1'), txt('Main title', 'title'),
      field('Font (line 1)', select(fonts, P.font1, (v) => { P.font1 = v; })), field('Font (title)', select(fonts, P.font2, (v) => { P.font2 = v; })),
      field('Animation', select(Object.keys(TEXT_ANIMS), P.anim, (v) => { P.anim = v; textUI.t = 0; })),
      slider('Text size %', P, 'size', 30, 250, 5), slider('Speed', P, 'speed', 0.3, 3, 0.1), slider('Duration (s)', P, 'duration', 2, 30, 0.5),
      slider('Position X', P, 'x', 0, 1, 0.01), slider('Position Y', P, 'y', 0, 1, 0.01),
      field('Alignment', select(['left', 'center', 'right'], P.align, (v) => { P.align = v; })),
      col('Line 1 color', 'c1'), col('Title color', 'c2'), col('Glow color', 'glow'),
      slider('Glow', P, 'glowAmt', 0, 2, 0.05), slider('Shadow', P, 'shadow', 0, 1, 0.05),
      field('Resolution', select(['1280x720', '1920x1080', '3840x2160', '1080x1920', '1080x1080', '720x576'], textUI.res, (v) => { textUI.res = v; size(); })),
      field('Frame rate', select([23.976, 25, 29.97, 30, 50, 59.94, 60], textUI.fps, (v) => { textUI.fps = +v; })),
      field('Format', select(FORMATS, textUI.format, (v) => { textUI.format = v; })),
      el('div', { className: 'row', style: 'margin-top:10px' },
        el('button', { className: 'pri', onclick: save }, 'Save MOV / Add to Bin'),
        el('button', { onclick: () => savePreset('text', { preset: cur().id, P: textUI.P }) }, 'Preset save karein')),
      el('div', { style: 'margin-top:10px' }, result));
  };
  const save = async () => {
    const [w, h] = textUI.res.split('x').map(Number), p = cur(), P = { ...textUI.P }, fps = textUI.fps;
    try {
      textUI.out = await exportFrames({ name: `Text ${P.title}`, format: textUI.format, w, h, fps, frames: Math.round(P.duration * fps), draw: (x, i) => drawText(x, w, h, i / fps, p, P) });
      outputCard(result, textUI.out);
    } catch (e) { fail(e); }
  };
  const size = () => { const [w, h] = textUI.res.split('x').map(Number), s = 960 / Math.max(w, h); view.width = w * s; view.height = h * s; };
  const seek = el('input', { type: 'range', min: 0, max: 1, step: 0.001, value: 0, oninput: (e) => { textUI.playing = false; textUI.t = e.target.value * textUI.P.duration; } });
  const play = el('button', { onclick: () => { textUI.playing = !textUI.playing; } }, '⏯');
  root.append(
    el('section', { className: 'lib' },
      el('input', { placeholder: 'Name, font ya animation se search...', value: textUI.query, oninput: (e) => { textUI.query = e.target.value; list(); } }),
      select(['All', 'Favorites', ...new Set(TEXT_PRESETS.map((p) => p.cat))], textUI.cat, (v) => { textUI.cat = v; list(); }),
      el('div', { className: 'muted' }, `${TEXT_PRESETS.length} presets (16 animations × 8 styles)`), grid),
    el('section', { className: 'stage' }, el('div', { className: 'view' }, view), el('div', { className: 'row' }, play, seek)),
    props);
  if (textUI.out) outputCard(result, textUI.out);
  size(); list(); form();
  loop(view, (dt) => {
    if (textUI.playing) { textUI.t = (textUI.t + dt) % textUI.P.duration; seek.value = textUI.t / textUI.P.duration; }
    const x = view.getContext('2d'); x.clearRect(0, 0, view.width, view.height);
    drawText(x, view.width, view.height, textUI.t, cur(), textUI.P);
  });
}
