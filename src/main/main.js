'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, utilityProcess, nativeImage, globalShortcut, Menu } = require('electron');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const ff = require('./ffmpeg');
const { select } = require('./select');

let win, work, logFile;
const readers = new Map(), encoders = new Map(), mattes = {};
let nextId = 1, matteProc = null;

const log = (...a) => { try { fs.appendFileSync(logFile, `[${new Date().toISOString()}] ${a.join(' ')}\n`); } catch {} };
const model = () => app.isPackaged ? path.join(process.resourcesPath, 'models', 'rvm.onnx') : path.join(__dirname, '../../models/rvm.onnx');
const storePath = (k) => path.join(app.getPath('userData'), k.replace(/[^a-z]/gi, '') + '.json');
const outDir = () => {
  let d;
  try { d = JSON.parse(fs.readFileSync(storePath('settings'), 'utf8')).outDir; } catch {}
  d = d || path.join(app.getPath('videos'), 'FX Studio Pro');
  fs.mkdirSync(d, { recursive: true });
  return d;
};
function outPath(name, format) {
  const ext = ff.FORMATS[format].ext;
  const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14);
  const base = String(name).replace(/[^\p{L}\p{N} _.-]/gu, '').slice(0, 60) || 'clip';
  let p = path.join(outDir(), `${base} ${stamp}${ext}`), i = 2;
  while (fs.existsSync(p)) p = path.join(outDir(), `${base} ${stamp} ${i++}${ext}`);
  return p;
}

function handle(name, fn) {
  ipcMain.handle(name, async (_e, ...a) => {
    try { return await fn(...a); } catch (e) { log('ERROR', name, e.stack || e.message); throw e; }
  });
}

handle('openFiles', async (kind, multi) => {
  const filters = {
    video: [{ name: 'Video', extensions: ['mp4', 'mov', 'avi', 'mkv', 'mxf', 'm2ts', 'mts', 'm4v', 'wmv', 'webm', 'mpg'] }],
    media: [{ name: 'Photo / Video', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp', 'mp4', 'mov', 'avi', 'mkv', 'mxf'] }],
    audio: [{ name: 'Audio / Video', extensions: ['mp3', 'wav', 'm4a', 'aac', 'flac', 'ogg', 'mp4', 'mov', 'mxf', 'avi'] }],
  }[kind];
  const r = await dialog.showOpenDialog(win, { filters: [...filters, { name: 'All files', extensions: ['*'] }], properties: multi ? ['openFile', 'multiSelections'] : ['openFile'] });
  return r.canceled ? [] : r.filePaths;
});
handle('probe', (f) => ff.probe(f));
handle('frameAt', async (file, t, long) => {
  const i = await ff.probe(file), [w, h] = ff.fit(i.width, i.height, long);
  const data = await ff.run('ffmpeg', ['-v', 'error', '-ss', String(t), '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { collect: true });
  return { data, w, h };
});
handle('imageData', async (file) => {
  const i = await ff.probe(file), [w, h] = ff.fit(i.width, i.height, 1280);
  const data = await ff.run('ffmpeg', ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', `scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { collect: true });
  return { data, w, h };
});
handle('proxy', async (file, long = 960) => {
  const i = await ff.probe(file), [w, h] = ff.fit(i.width, i.height, long);
  const out = path.join(work, `proxy${nextId++}.mp4`);
  await ff.run('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vf', `fps=${i.fps},scale=${w}:${h}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '22', '-pix_fmt', 'yuv420p', '-g', '15', '-c:a', 'aac', out]);
  return { path: out, url: require('url').pathToFileURL(out).href, w, h, info: i };
});
handle('readerOpen', (file, w, h, fps) => { const id = nextId++; readers.set(id, new ff.Reader(file, w, h, fps)); return id; });
handle('readerNext', (id) => readers.get(id)?.next() ?? null);
handle('readerClose', (id) => { readers.get(id)?.close(); readers.delete(id); });
handle('encOpen', ({ name, format, w, h, fps, audioFrom }) => {
  const id = nextId++;
  encoders.set(id, new ff.Encoder({ out: outPath(name, format), format, w, h, fps, audioFrom }));
  return id;
});
handle('encWrite', (id, buf) => encoders.get(id).write(Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength)));
handle('encClose', async (id) => { const e = encoders.get(id); encoders.delete(id); const out = await e.close(); log('EXPORT', out); return out; });
handle('encAbort', async (id) => { const e = encoders.get(id); encoders.delete(id); if (e) await e.abort(); });

/* ---- AI matte ---- */
handle('matteStart', async ({ file, device, quality }) => {
  if (matteProc) throw new Error('Ek tracking pehle se chal rahi hai.');
  const info = await ff.probe(file);
  if (!info.hasVideo) throw new Error('Is file me video nahi hai.');
  const [w, h] = ff.fit(info.width, info.height, quality);
  const id = nextId++, raw = path.join(work, `matte${id}.gray`);
  const result = await new Promise((resolve, reject) => {
    matteProc = utilityProcess.fork(path.join(__dirname, 'matte.js'), [], { env: { ...process.env, FX_RES: process.resourcesPath } });
    matteProc.on('message', (m) => {
      if (m.progress) win.webContents.send('matteProgress', m.progress);
      else if (m.done) resolve(m.done);
      else reject(new Error(m.error));
    });
    matteProc.on('exit', (c) => reject(new Error('AI process band ho gaya (code ' + c + '). Kam quality ya CPU try karein.')));
    // packaged app: ffmpeg lives in resources/ffmpeg, which the child resolves through FX_RES
    matteProc.postMessage({ model: model(), file, w, h, fps: info.fps, total: Math.round(info.duration * info.fps), device, out: raw });
  }).finally(() => { matteProc?.kill(); matteProc = null; });
  mattes[id] = { raw, file, w, h, frames: result.frames, info, sel: raw };
  log('MATTE', file, result.frames, result.used);
  return { id, w, h, frames: result.frames, used: result.used, info };
});
handle('matteCancel', () => matteProc?.postMessage({ cancel: true }));
handle('matteSelect', (id, ref, add, remove) => {
  const m = mattes[id];
  if (!add.length && !remove.length) { m.sel = m.raw; return; }
  const out = m.raw + '.sel';
  select({ src: m.raw, out, w: m.w, h: m.h, frames: m.frames, ref, add, remove });
  m.sel = out;
});
handle('matteFrame', (id, i) => {
  const m = mattes[id], n = m.w * m.h, b = Buffer.alloc(n), fd = fs.openSync(m.sel, 'r');
  fs.readSync(fd, b, 0, n, Math.min(i, m.frames - 1) * n); fs.closeSync(fd);
  return b;
});
/* preview file: source on top, matte below = perfectly frame-synced playback */
handle('mattePreview', async (id) => {
  const m = mattes[id], out = path.join(work, `pv${nextId++}.mp4`);
  await ff.run('ffmpeg', ['-v', 'error', '-y', '-i', m.file, '-f', 'rawvideo', '-pix_fmt', 'gray', '-s', `${m.w}x${m.h}`, '-r', String(m.info.fps), '-i', m.sel,
    '-filter_complex', `[0:v]fps=${m.info.fps},scale=${m.w}:${m.h},format=yuv420p[a];[1:v]scale=${m.w}:${m.h}:out_range=tv,format=yuv420p[b];[a][b]vstack=shortest=1[v]`,
    '-map', '[v]', '-map', '0:a:0?', '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-g', '15', '-c:a', 'aac', out]);
  return require('url').pathToFileURL(out).href;
});

handle('audioPcm', async (file) => {
  const buf = await ff.run('ffmpeg', ['-v', 'error', '-i', file, '-vn', '-ac', '1', '-ar', '22050', '-f', 'f32le', 'pipe:1'], { collect: true });
  return buf;
});
handle('saveText', async (name, text) => {
  const r = await dialog.showSaveDialog(win, { defaultPath: path.join(outDir(), name) });
  if (r.canceled) return null;
  fs.writeFileSync(r.filePath, text);
  return r.filePath;
});
handle('openText', async () => {
  const r = await dialog.showOpenDialog(win, { properties: ['openFile'], filters: [{ name: 'JSON', extensions: ['json'] }] });
  if (r.canceled) return null;
  if (fs.statSync(r.filePaths[0]).size > 5e6) throw new Error('File bahut badi hai.');
  return fs.readFileSync(r.filePaths[0], 'utf8');
});
handle('store', (k) => { try { return JSON.parse(fs.readFileSync(storePath(k), 'utf8')); } catch { return null; } });
handle('storeSet', (k, v) => { fs.writeFileSync(storePath(k) + '.tmp', JSON.stringify(v)); fs.renameSync(storePath(k) + '.tmp', storePath(k)); });
handle('reveal', (p) => p ? shell.showItemInFolder(p) : shell.openPath(outDir()));
handle('pickDir', async () => { const r = await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] }); return r.canceled ? null : r.filePaths[0]; });
handle('gpuList', async () => {
  try { const g = await app.getGPUInfo('complete'); return (g.gpuDevice || []).filter((d) => d.vendorId !== 0x1414).map((d, i) => d.deviceString || g.auxAttributes?.glRenderer || `GPU ${i} (vendor ${d.vendorId.toString(16)})`); }
  catch { return []; }
});
handle('info', async () => {
  let ffOk = false;
  try { await ff.run('ffmpeg', ['-version']); ffOk = true; } catch {}
  return { version: app.getVersion(), outDir: outDir(), ffmpeg: ffOk, model: fs.existsSync(model()), log: logFile };
});
handle('log', (s) => log('UI', s));
ipcMain.on('drag', (e, p) => {
  if (!fs.existsSync(p) || fs.statSync(p).isDirectory()) return;
  e.sender.startDrag({ file: p, icon: nativeImage.createFromPath(path.join(__dirname, '../renderer/drag.png')) });
});

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { win.restore(); win.focus(); } });
app.whenReady().then(() => {
  logFile = path.join(app.getPath('userData'), 'fxstudio.log');
  work = fs.mkdtempSync(path.join(app.getPath('temp'), 'fxstudio-'));
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 1100, minHeight: 700, backgroundColor: '#0d0f14', title: 'FX STUDIO PRO',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
  win.loadFile(path.join(__dirname, '../renderer/index.html'));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  globalShortcut.register('CommandOrControl+Alt+W', () => { win.restore(); win.show(); win.focus(); win.webContents.send('wheel'); });
  log('START', app.getVersion(), process.platform);
});
app.on('window-all-closed', () => app.quit());
app.on('will-quit', () => {
  globalShortcut.unregisterAll();
  matteProc?.kill();
  readers.forEach((r) => r.close());
  encoders.forEach((e) => e.abort());
  try { fs.rmSync(work, { recursive: true, force: true }); } catch {}
});
