Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!define APP "FX Studio Pro"
!define VER "1.0.0"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FXStudioPro"
Name "${APP}"
OutFile "..\dist\FXStudioPro-Setup-${VER}.exe"
InstallDir "$LOCALAPPDATA\Programs\FXStudioPro"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 64
!define MUI_FINISHPAGE_RUN "$INSTDIR\${APP}.exe"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_LICENSE "..\LICENSES.txt"
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_ICONSTOP "Windows 64-bit zaroori hai."
    Abort
  ${EndIf}
FunctionEnd

Section
  ; own sub-folder guarantees that uninstall never deletes a folder the user already had
  ${IfNot} ${FileExists} "$INSTDIR\${APP}.exe"
    StrCpy $0 "$INSTDIR" "" -11
    ${If} $0 != "FXStudioPro"
      StrCpy $INSTDIR "$INSTDIR\FXStudioPro"
    ${EndIf}
  ${EndIf}
  SetOutPath "$INSTDIR"
  File /r "..\dist\win-unpacked\*.*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\${APP}.lnk" "$INSTDIR\${APP}.exe"
  CreateShortcut "$SMPROGRAMS\${APP}.lnk" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${KEY}" "DisplayName" "${APP}"
  WriteRegStr HKCU "${KEY}" "DisplayVersion" "${VER}"
  WriteRegStr HKCU "${KEY}" "DisplayIcon" "$INSTDIR\${APP}.exe"
  WriteRegStr HKCU "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd

Section "Uninstall"
  StrCpy $0 "$INSTDIR" "" -11
  ${If} $0 == "FXStudioPro"
  ${AndIf} ${FileExists} "$INSTDIR\${APP}.exe"
    RMDir /r "$INSTDIR"
  ${EndIf}
  Delete "$DESKTOP\${APP}.lnk"
  Delete "$SMPROGRAMS\${APP}.lnk"
  DeleteRegKey HKCU "${KEY}"
SectionEnd
