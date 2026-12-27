# Test report - 1.0.0

Tested on Linux (headless Electron, CPU inference) from source, with a 2 s 720p clip made from a photo of two people.

PASS  app boot, FFmpeg and model found
PASS  AI tracking 50 frames; matte has real foreground and background
PASS  video preview draws
PASS  box selection tracked through frames (separate-subject unit test)
PASS  ProRes 4444 export (alpha pixel format)
PASS  21 highlighter effects each change the picture; export
PASS  56 text presets draw; export
PASS  6 trending templates export
PASS  67 transitions animate; two-clip export; PNG sequence; QuickTime Animation
PASS  beat detection (16 of 16 synthetic beats); marker CSV generated
PASS  preset save/load, favorites, command wheel, all pages open

NOT TESTED
- Running on real Windows 10/11 hardware
- DirectML GPU inference
- EDIUS 8 / 9 / X / 11: import, alpha display, drag to Bin, marker CSV import
- Long or 4K real footage, performance
- File dialogs, mouse drag and drop, global hotkey (by hand)
