; FLERIX CLIENT — Windows installer with a custom setup wizard.
; Build it with: npm run build:installer
; That script runs the web/host build, packages release/win-unpacked, converts
; the page art (installer/pages/*.png, drawn from installer/pages.html) into
; wizard bitmaps (scripts/make-installer-ui.mjs) and calls the cached NSIS
; compiler with absolute paths (-DVERSION, -DAPP_DIR, -DOUTFILE, -DUI_DIR), so
; this file works from any directory and needs no copy/paste of paths.
; Direct invocation falls back to the defaults below.
;
; The wizard uses nsDialogs with a fixed 840 x 540 pixel canvas. Every page is
; a full-window 24-bit BMP that already contains all text, buttons and panels
; (Leaf-style dark green theme over blurred FLX CLIENT key art), so the look
; does not depend on native label colours or fonts. The page bitmap is pushed
; to the bottom of the z-order, and NSIS adds only what must be live on top:
; real push buttons over the painted buttons, real check boxes, the folder
; edit box, the progress bar and the short status/error text lines.
;
; Control positions below must match the coordinates in installer/pages.html.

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
!ifndef UI_DIR
  !define UI_DIR "build/installer"
!endif

!define UI_W 840
!define UI_H 540

; Window messages used to drive the wizard.
!define WM_NOTIFY_OUTER_NEXT 0x0408

; HTML hex colours (SetCtlColors accepts 0xRRGGBB like HTML).
!define COL_MAIN "0x090D0B"
!define COL_TEXT "0xF5F8F6"
!define COL_FIELD "0x0C110F"
!define COL_LINK "0xDFF7E5"
!define COL_ERROR "0xFF9D9D"
!define COL_STATUS_TEXT "0xC7D4CB"
!define COL_STATUS_BG "0x0B100D"
!define COL_TRACK "0x1E2B24"
!define COL_BAR "0x3CDF65"

; Real, public documents linked from the Terms & Privacy page.
!define TERMS_URL "https://github.com/Xiterog/flerix-client/blob/main/TERMS.md"
!define PRIVACY_URL "https://github.com/Xiterog/flerix-client/blob/main/PRIVACY.md"

Unicode true
SetCompressor /SOLID lzma
Name "FLERIX CLIENT"
Caption "FLX CLIENT ${VERSION} Setup"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\FLERIX CLIENT"
Icon "${ICON}"
InstallDirRegKey HKCU "Software\FLERIX\Client" "InstallDir"
RequestExecutionLevel user
ShowUninstDetails show

!include "nsDialogs.nsh"
!include "WinMessages.nsh"
!include "LogicLib.nsh"
!include "FileFunc.nsh"

; ---------------------------------------------------------------------------
; Pages
; ---------------------------------------------------------------------------
Page custom WelcomePage
Page custom TermsPage TermsLeave
Page custom OptionsPage OptionsLeave
Page custom InstallPage
Page custom DonePage

UninstPage uninstConfirm
UninstPage instfiles

; No Page instfiles: the wizard paints and runs installation on the custom
; Install page. Silent installs still run the sections (auto-update uses /S).
!pragma warning disable 8000

; ---------------------------------------------------------------------------
; State
; ---------------------------------------------------------------------------
Var Dialog
Var BgCtl
Var BgHandle

Var HFontBody
Var HFontSmall

Var PathEdit
Var PathError
Var TermsError
Var InstallPath

Var ProgressBar
Var StatusLabel
Var InstallStage
Var InstallPercent
Var InstallStatus
Var InstallCancel
Var InstallDone
Var GuiInstalled
Var ForceRun

Var ChkTerms
Var ChkDesktop
Var ChkStart
Var TermsAccept
Var DesktopShortcut
Var StartMenuShortcut

; ---------------------------------------------------------------------------
; Small helpers
; ---------------------------------------------------------------------------
; STATIC label styles: WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS | SS_NOTIFY
; plus SS_CENTERIMAGE for vertical centring.
!define ST_TOPLEFT 0x54000100
!define ST_VCENTER 0x54000300

; Background page bitmap. Windows puts every new child window at the bottom
; of the z-order, so creating the art first puts it ABOVE later controls. The
; art is therefore moved to the bottom with FlxBack after all live controls
; exist, just before nsDialogs::Show. Otherwise the opaque art covers the
; buttons and clicks land on the bitmap instead of the controls.
!macro FlxPage FILE
  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\${FILE}" $BgHandle
!macroend

; Pushes the page art below every live control. Use after all controls for the
; page are created and right before nsDialogs::Show.
!macro FlxBack
  System::Call 'user32::SetWindowPos(p $BgCtl, p 1, i 0, i 0, i 0, i 0, i 0x13)'
!macroend

; Real push button placed over the button painted in the page art. A native
; BUTTON control sends a normal click notification, so every button responds.
!define WS_BTN "0x54010000"
!macro FlxButton X Y W H LABEL FUNC
  nsDialogs::CreateControl BUTTON ${WS_BTN} 0 ${X} ${Y} ${W} ${H} "${LABEL}"
  Pop $R8
  SendMessage $R8 ${WM_SETFONT} $HFontBody 1
  GetFunctionAddress $R9 ${FUNC}
  nsDialogs::OnClick $R8 $R9
!macroend

; Real check box without text (the label is in the page art). STATE is 1 or 0.
!macro FlxCheck HANDLE X Y W H STATE
  nsDialogs::CreateControl BUTTON 0x54010003 0 ${X} ${Y} ${W} ${H} ""
  Pop ${HANDLE}
  SendMessage ${HANDLE} 0x00F1 ${STATE} 0
!macroend

; Live text line (status and error messages). Empty at creation; the text is
; set later with FlxSetText, which repaints the line.
!macro FlxLiveText HANDLE X Y W H FONT TEXTCOLOR BGCOLOR
  nsDialogs::CreateControl STATIC ${ST_TOPLEFT} 0 ${X} ${Y} ${W} ${H} ""
  Pop ${HANDLE}
  SendMessage ${HANDLE} ${WM_SETFONT} ${FONT} 1
  SetCtlColors ${HANDLE} ${TEXTCOLOR} ${BGCOLOR}
!macroend

; Hide the stock wizard furniture (Next, Back, Cancel and page background)
; before each nsDialogs page is created. Our own controls live inside $Dialog.
Function HideWizardControls
  System::Call 'user32::GetWindow(p $HWNDPARENT, i 5) p .r0'
  ${DoWhile} $0 != 0
    ShowWindow $0 0
    System::Call 'user32::GetWindow(p r0, i 2) p .r0'
  ${Loop}
FunctionEnd

; Size the nsDialogs page to the 840 x 540 canvas, fit the outer window around
; it and centre the window on the monitor work area.
Function SizeWizard
  SetCtlColors $Dialog ${COL_MAIN} ${COL_MAIN}
  System::Call 'user32::SetWindowPos(p $Dialog, p 0, i 0, i 0, i ${UI_W}, i ${UI_H}, i 0x14)'
  System::Call 'user32::GetWindowLongW(p $HWNDPARENT, i -16) i .r1'
  System::Call 'user32::GetWindowLongW(p $HWNDPARENT, i -20) i .r4'
  System::Call '*(i 0, i 0, i ${UI_W}, i ${UI_H}) p .r0'
  System::Call 'user32::AdjustWindowRectEx(p r0, i r1, i 0, i r4)'
  System::Call '*$0(i .r1, i .r4, i .r2, i .r3)'
  IntOp $2 $2 - $1
  IntOp $3 $3 - $4
  System::Free $0
  System::Call 'user32::MonitorFromWindow(p $HWNDPARENT, i 2) p .r0'
  System::Call '*(i 40, i, i, i, i, i, i, i, i, i) p .r1'
  System::Call 'user32::GetMonitorInfoW(p r0, p r1)'
  System::Call '*$1(i, i, i, i, i, i .r4, i .r5, i .r6, i .r7)'
  System::Free $1
  IntOp $6 $6 - $4
  IntOp $6 $6 - $2
  IntOp $6 $6 / 2
  IntOp $6 $6 + $4
  IntOp $7 $7 - $5
  IntOp $7 $7 - $3
  IntOp $7 $7 / 2
  IntOp $7 $7 + $5
  System::Call 'user32::SetWindowPos(p $HWNDPARENT, p 0, i r6, i r7, i r2, i r3, i 0x14)'
  ShowWindow $HWNDPARENT ${SW_SHOW}
FunctionEnd

; Advance or go back through the built-in page engine. The stock buttons are
; hidden, but their command ids still drive the wizard.
; Advance to the next page. Sending WM_NOTIFY_OUTER_NEXT directly asks NSIS to
; leave the current page instead of relying on the hidden stock Next button,
; which may be disabled or missing and made the wizard appear to do nothing.
Function GoNext
  SendMessage $HWNDPARENT ${WM_NOTIFY_OUTER_NEXT} 1 0
FunctionEnd

Function GoBack
  SendMessage $HWNDPARENT ${WM_NOTIFY_OUTER_NEXT} -1 0
FunctionEnd

Function CloseInstaller
  SendMessage $HWNDPARENT ${WM_CLOSE} 0 0
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Welcome
; Art: title "Welcome to FLX CLIENT" at 304,176 · Next button at 700,470
; ---------------------------------------------------------------------------
Function WelcomePage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  !insertmacro FlxPage "bg_welcome.bmp"
  !insertmacro FlxButton 700 470 108 38 "Next" OnWelcomeNext

  !insertmacro FlxBack
  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function OnWelcomeNext
  Pop $0
  Call GoNext
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Terms & Privacy
; Art: link rows at 304,192 and 304,254 (456 x 50) · checkbox at 304,340
; ---------------------------------------------------------------------------
Function TermsPage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  !insertmacro FlxPage "bg_terms.bmp"

  !insertmacro FlxButton 304 192 456 50 "Terms of Service" OnOpenTerms
  !insertmacro FlxButton 304 254 456 50 "Privacy Policy" OnOpenPrivacy
  !insertmacro FlxButton 304 470 84 38 "Back" OnTermsBack
  !insertmacro FlxButton 700 470 108 38 "Next" OnTermsNext

  !insertmacro FlxCheck $ChkTerms 304 340 18 18 $TermsAccept
  GetFunctionAddress $R9 OnTermsToggle
  nsDialogs::OnClick $ChkTerms $R9

  !insertmacro FlxLiveText $TermsError 304 380 480 16 $HFontSmall ${COL_ERROR} transparent

  !insertmacro FlxBack
  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

; Sets a live text line and repaints it (transparent labels keep old pixels).
!macro FlxSetText HANDLE TEXT
  ${NSD_SetText} ${HANDLE} "${TEXT}"
  ShowWindow ${HANDLE} ${SW_HIDE}
  ShowWindow ${HANDLE} ${SW_SHOW}
!macroend

Function ShowTermsError
  !insertmacro FlxSetText $TermsError "Please accept the Terms and Privacy Policy to continue."
FunctionEnd

Function ClearTermsError
  !insertmacro FlxSetText $TermsError ""
FunctionEnd

Function TermsLeave
  ${If} $TermsAccept != 1
    Call ShowTermsError
    Abort
  ${EndIf}
FunctionEnd

Function OnTermsNext
  Pop $0
  ${If} $TermsAccept != 1
    Call ShowTermsError
    Return
  ${EndIf}
  Call ClearTermsError
  Call GoNext
FunctionEnd

Function OnTermsBack
  Pop $0
  Call GoBack
FunctionEnd

Function OnTermsToggle
  Pop $0
  ${NSD_GetState} $ChkTerms $TermsAccept
  Call ClearTermsError
FunctionEnd

Function OnOpenTerms
  Pop $0
  ExecShell "open" "${TERMS_URL}"
FunctionEnd

Function OnOpenPrivacy
  Pop $0
  ExecShell "open" "${PRIVACY_URL}"
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Install options
; Art: folder field 304,184 (380 x 42) · Browse 698,184 (78 x 42)
;      checkboxes at 304,252 and 304,292 · Back link · Install button 700,470
; ---------------------------------------------------------------------------
Function OptionsPage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard
  ${If} $InstallPath == ""
    StrCpy $InstallPath "$INSTDIR"
  ${EndIf}

  !insertmacro FlxPage "bg_options.bmp"

  !insertmacro FlxButton 698 184 78 42 "Browse" OnOptionsBrowse
  !insertmacro FlxButton 304 470 84 38 "Back" OnOptionsBack
  !insertmacro FlxButton 700 470 108 38 "Install" OnOptionsInstall

  ; Borderless single-line edit inside the rounded field painted in the art.
  nsDialogs::CreateControl EDIT 0x50010080 0 318 193 352 24 "$InstallPath"
  Pop $PathEdit
  SendMessage $PathEdit ${WM_SETFONT} $HFontBody 1
  SetCtlColors $PathEdit ${COL_LINK} ${COL_FIELD}
  GetFunctionAddress $R9 OnPathChange
  nsDialogs::OnChange $PathEdit $R9

  !insertmacro FlxCheck $ChkDesktop 304 252 18 18 $DesktopShortcut
  GetFunctionAddress $R9 OnDesktopToggle
  nsDialogs::OnClick $ChkDesktop $R9
  !insertmacro FlxCheck $ChkStart 304 292 18 18 $StartMenuShortcut
  GetFunctionAddress $R9 OnStartToggle
  nsDialogs::OnClick $ChkStart $R9

  !insertmacro FlxLiveText $PathError 304 326 470 18 $HFontSmall ${COL_ERROR} transparent

  ${NSD_SetFocus} $PathEdit
  !insertmacro FlxBack
  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function ShowPathError
  !insertmacro FlxSetText $PathError "Choose an install folder."
FunctionEnd

Function ClearPathError
  !insertmacro FlxSetText $PathError ""
FunctionEnd

Function OnPathChange
  Pop $0
  ${NSD_GetText} $PathEdit $InstallPath
FunctionEnd

Function OnOptionsBack
  Pop $0
  Call GoBack
FunctionEnd

Function OnOptionsInstall
  Pop $0
  Call GoNext
FunctionEnd

Function OnOptionsBrowse
  Pop $0
  nsDialogs::SelectFolderDialog "Choose the FLX CLIENT install folder" "$InstallPath"
  Pop $0
  ${If} $0 != "error"
  ${AndIf} $0 != ""
    StrCpy $InstallPath "$0"
    ${NSD_SetText} $PathEdit "$InstallPath"
    Call ClearPathError
  ${EndIf}
FunctionEnd

Function OptionsLeave
  ${NSD_GetText} $PathEdit $0
  ${If} $0 == ""
    Call ShowPathError
    Abort
  ${EndIf}
  StrCpy $InstallPath "$0"
  StrCpy $INSTDIR "$0"
  Call ClearPathError
FunctionEnd

Function OnDesktopToggle
  Pop $0
  ${NSD_GetState} $ChkDesktop $DesktopShortcut
FunctionEnd

Function OnStartToggle
  Pop $0
  ${NSD_GetState} $ChkStart $StartMenuShortcut
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Installing (work runs from a short timer so the UI paints between steps)
; Art: progress track 304,256 (440 x 10) · status panel 304,278 (440 x 40)
;      Cancel button 700,470
; ---------------------------------------------------------------------------
Function InstallPage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  !insertmacro FlxPage "bg_install.bmp"
  !insertmacro FlxButton 700 470 108 38 "Cancel" OnInstallCancel

  ; Native, unthemed progress bar so the green fill colour is respected.
  nsDialogs::CreateControl "msctls_progress32" 0x54000001 0 304 256 440 10 ""
  Pop $ProgressBar
  System::Call 'uxtheme::SetWindowTheme(p $ProgressBar, w "", w "")'
  SendMessage $ProgressBar 0x0409 0 ${COL_BAR}
  SendMessage $ProgressBar 0x0401 0 ${COL_TRACK}
  SendMessage $ProgressBar 0x0406 0 100
  SendMessage $ProgressBar 0x0402 0 0

  !insertmacro FlxLiveText $StatusLabel 320 288 408 18 $HFontSmall ${COL_STATUS_TEXT} ${COL_STATUS_BG}

  StrCpy $InstallStage 0
  StrCpy $InstallPercent 0
  StrCpy $InstallStatus "Preparing..."
  StrCpy $InstallCancel 0
  StrCpy $InstallDone 0
  !insertmacro FlxSetText $StatusLabel "Preparing..."
  ${NSD_CreateTimer} InstallTick 90

  !insertmacro FlxBack
  nsDialogs::Show
  ${NSD_KillTimer} InstallTick
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function PaintInstallProgress
  !insertmacro FlxSetText $StatusLabel "$InstallStatus"
  SendMessage $ProgressBar 0x0402 $InstallPercent 0
FunctionEnd

Function InstallTick
  ${If} $InstallDone == 1
    Return
  ${EndIf}
  ${If} $InstallCancel == 1
    ${NSD_KillTimer} InstallTick
    Return
  ${EndIf}

  ${If} $InstallStage == 0
    StrCpy $InstallStage 1
    StrCpy $InstallStatus "Installing files..."
    StrCpy $InstallPercent 12
    Call PaintInstallProgress
    Return
  ${EndIf}

  ${If} $InstallStage == 1
    StrCpy $InstallStage 2
    Call InstallFiles
    StrCpy $InstallStatus "Finishing setup..."
    StrCpy $InstallPercent 84
    Call PaintInstallProgress
    Return
  ${EndIf}

  ${If} $InstallStage == 2
    StrCpy $InstallStage 3
    Call InstallUninstaller
    StrCpy $InstallStatus "Creating shortcuts..."
    StrCpy $InstallPercent 90
    Call PaintInstallProgress
    Return
  ${EndIf}

  ${If} $InstallStage == 3
    StrCpy $InstallStage 4
    Call InstallShortcuts
    StrCpy $InstallStatus "Registering FLX CLIENT..."
    StrCpy $InstallPercent 96
    Call PaintInstallProgress
    Return
  ${EndIf}

  ${If} $InstallStage == 4
    StrCpy $InstallStage 5
    Call InstallRegistry
    StrCpy $InstallStatus "Installed."
    StrCpy $InstallPercent 100
    Call PaintInstallProgress
    StrCpy $InstallDone 1
    StrCpy $GuiInstalled 1
    ${NSD_KillTimer} InstallTick
    ${If} $ForceRun == 1
      Exec '"$INSTDIR\FLERIX CLIENT.exe"'
    ${EndIf}
    Call GoNext
    Return
  ${EndIf}
FunctionEnd

Function OnInstallCancel
  Pop $0
  StrCpy $InstallCancel 1
  ${NSD_KillTimer} InstallTick
  Call CloseInstaller
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Done
; Art: "All set!" heading · Launch button 304,310 (204 x 42) · Close 700,470
; ---------------------------------------------------------------------------
Function DonePage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  !insertmacro FlxPage "bg_done.bmp"
  !insertmacro FlxButton 304 310 204 42 "Launch FLX CLIENT" OnDoneLaunch
  !insertmacro FlxButton 700 470 108 38 "Close" OnDoneClose

  !insertmacro FlxBack
  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function OnDoneLaunch
  Pop $0
  Exec '"$INSTDIR\FLERIX CLIENT.exe"'
  Call CloseInstaller
FunctionEnd

Function OnDoneClose
  Pop $0
  Call CloseInstaller
FunctionEnd

; ---------------------------------------------------------------------------
; Installation steps (shared by the wizard timer and silent installs)
; ---------------------------------------------------------------------------
Function InstallFiles
  ; Stop a running launcher so the update can replace its files.
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "FLERIX CLIENT.exe"'
  Pop $0
  Sleep 800

  SetOutPath "$INSTDIR"
  SetOverwrite on
  File /r "${APP_DIR}/*"
FunctionEnd

Function InstallUninstaller
  SetOutPath "$INSTDIR"
  WriteUninstaller "$INSTDIR\Uninstall FLERIX CLIENT.exe"
FunctionEnd

Function InstallShortcuts
  ${If} $DesktopShortcut == 1
    CreateShortcut "$DESKTOP\FLERIX CLIENT.lnk" "$INSTDIR\FLERIX CLIENT.exe"
  ${EndIf}
  ${If} $StartMenuShortcut == 1
    CreateDirectory "$SMPROGRAMS\FLERIX CLIENT"
    CreateShortcut "$SMPROGRAMS\FLERIX CLIENT\FLERIX CLIENT.lnk" "$INSTDIR\FLERIX CLIENT.exe"
  ${EndIf}
FunctionEnd

Function InstallRegistry
  WriteRegStr HKCU "Software\FLERIX\Client" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayName" "FLERIX CLIENT"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayVersion" "${VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "Publisher" "FLERIX"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "DisplayIcon" "$INSTDIR\FLERIX CLIENT.exe"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "UninstallString" '"$INSTDIR\Uninstall FLERIX CLIENT.exe"'
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\FLERIX CLIENT" "NoRepair" 1
FunctionEnd

; ---------------------------------------------------------------------------
; Init
; ---------------------------------------------------------------------------
Function .onInit
  StrCpy $TermsAccept 0
  StrCpy $DesktopShortcut 1
  StrCpy $StartMenuShortcut 1
  StrCpy $GuiInstalled 0
  StrCpy $ForceRun 0
  StrCpy $InstallStage 0
  StrCpy $InstallPercent 0
  StrCpy $InstallCancel 0
  StrCpy $InstallDone 0
  StrCpy $InstallPath ""
  InitPluginsDir

  ; electron-updater passes --force-run when it wants the app back after an update.
  ${GetParameters} $R0
  ${GetOptions} $R0 "--force-run" $R1
  ${IfNot} ${Errors}
    StrCpy $ForceRun 1
  ${EndIf}

  IfSilent skipUiInit

  File /oname=$PLUGINSDIR\bg_welcome.bmp "${UI_DIR}/bg_welcome.bmp"
  File /oname=$PLUGINSDIR\bg_terms.bmp "${UI_DIR}/bg_terms.bmp"
  File /oname=$PLUGINSDIR\bg_options.bmp "${UI_DIR}/bg_options.bmp"
  File /oname=$PLUGINSDIR\bg_install.bmp "${UI_DIR}/bg_install.bmp"
  File /oname=$PLUGINSDIR\bg_done.bmp "${UI_DIR}/bg_done.bmp"

  CreateFont $HFontBody "Segoe UI" 10 400
  CreateFont $HFontSmall "Segoe UI" 9 400

  skipUiInit:
FunctionEnd

Function .onGUIInit
  ; Ask DWM for a dark title bar (Windows 10 20H1+/Windows 11, then 1809).
  System::Call 'DWMAPI::DwmSetWindowAttribute(p$HWNDPARENT,i20,*i1,i4)i.r0'
  ${If} $0 != 0
    System::Call 'DWMAPI::DwmSetWindowAttribute(p$HWNDPARENT,i19,*i1,i4)i.r0'
  ${EndIf}
FunctionEnd

; ---------------------------------------------------------------------------
; Sections
; ---------------------------------------------------------------------------
Section "FLX CLIENT" SecMain
  SectionIn RO

  ; Silent installs and electron-updater updates run this section without UI.
  ; The graphical wizard runs the same steps from InstallTick.
  ${If} $GuiInstalled == 0
    Call InstallFiles
    Call InstallUninstaller
    Call InstallShortcuts
    Call InstallRegistry
    StrCpy $GuiInstalled 1
    ${If} $ForceRun == 1
      Exec '"$INSTDIR\FLERIX CLIENT.exe"'
    ${EndIf}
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
