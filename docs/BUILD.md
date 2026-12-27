# Build and architecture

src/main      app process, FFmpeg engine (ffmpeg.js), AI matting (matte.js), selection tracking (select.js)
src/renderer  UI: core.js, fx/ (effect engines, add new effects here), modules/ (screens)
models/       rvm.onnx (download from the RobustVideoMatting v1.0.0 release)
bin/win/      ffmpeg.exe, ffprobe.exe (BtbN win64 gpl build)
test/         end-to-end and unit tests

Data flow: FFmpeg decodes -> RVM makes an alpha matte -> canvas composites each frame -> FFmpeg encodes.

Build (Node 22+):
  npm install
  npm start        run from source (needs ffmpeg on PATH outside Windows)
  npm test
  npm run dist     Windows installer in dist/ (needs makensis; put msvcp140*.dll and vcruntime140*.dll in bin/vcrt/)
