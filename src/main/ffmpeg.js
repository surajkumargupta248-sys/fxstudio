'use strict';
const path = require('path');
const fs = require('fs');
const { spawn } = require('child_process');

function binary(name) {
  const exe = process.platform === 'win32' ? name + '.exe' : name;
  const candidates = [
    (process.env.FX_RES || process.resourcesPath) && path.join(process.env.FX_RES || process.resourcesPath, 'ffmpeg', exe),
    process.platform === 'win32' && path.join(__dirname, '../../bin/win', exe),
  ].filter(Boolean);
  return candidates.find((p) => fs.existsSync(p)) || name;
}

function run(name, args, { collect = false, onStderr } = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(binary(name), args, { windowsHide: true });
    const out = [];
    let err = '';
    p.stdout.on('data', (d) => { if (collect) out.push(d); });
    p.stderr.on('data', (d) => { err = (err + d).slice(-4000); if (onStderr) onStderr(String(d)); });
    p.on('error', (e) => reject(new Error(`${name} start nahi hua: ${e.message}`)));
    p.on('close', (code) => code === 0 ? resolve(Buffer.concat(out)) : reject(new Error(`${name} error: ${err.slice(-800)}`)));
  });
}

async function probe(file) {
  const j = JSON.parse(await run('ffprobe', ['-v', 'error', '-print_format', 'json', '-show_streams', '-show_format', file], { collect: true }));
  const v = j.streams.find((s) => s.codec_type === 'video');
  const hasAudio = j.streams.some((s) => s.codec_type === 'audio');
  if (!v) return { hasAudio, hasVideo: false, duration: +j.format.duration || 0 };
  let [n, d] = (v.avg_frame_rate || '0/0').split('/').map(Number);
  let fps = n && d ? n / d : 25;
  if (!(fps > 0 && fps <= 120)) fps = 25;
  let w = v.width, h = v.height;
  const rot = Math.abs((v.side_data_list || []).find((x) => x.rotation !== undefined)?.rotation || +(v.tags?.rotate || 0));
  if (rot === 90 || rot === 270) [w, h] = [h, w];
  return { hasVideo: true, hasAudio, width: w, height: h, fps: Math.round(fps * 1000) / 1000, duration: +j.format.duration || +v.duration || 0 };
}

const even = (x) => Math.max(2, Math.round(x / 2) * 2);
function fit(w, h, long) {
  const s = Math.min(1, long / Math.max(w, h));
  return [even(w * s), even(h * s)];
}

/* Pull-based raw RGBA frame reader */
class Reader {
  constructor(file, w, h, fps) {
    this.size = w * h * 4;
    this.p = spawn(binary('ffmpeg'), ['-v', 'error', '-i', file, '-an', '-vf', `fps=${fps},scale=${w}:${h}`, '-f', 'rawvideo', '-pix_fmt', 'rgba', 'pipe:1'], { windowsHide: true });
    this.chunks = []; this.len = 0; this.ended = false; this.wake = null; this.error = '';
    this.p.stdout.on('data', (d) => {
      this.chunks.push(d); this.len += d.length;
      if (this.len > this.size * 3) this.p.stdout.pause();
      this.wake && this.wake();
    });
    this.p.stderr.on('data', (d) => { this.error = (this.error + d).slice(-500); });
    const end = () => { this.ended = true; this.wake && this.wake(); };
    this.p.stdout.on('end', end);
    this.p.on('error', (e) => { this.error = e.message; end(); });
  }
  async next() {
    while (this.len < this.size && !this.ended) {
      this.p.stdout.resume();
      await new Promise((r) => { this.wake = r; });
      this.wake = null;
    }
    if (this.len < this.size) return null;
    const all = Buffer.concat(this.chunks);
    const frame = Buffer.from(all.subarray(0, this.size));
    const rest = all.subarray(this.size);
    this.chunks = rest.length ? [rest] : []; this.len = rest.length;
    return frame;
  }
  close() { this.p.kill('SIGKILL'); }
}

const FORMATS = {
  prores4444: { ext: '.mov', args: ['-c:v', 'prores_ks', '-profile:v', '4444', '-pix_fmt', 'yuva444p10le', '-alpha_bits', '16', '-vendor', 'apl0'], audio: ['-c:a', 'pcm_s16le'] },
  qtrle: { ext: '.mov', args: ['-c:v', 'qtrle', '-pix_fmt', 'argb'], audio: ['-c:a', 'pcm_s16le'] },
  png: { ext: '', args: ['-c:v', 'png', '-pix_fmt', 'rgba'] },
  h264: { ext: '.mp4', args: ['-c:v', 'libx264', '-preset', 'medium', '-crf', '18', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'], audio: ['-c:a', 'aac', '-b:a', '192k'] },
};

class Encoder {
  constructor({ out, format, w, h, fps, audioFrom }) {
    const f = FORMATS[format];
    if (!f) throw new Error('Unknown format ' + format);
    if (format === 'png') { fs.mkdirSync(out, { recursive: true }); this.out = out; out = path.join(out, 'frame_%05d.png'); } else this.out = out;
    this.format = format;
    const args = ['-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-s', `${w}x${h}`, '-r', String(fps), '-i', 'pipe:0'];
    if (audioFrom && f.audio) args.push('-i', audioFrom, '-map', '0:v:0', '-map', '1:a:0?', ...f.audio, '-shortest');
    args.push(...f.args, out);
    this.p = spawn(binary('ffmpeg'), args, { windowsHide: true });
    this.error = '';
    this.p.stderr.on('data', (d) => { this.error = (this.error + d).slice(-1500); });
    this.p.stdin.on('error', () => {});
    this.done = new Promise((res) => { this.p.on('close', res); this.p.on('error', (e) => { this.error = e.message; res(1); }); });
  }
  async write(buf) {
    if (this.p.exitCode !== null) throw new Error('Encoder band ho gaya: ' + this.error);
    if (!this.p.stdin.write(buf)) await Promise.race([new Promise((r) => this.p.stdin.once('drain', r)), this.done]);
  }
  async close() {
    this.p.stdin.end();
    const code = await this.done;
    if (code !== 0) throw new Error('Export fail: ' + this.error);
    return this.out;
  }
  abort() {
    this.p.kill('SIGKILL');
    return this.done.then(() => { try { fs.rmSync(this.out, { recursive: true, force: true }); } catch {} });
  }
}

module.exports = { binary, run, probe, fit, even, Reader, Encoder, FORMATS };
