# FX Studio Pro - EDIUS plugin (OpenFX)

22 transition effects for EDIUS X / 11 through the OFX bridge. **Not yet tested inside EDIUS.**

Install: run `FXStudio-EDIUS-Plugin-Setup.exe` (close EDIUS first).

Build: `x86_64-w64-mingw32-g++ -O2 -shared -static -I<openfx>/include fxstudio_ofx.cpp -o FXStudio.ofx` then `makensis plugin.nsi`.
Test: `test_host.cpp` is a minimal OpenFX host that renders every effect (Linux).
