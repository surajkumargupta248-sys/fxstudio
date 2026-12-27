'use strict';
/* End-to-end test: drives the real app UI code and real exports. usage: electron test/run.js <dataDir> <shotsDir> */
const { app } = require('electron');
const fs = require('fs');
const path = require('path');
const [data, shots] = process.argv.slice(-2);
app.setPath('userData', fs.mkdtempSync(path.join(require('os').tmpdir(), 'fxtest-')));
fs.writeFileSync(path.join(app.getPath('userData'), 'settings.json'), JSON.stringify({ outDir: path.join(data, 'out'), gpu: 'cpu', favorites: [] }));
require('../src/main/main.js');
app.on('browser-window-created', (_e, win) => {
  win.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') console.log('CONSOLE', e.message); });
  win.webContents.once('did-finish-load', async () => {
    const js = (c) => win.webContents.executeJavaScript(c, true);
    const results = [];
    const test = async (name, code) => {
      const t = Date.now();
      try { const r = await js(`(async()=>{${code}})()`); results.push({ name, ok: true, r, ms: Date.now() - t }); console.log('PASS', name, JSON.stringify(r) || '', Date.now() - t + 'ms'); }
      catch (e) { results.push({ name, ok: false, r: e.message }); console.log('FAIL', name, e.message); }
    };
    const shot = async (n) => { await new Promise((r) => setTimeout(r, 900)); fs.writeFileSync(path.join(shots, n + '.png'), (await win.webContents.capturePage()).toPNG()); };
    await test('app boot', `for(let i=0;i<100&&!window.fxReady;i++) await new Promise(r=>setTimeout(r,100)); if(!window.fxReady) throw new Error('not ready'); return await api.info();`);
    const V = JSON.stringify(path.join(data, 'person.mp4')), IMG = JSON.stringify([path.join(data, 'bus.jpg'), path.join(data, 'zidane.jpg')]);
    await test('AI tracking', `await loadClip(${V}); if(!await track(640)) throw new Error('track failed'); go('masking'); return {frames:clip.matte.frames, used:clip.matte.used};`);
    await test('preview video actually plays', `await new Promise(r=>setTimeout(r,1500)); const c=document.querySelector('#main .view canvas'); const d=c.getContext('2d').getImageData(0,0,c.width,c.height).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>0) n++; const v=document.createElement('video'); v.src=clip.url; const st=await new Promise(r=>{v.onloadeddata=()=>r('ok '+v.videoWidth+'x'+v.videoHeight); v.onerror=()=>r('err '+v.error.code+' '+v.error.message); setTimeout(()=>r('timeout '+v.readyState),4000)}); if(!n) throw new Error('blank preview '+st+' '+c.width+'x'+c.height+' '+clip.url); return {pixels:n/(c.width*c.height), st};`);
    await shot('1_masking');
    await test('matte has real person/background', `const m=await api.matteFrame(clip.matte.id,10); let fg=0,bg=0; for(const v of m){if(v>230)fg++; else if(v<20)bg++;} const r={fg:fg/m.length,bg:bg/m.length}; if(r.fg<0.05||r.bg<0.2) throw new Error(JSON.stringify(r)); return r;`);
    await test('box selection tracked', `const sum=async()=>(await api.matteFrame(clip.matte.id,40)).reduce((a,b)=>a+b,0); const all=await sum(); await api.matteSelect(clip.matte.id,10,[],[{x:0,y:0,w:0.45,h:1}]); const rest=await sum(); await api.matteSelect(clip.matte.id,10,[],[]); if(!(rest<all*0.95)) throw new Error('no change '+rest/all); return {kept:rest/all};`);
    await test('export alpha (ProRes 4444)', `return await exportClip('TestAlpha','prores4444',1280,true,(x,s,a,t,w,h)=>x.drawImage(cutoutCanvas(s,a,2,w,h),0,0));`);
    await test('highlighter: all 21 effects render and differ from plain video', `await new Promise(r=>setTimeout(r,200)); const rid=await api.readerOpen(clip.file,640,360,25); const f=fromRGBA({data:await api.readerNext(rid),w:640,h:360}); api.readerClose(rid); const al=alphaCanvas(await api.matteFrame(clip.matte.id,0),clip.matte.w,clip.matte.h,'tt'); const bad=[]; const sheet=canvas(1280,1260), sx=sheet.getContext('2d'); const base=canvas(640,360); base.getContext('2d').drawImage(f,0,0); const bd=base.getContext('2d').getImageData(0,0,640,360).data; HL_EFFECTS.forEach((e,i)=>{const c=canvas(640,360),x=c.getContext('2d'); drawHighlight(x,f,cutoutCanvas(f,al,2,640,360),1.3,e,defaultHlParams(e)); const d=x.getImageData(0,0,640,360).data; let diff=0; for(let k=0;k<d.length;k+=16) diff+=Math.abs(d[k]-bd[k])+Math.abs(d[k+1]-bd[k+1])+Math.abs(d[k+2]-bd[k+2]); if(diff/(d.length/16)<1.5) bad.push(e.name); sx.drawImage(c,(i%3)*427,Math.floor(i/3)*180,427,180); sx.fillStyle='#fff'; sx.font='16px sans-serif'; sx.fillText(e.name,(i%3)*427+5,Math.floor(i/3)*180+18);}); window.sheet=sheet.toDataURL(); if(bad.length) throw new Error(bad.join()); return HL_EFFECTS.length;`);
    fs.writeFileSync(path.join(shots, 'effects.png'), Buffer.from((await js('window.sheet||""')).split(',')[1] || '', 'base64'));
    await test('highlighter export', `go('highlight'); hlUI.fx=0; return await exportClip('TestNeon','prores4444',1280,true,(x,s,a,t,w,h)=>drawHighlight(x,s,cutoutCanvas(s,a,2,w,h),t,HL_EFFECTS[0],defaultHlParams(HL_EFFECTS[0])));`);
    await shot('2_highlight');
    await test('text: all presets draw', `const bad=[]; for(const p of TEXT_PRESETS){const c=canvas(320,180),x=c.getContext('2d'); drawText(x,320,180,2.5,p,defaultTextParams(p)); const d=x.getImageData(0,0,320,180).data; let n=0; for(let i=3;i<d.length;i+=4) if(d[i]>100)n++; if(n<100) bad.push(p.name);} if(bad.length) throw new Error(bad.join()); return {count:TEXT_PRESETS.length, unique:new Set(TEXT_PRESETS.map(p=>p.name)).size};`);
    await test('text export', `go('text'); const p=TEXT_PRESETS[0], P={...defaultTextParams(p),duration:2}; return await exportFrames({name:'TestText',format:'prores4444',w:1280,h:720,fps:25,frames:50,draw:(x,i)=>drawText(x,1280,720,i/25,p,P)});`);
    await shot('3_text');
    await test('trending: all templates export', `await addMedia(${IMG}); const out=[]; for(const t of TREND_TEMPLATES){const q={...TREND_DEFAULTS,template:t,duration:1}; out.push(await exportFrames({name:'Trend '+t,format:'h264',w:640,h:360,fps:10,frames:10,draw:(x,i)=>drawTrend(x,640,360,i/10+0.3,trendUI.items,q)}));} go('trending'); return out.length;`);
    await shot('4_trending');
    await test('transitions: every one renders', `const a=testCard('A',210),b=testCard('B',20); const bad=[]; for(const t of TRANSITIONS){ const h=[]; for(const p of [0.25,0.5,0.75]){const c=canvas(192,108),x=c.getContext('2d'); x.save(); t.fn(x,a,b,p,192,108); x.restore(); h.push(c.toDataURL());} if(new Set(h).size<2) bad.push(t.name); if(t.overlay){const c=canvas(192,108),x=c.getContext('2d'); t.fn(x,null,null,0.5,192,108);} } if(bad.length) throw new Error(bad.join()); const by={}; for(const t of TRANSITIONS) by[t.cat]=(by[t.cat]||0)+1; return {total:TRANSITIONS.length,by};`);
    await test('transition export with two clips and png sequence', `trUI.a=await loadSource(${V}); trUI.b=await loadSource(${IMG}[0]); go('transitions'); trUI.res='1280x720'; trUI.hold=0.5; const btn=[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Apply')); btn.click(); for(let i=0;i<600&&!trUI.out;i++) await new Promise(r=>setTimeout(r,200)); if(!trUI.out) throw new Error('no output'); const png=await exportFrames({name:'seq',format:'png',w:320,h:180,fps:10,frames:5,draw:(x,i)=>TRANSITIONS[0].fn(x,null,null,i/4,320,180)}); const q=await exportFrames({name:'ovl',format:'qtrle',w:320,h:180,fps:10,frames:5,draw:(x,i)=>TRANSITIONS[0].fn(x,null,null,i/4,320,180)}); return [trUI.out,png,q];`);
    await shot('5_transitions');
    await test('beat detection + marker CSV', `const buf=await api.audioPcm(${JSON.stringify(path.join(data, 'beat.wav'))}); const s=new Float32Array(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength)); const m=detectBeats(s,1.4,0.25); if(m.length<15||m.length>17) throw new Error('beats '+m.length); if(Math.abs(m[0]-0.25)>0.05) throw new Error('first '+m[0]); go('beat'); return {beats:m.length, first:m[0], csv:ediusCsv(m,25).split('\\r\\n')[5]};`);
    await shot('6_beat');
    await test('presets save/apply, favorites, wheel', `await savePreset('text',{preset:'text3',P:{...defaultTextParams(TEXT_PRESETS[3]),title:'SAVED'}}); applyPreset(presets[presets.length-1]); if(textUI.P.title!=='SAVED') throw new Error('preset'); toggleFav('hl0'); go('favorites'); if(!document.querySelector('#main').textContent.includes('Neon Aura')) throw new Error('fav'); toggleWheel(true); if(document.querySelectorAll('#wheel button').length!==9) throw new Error('wheel'); return true;`);
    await shot('7_wheel');
    await test('every page opens', `toggleWheel(false); for(const [id] of PAGES){go(id); await new Promise(r=>setTimeout(r,150));} return PAGES.length;`);
    fs.writeFileSync(path.join(data, 'results.json'), JSON.stringify(results, null, 1));
    app.exit(results.every((r) => r.ok) ? 0 : 1);
  });
});
