; FLERIX CLIENT — Windows installer.
; Build it with: npm run build:installer
; That script runs the web/host build, packages release/win-unpacked and calls the
; cached NSIS compiler with absolute paths (-DVERSION, -DAPP_DIR, -DOUTFILE), so
; this file works from any directory and needs no copy/paste of paths.
; Direct invocation falls back to the defaults below.

!ifndef VERSION
  !define VERSION "1.0.0"
!endif
!ifndef APP_DIR
  !define APP_DIR "release/win-unpacked"
!endif
!ifndef OUTFILE
  !define OUTFILE "release/FLERIX-CLIENT-${VERSION}-x64.exe"
!endif
!ifndef ICON
  !define ICON "build/icon.ico"
!endif

Unicode true
SetCompressor /SOLID lzma
Name "FLERIX CLIENT"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\FLERIX CLIENT"
Icon "${ICON}"
InstallDirRegKey HKCU "Software\FLERIX\Client" "InstallDir"
RequestExecutionLevel user
ShowInstDetails show
ShowUninstDetails show

!include "MUI2.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"
!define MUI_ICON "${ICON}"
!define MUI_UNICON "${ICON}"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\FLERIX CLIENT.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Start FLERIX CLIENT"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "English"

Section "FLERIX CLIENT" SecMain
  SectionIn RO

  ; Stop a running launcher so the update can replace its files.
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "FLERIX CLIENT.exe"'
  Pop $0
  Sleep 800

  SetOutPath "$INSTDIR"
  File /r "${APP_DIR}/*"

  WriteUninstaller "$INSTDIR\Uninstall FLERIX CLIENT.exe"

  CreateDirectory "$SMPROGRAMS\FLERIX CLIENT"
  CreateShortcut "$SMPROGRAMS\FLERIX CLIENT\FLERIX CLIENT.lnk" "$INSTDIR\FLERIX CLIENT.exe"
  CreateShortcut "$DESKTOP\FLERIX CLIENT.lnk" "$INSTDIR\FLERIX CLIENT.exe"

  WriteRegStr HKCU "Software\FLERIX\Client" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayName" "FLERIX CLIENT"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "Publisher" "FLERIX"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayIcon" "$INSTDIR\FLERIX CLIENT.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "UninstallString" '"$INSTDIR\Uninstall FLERIX CLIENT.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "NoRepair" 1

  ; electron-updater passes --force-run when it wants the app back after an update.
  ${GetParameters} $R0
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    Exec '"$INSTDIR\FLERIX CLIENT.exe"'
  ${EndIf}
SectionEnd

Section "Uninstall"
  Delete "$DESKTOP\FLERIX CLIENT.lnk"
  Delete "$SMPROGRAMS\FLERIX CLIENT\FLERIX CLIENT.lnk"
  RMDir "$SMPROGRAMS\FLERIX CLIENT"
  RMDir /r "$INSTDIR"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT"
  DeleteRegKey HKCU "Software\FLERIX\Client"
SectionEnd
