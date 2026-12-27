Unicode true
!include "MUI2.nsh"
!include "x64.nsh"
!define KEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\FXStudioOFX"
Name "FX Studio Pro - EDIUS Plugin"
OutFile "FXStudio-EDIUS-Plugin-Setup.exe"
InstallDir "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle"
RequestExecutionLevel admin
!insertmacro MUI_PAGE_WELCOME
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
  SetRegView 64
  StrCpy $INSTDIR "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle"
FunctionEnd
Function un.onInit
  SetRegView 64
FunctionEnd
Section
  SetOutPath "$INSTDIR\Contents\Win64"
  File "FXStudio.ofx"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  WriteRegStr HKLM "${KEY}" "DisplayName" "FX Studio Pro EDIUS Plugin"
  WriteRegStr HKLM "${KEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
SectionEnd
Section "Uninstall"
  Delete "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle\Contents\Win64\FXStudio.ofx"
  RMDir "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle\Contents\Win64"
  RMDir "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle\Contents"
  Delete "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle\Uninstall.exe"
  RMDir "$COMMONFILES64\OFX\Plugins\FXStudio.ofx.bundle"
  DeleteRegKey HKLM "${KEY}"
SectionEnd
