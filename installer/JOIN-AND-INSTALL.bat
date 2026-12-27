@echo off
cd /d "%~dp0"
echo FX Studio Pro installer jod rahe hain...
if not exist "FXStudio-part01.bin" (echo MISSING: FXStudio-part01.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part02.bin" (echo MISSING: FXStudio-part02.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part03.bin" (echo MISSING: FXStudio-part03.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part04.bin" (echo MISSING: FXStudio-part04.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part05.bin" (echo MISSING: FXStudio-part05.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part06.bin" (echo MISSING: FXStudio-part06.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part07.bin" (echo MISSING: FXStudio-part07.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
if not exist "FXStudio-part08.bin" (echo MISSING: FXStudio-part08.bin - yeh file bhi isi folder me download karein & pause & exit /b 1)
copy /b FXStudio-part01.bin+FXStudio-part02.bin+FXStudio-part03.bin+FXStudio-part04.bin+FXStudio-part05.bin+FXStudio-part06.bin+FXStudio-part07.bin+FXStudio-part08.bin "FXStudioPro-Setup-1.0.0.exe" >nul
certutil -hashfile "FXStudioPro-Setup-1.0.0.exe" SHA256 | find /i "ec1da9803fecf1eda59d5a3efae853b1869bd5cb3effcc3373f6e2cd19b6c07e" >nul
if errorlevel 1 (echo File kharab hai. Saare parts dobara download karein. & del "FXStudioPro-Setup-1.0.0.exe" & pause & exit /b 1)
echo Sab sahi hai. Installer khul raha hai...
start "" "FXStudioPro-Setup-1.0.0.exe"
