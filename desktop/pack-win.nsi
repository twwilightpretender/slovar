; Per-user installer. Never changes the default application for a file type.
Target amd64-unicode
!ifdef SIGN_WINDOWS
  !uninstfinalize 'powershell.exe -NoProfile -NonInteractive -File "sign-win.ps1" "%1"' = 0
!endif
RequestExecutionLevel user
ManifestDPIAware true
!include "MUI2.nsh"
!include "x64.nsh"
!include "WinVer.nsh"
!include "WordFunc.nsh"
!include "nsDialogs.nsh"
!define MUI_ICON "Platinum Dict\resources\platinum.ico"
!define MUI_UNICON "Platinum Dict\resources\platinum.ico"
!define APP "Platinum Dict"
!define REG "Software\Microsoft\Windows\CurrentVersion\Uninstall\PlatinumDict"
!define CLASSES "Software\Classes"
!define READER "PlatinumDict.Reader"
!define VIEWER "Applications\Platinum Dict.exe"
Name "${APP} ${VERSION}"
OutFile "PlatinumDictWizard.exe"
InstallDir "$LOCALAPPDATA\Programs\${APP}"
SetCompressor zlib
BrandingText "Platinum Dict   ·   ${VERSION}"
VIProductVersion "${NUMERIC_VERSION}"
VIAddVersionKey "ProductName" "${APP}"
VIAddVersionKey "FileDescription" "${APP} Setup"
VIAddVersionKey "FileVersion" "${VERSION}"
VIAddVersionKey "ProductVersion" "${VERSION}"
VIAddVersionKey "LegalCopyright" "${APP}"
Var Stage
Var Previous
Var Art
Var Existing
Var Launch
Page custom Welcome
!insertmacro MUI_PAGE_INSTFILES
Page custom Complete StartApp
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "Russian"
!insertmacro MUI_LANGUAGE "English"

LangString Subtitle ${LANG_RUSSIAN} "Словари, книги и занятия без подключения к сети"
LangString Subtitle ${LANG_ENGLISH} "Dictionaries, books and study tools that work offline"
LangString Intro ${LANG_RUSSIAN} "Программа будет доступна в меню «Пуск». В меню «Открыть с помощью» появится Platinum Dict для PDF, EPUB и TXT. Программы по умолчанию останутся прежними."
LangString Intro ${LANG_ENGLISH} "Find Platinum Dict in Start and in Open with for PDF, EPUB and TXT. Your default apps will stay the same."
LangString Advice ${LANG_RUSSIAN} "Закройте Platinum Dict перед обновлением. Ваши книги, словари и прогресс останутся на месте."
LangString Advice ${LANG_ENGLISH} "Close Platinum Dict before updating. Your books, dictionaries and study progress will stay in place."
LangString LaunchNow ${LANG_RUSSIAN} "Открыть Platinum Dict"
LangString LaunchNow ${LANG_ENGLISH} "Open Platinum Dict"
LangString Ready ${LANG_RUSSIAN} "Установка завершена"
LangString Ready ${LANG_ENGLISH} "Installation complete"
LangString FirstStep ${LANG_RUSSIAN} "Выберите «Попробовать на примере» для первого занятия. Подключить словари можно позже через меню «Файл»."
LangString FirstStep ${LANG_ENGLISH} "Choose Try a sample to start your first lesson. You can connect dictionary folders later from the File menu."
LangString Failed ${LANG_RUSSIAN} "Не удалось установить Platinum Dict. Закройте приложение, проверьте свободное место и права на запись."
LangString Failed ${LANG_ENGLISH} "Could not install Platinum Dict. Close the app and check free disk space and write permissions."
LangString Downgrade ${LANG_RUSSIAN} "Уже установлена более новая версия Platinum Dict."
LangString Downgrade ${LANG_ENGLISH} "A newer version of Platinum Dict is already installed."
LangString Busy ${LANG_RUSSIAN} "Закройте Platinum Dict перед удалением."
LangString Busy ${LANG_ENGLISH} "Close Platinum Dict before uninstalling."

!macro Brand
  nsDialogs::Create 1018
  Pop $0
  ${NSD_CreateIcon} 0 7u 64u 62u ""
  Pop $1
  System::Call 'user32::LoadImageW(p 0, w "$PLUGINSDIR\brand.ico", i 1, i 80, i 80, i 0x10) p .r2'
  StrCpy $Art $2
  SendMessage $1 ${STM_SETIMAGE} ${IMAGE_ICON} $Art
  ${NSD_CreateLabel} 71u 8u 209u 22u "${APP}"
  Pop $1
  CreateFont $2 "Segoe UI" 17 700
  SendMessage $1 ${WM_SETFONT} $2 1
  SetCtlColors $1 26485C transparent
  ${NSD_CreateLabel} 72u 32u 202u 25u "$(Subtitle)"
  Pop $1
  SetCtlColors $1 345568 transparent
!macroend

Function Welcome
  !insertmacro MUI_HEADER_TEXT "${APP}   ·   ${VERSION}" "$INSTDIR"
  InitPluginsDir
  File /oname=$PLUGINSDIR\brand.ico "Platinum Dict\resources\platinum.ico"
  !insertmacro Brand
  ${NSD_CreateLabel} 0 72u 100% 42u "$(Intro)"
  Pop $1
  ${NSD_CreateLabel} 0 116u 100% 30u "$(Advice)"
  Pop $1
  nsDialogs::Show
  ${NSD_FreeIcon} $Art
FunctionEnd

Function Complete
  !insertmacro MUI_HEADER_TEXT "$(Ready)" "$INSTDIR"
  !insertmacro Brand
  ${NSD_CreateLabel} 0 75u 100% 37u "$(FirstStep)"
  Pop $1
  ${NSD_CreateCheckbox} 0 120u 100% 15u "$(LaunchNow)"
  Pop $Launch
  nsDialogs::Show
  ${NSD_FreeIcon} $Art
FunctionEnd

Function StartApp
  ${NSD_GetState} $Launch $0
  ${If} $0 == ${BST_CHECKED}
    Exec '"$INSTDIR\Platinum Dict.exe"'
  ${EndIf}
FunctionEnd

Function .onInit
  StrCpy $INSTDIR "$LOCALAPPDATA\Programs\${APP}"
  ${IfNot} ${RunningX64}
    MessageBox MB_OK|MB_ICONSTOP "Platinum Dict requires 64-bit Windows." /SD IDOK
    Abort
  ${EndIf}
  ${IfNot} ${AtLeastWin10}
    MessageBox MB_OK|MB_ICONSTOP "Platinum Dict requires Windows 10 or later." /SD IDOK
    Abort
  ${EndIf}
  ReadRegStr $Existing HKCU "${REG}" "DisplayVersion"
  ${If} $Existing != ""
    ; VersionCompare understands dotted integers only. Keep the unmodified
    ; display version in $Existing for the exact old-asset cleanup list.
    ${WordReplace} "$Existing" "-rc." "." "+1" $0
    ${If} $0 == $Existing
      StrCpy $0 "$Existing.${FINAL_BUILD}"
    ${EndIf}
    ${VersionCompare} "$0" "${NUMERIC_VERSION}" $0
    ${If} $0 == 1
      MessageBox MB_OK|MB_ICONSTOP "$(Downgrade)" /SD IDOK
      Abort
    ${EndIf}
  ${EndIf}
FunctionEnd

!macro OpenWith ext
  WriteRegStr HKCU "${CLASSES}\${VIEWER}\SupportedTypes" ".${ext}" ""
  WriteRegStr HKCU "${CLASSES}\.${ext}\OpenWithProgids" "${READER}" ""
!macroend

Section
  SetShellVarContext current
  CreateDirectory "$LOCALAPPDATA\Programs"
  ClearErrors
  GetTempFileName $Stage "$LOCALAPPDATA\Programs"
  IfErrors failed
  Delete "$Stage"
  CreateDirectory "$Stage"
  IfErrors failed
  StrCpy $Previous "$Stage\prior"
  SetOutPath "$Stage"
  SetOverwrite on
  File /r "Platinum Dict\*"
  WriteUninstaller "$Stage\Uninstall.exe"
  IfErrors discard
  SetOutPath "$LOCALAPPDATA\Programs"
  !include "install.nsh"

  CreateShortcut "$SMPROGRAMS\Platinum Dict.lnk" "$INSTDIR\Platinum Dict.exe" "" "$INSTDIR\resources\platinum.ico"
  WriteRegStr HKCU "${REG}" "DisplayName" "Platinum Dict"
  WriteRegStr HKCU "${REG}" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "${REG}" "DisplayIcon" "$INSTDIR\resources\platinum.ico"
  WriteRegStr HKCU "${REG}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${REG}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "${REG}" "QuietUninstallString" '"$INSTDIR\Uninstall.exe" /S'
  WriteRegDWORD HKCU "${REG}" "NoModify" 1
  WriteRegDWORD HKCU "${REG}" "NoRepair" 1
  WriteRegStr HKCU "${CLASSES}\${VIEWER}" "FriendlyAppName" "Platinum Dict"
  WriteRegStr HKCU "${CLASSES}\${VIEWER}\shell\open\command" "" '"$INSTDIR\Platinum Dict.exe" "%1"'
  WriteRegStr HKCU "${CLASSES}\${READER}" "" "Platinum Dict"
  WriteRegStr HKCU "${CLASSES}\${READER}\DefaultIcon" "" '"$INSTDIR\Platinum Dict.exe",0'
  WriteRegStr HKCU "${CLASSES}\${READER}\shell\open\command" "" '"$INSTDIR\Platinum Dict.exe" "%1"'
  !insertmacro OpenWith pdf
  !insertmacro OpenWith epub
  !insertmacro OpenWith txt
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, p 0, p 0)'
  RMDir /r "$Stage"
  Goto done
rollback:
  !include "rollback.nsh"
discard:
  SetOutPath "$LOCALAPPDATA\Programs"
  RMDir /r "$Stage"
failed:
  MessageBox MB_OK|MB_ICONSTOP "$(Failed)" /SD IDOK
  Abort
done:
  SetAutoClose true
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  StrCmp $INSTDIR "$LOCALAPPDATA\Programs\${APP}" +2
  Abort
  ClearErrors
  Delete "$INSTDIR\Platinum Dict.exe"
  IfErrors 0 +3
    MessageBox MB_OK|MB_ICONSTOP "$(Busy)" /SD IDOK
    Abort
  Delete "$SMPROGRAMS\Platinum Dict.lnk"
  !include "remove.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
  DeleteRegKey HKCU "${REG}"
  DeleteRegKey HKCU "${CLASSES}\${VIEWER}"
  DeleteRegKey HKCU "${CLASSES}\${READER}"
  DeleteRegValue HKCU "${CLASSES}\.pdf\OpenWithProgids" "${READER}"
  DeleteRegValue HKCU "${CLASSES}\.epub\OpenWithProgids" "${READER}"
  DeleteRegValue HKCU "${CLASSES}\.txt\OpenWithProgids" "${READER}"
  System::Call 'shell32::SHChangeNotify(i 0x8000000, i 0, p 0, p 0)'
SectionEnd
