; Per-user pilot package. No Windows services, update tasks or default file associations.
Target amd64-unicode
RequestExecutionLevel user
ManifestDPIAware true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!define MUI_ICON "Platinum Dict\resources\platinum.ico"
!define MUI_UNICON "Platinum Dict\resources\platinum.ico"
!define APP "Platinum Dict"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\PlatinumDict"
Name "${APP} ${VERSION}"
OutFile "PlatinumDictWizard.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
SetCompressor zlib
VIProductVersion "${VERSION}.0"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "${APP}"
!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"

Function .onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP}"
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Platinum Dict requires 64-bit Windows."
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Platinum Dict requires Windows 10 or later."
    Abort
  ${EndIf}
FunctionEnd

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  File /r "Platinum Dict\*"
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$SMPROGRAMS\Platinum Dict.lnk" "$INSTDIR\Platinum Dict.exe" "" "$INSTDIR\resources\platinum.ico"
  WriteRegStr HKCU "${REG}" "DisplayName" "Platinum Dict"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\resources\platinum.ico"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$SMPROGRAMS\Platinum Dict.lnk"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REG}"
SectionEnd
