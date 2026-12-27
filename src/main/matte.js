'use strict';
/* Runs in an Electron utilityProcess (or plain node for tests): real RVM person matting. */
const fs = require('fs');
const ort = require('onnxruntime-node');
const { Reader } = require('./ffmpeg');

async function createSession(model, device) {
  if (device !== 'cpu' && process.platform === 'win32') {
    try {
      const s = await ort.InferenceSession.create(model, {
        executionProviders: [{ name: 'dml', deviceId: Number(device) || 0 }],
        enableMemPattern: false, executionMode: 'sequential',
      });
      return { s, used: 'GPU (DirectML) #' + (Number(device) || 0) };
    } catch (e) { return { s: await ort.InferenceSession.create(model), used: 'CPU (GPU fail: ' + e.message.slice(0, 120) + ')' }; }
  }
  return { s: await ort.InferenceSession.create(model), used: 'CPU' };
}

async function matte({ model, file, w, h, fps, total, device, out }, report = () => {}, cancelled = () => false) {
  let { s, used } = await createSession(model, device);
  const reader = new Reader(file, w, h, fps);
  const fd = fs.openSync(out, 'w');
  const zero = () => new ort.Tensor('float32', new Float32Array(1), [1, 1, 1, 1]);
  let rec = [zero(), zero(), zero(), zero()];
  const ratio = new ort.Tensor('float32', new Float32Array([Math.min(1, 512 / Math.max(w, h))]), [1]);
  const input = new Float32Array(3 * w * h), n = w * h, gray = Buffer.alloc(n);
  let count = 0;
  try {
    for (;;) {
      if (cancelled()) throw new Error('cancelled');
      const f = await reader.next();
      if (!f) break;
      for (let i = 0; i < n; i++) {
        input[i] = f[i * 4] / 255; input[n + i] = f[i * 4 + 1] / 255; input[2 * n + i] = f[i * 4 + 2] / 255;
      }
      const feeds = { src: new ort.Tensor('float32', input, [1, 3, h, w]), r1i: rec[0], r2i: rec[1], r3i: rec[2], r4i: rec[3], downsample_ratio: ratio };
      let res;
      try { res = await s.run(feeds); }
      catch (e) {
        if (count === 0 && used.startsWith('GPU')) { s = (await createSession(model, 'cpu')).s; used = 'CPU (GPU fail)'; res = await s.run(feeds); }
        else throw e;
      }
      rec = [res.r1o, res.r2o, res.r3o, res.r4o];
      const a = res.pha.data;
      for (let i = 0; i < n; i++) gray[i] = a[i] * 255 + 0.5;
      fs.writeSync(fd, gray);
      count++;
      if (count % 3 === 0 || count === 1) report({ count, total, used });
    }
  } finally { reader.close(); fs.closeSync(fd); }
  if (!count) throw new Error('Video se koi frame nahi mila. ' + reader.error);
  return { frames: count, used };
}

module.exports = { matte };

if (process.parentPort) {
  let stop = false;
  process.parentPort.on('message', async ({ data }) => {
    if (data.cancel) { stop = true; return; }
    try {
      const r = await matte(data, (p) => process.parentPort.postMessage({ progress: p }), () => stop);
      process.parentPort.postMessage({ done: r });
    } catch (e) { process.parentPort.postMessage({ error: e.message }); }
  });
}
