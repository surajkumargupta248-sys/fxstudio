const { contextBridge, ipcRenderer, webUtils } = require('electron');
const call = (c) => (...a) => ipcRenderer.invoke(c, ...a);
const api = {};
for (const c of ['openFiles','probe','proxy','frameAt','readerOpen','readerNext','readerClose','encOpen','encWrite','encClose','encAbort',
  'matteStart','matteCancel','matteSelect','matteFrame','mattePreview','audioPcm','saveText','openText','store','storeSet','reveal','gpuList',
  'pickDir','imageData','info','log']) api[c] = call(c);
api.pathFor = (f) => webUtils.getPathForFile(f);
api.startDrag = (p) => ipcRenderer.send('drag', p);
api.on = (c, fn) => ipcRenderer.on(c, (_e, d) => fn(d));
contextBridge.exposeInMainWorld('api', api);
