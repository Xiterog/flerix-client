; FLERIX CLIENT — Windows installer with a custom setup wizard.
; Build it with: npm run build:installer
; That script runs the web/host build, packages release/win-unpacked, draws the
; wizard bitmaps (scripts/make-installer-ui.mjs) and calls the cached NSIS
; compiler with absolute paths (-DVERSION, -DAPP_DIR, -DOUTFILE, -DUI_DIR), so
; this file works from any directory and needs no copy/paste of paths.
; Direct invocation falls back to the defaults below.
;
; The wizard uses nsDialogs with a fixed 840 x 540 pixel canvas: every page
; paints a full-window bitmap, and native labels, bitmaps and an edit control
; sit on top. Text stays native (Segoe UI), so it is crisp at every Windows
; text scale. The stock Next/Back/Cancel buttons are hidden and replaced with
; green rounded controls drawn into the page bitmaps.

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

; HTML hex colours (SetCtlColors converts RGB to the native colour order).
!define COL_MAIN "0x090D0B"
!define COL_SIDEBAR "0x0C110E"
!define COL_TEXT "0xF5F8F6"
!define COL_MUTED "0x95A89C"
!define COL_DIM "0x73877A"
!define COL_STEP_DONE "0xC9EBD3"
!define COL_STEP_PENDING "0x5C7263"
!define COL_ACCENT "0x3CDF65"
!define COL_ROW "0x161E19"
!define COL_FIELD "0x0C110F"
!define COL_DARK_BTN "0x121A16"
!define COL_LINK "0xDFF7E5"
!define COL_BACK "0xAEBFB4"
!define COL_CHK_TEXT "0xC8D9CD"
!define COL_SMALL "0x7C8F83"
!define COL_STATUS "0x8B9C90"
!define COL_ERROR "0xFF9D9D"

; Real, public documents linked from the Terms & Privacy page.
!define TERMS_URL "https://github.com/Xiterog/flerix-client/blob/main/TERMS.md"
!define PRIVACY_URL "https://github.com/Xiterog/flerix-client/blob/main/PRIVACY.md"

Unicode true
SetCompressor /SOLID lzma
Name "FLERIX CLIENT"
Caption "FLX CLIENT Setup"
OutFile "${OUTFILE}"
InstallDir "$LOCALAPPDATA\Programs\FLERIX CLIENT"
Icon "${ICON}"
InstallDirRegKey HKCU "Software\FLERIX\Client" "InstallDir"
RequestExecutionLevel user
ShowUninstDetails show

!include "nsDialogs.nsh"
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
Var BmpA
Var BmpB
Var BmpC
Var BmpD

Var HFontTitle
Var HFontBody
Var HFontSmall
Var HFontTiny
Var HFontBrand
Var HFontStep
Var HFontStepBold
Var HFontButton

Var BtnNext
Var BtnBack
Var BtnInstall
Var BtnBrowse
Var BtnCancel
Var BtnLaunch
Var BtnClose

Var ChkTermsOff
Var ChkTermsOn
Var ChkDesktopOff
Var ChkDesktopOn
Var ChkStartOff
Var ChkStartOn
Var TermsAccept
Var DesktopShortcut
Var StartMenuShortcut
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

; ---------------------------------------------------------------------------
; Small helpers
; ---------------------------------------------------------------------------
; STATIC label styles: WS_CHILD | WS_VISIBLE | WS_CLIPSIBLINGS | SS_NOTIFY
; plus SS_CENTERIMAGE for vertical centring and SS_CENTER for horizontal.
!define ST_TOPLEFT 0x54000100
!define ST_VCENTER 0x54000300
!define ST_CENTER 0x54000301

!macro FlxText HANDLE STYLE X Y W H TEXT FONT TEXTCOLOR BGCOLOR
  nsDialogs::CreateControl STATIC ${STYLE} 0 ${X} ${Y} ${W} ${H} "${TEXT}"
  Pop ${HANDLE}
  SendMessage ${HANDLE} ${WM_SETFONT} ${FONT} 1
  SetCtlColors ${HANDLE} ${TEXTCOLOR} ${BGCOLOR}
!macroend

!macro FlxStep TEXT TOP FONT COLOR
  !insertmacro FlxText $R8 ${ST_VCENTER} 50 ${TOP} 200 22 "${TEXT}" ${FONT} ${COLOR} ${COL_SIDEBAR}
!macroend

!macro FlxOnClick HWND FUNC
  GetFunctionAddress $R9 ${FUNC}
  nsDialogs::OnClick ${HWND} $R9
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
Function GoNext
  GetDlgItem $0 $HWNDPARENT 1
  EnableWindow $0 1
  SendMessage $HWNDPARENT ${WM_COMMAND} 1 0
FunctionEnd

Function GoBack
  GetDlgItem $0 $HWNDPARENT 3
  EnableWindow $0 1
  SendMessage $HWNDPARENT ${WM_COMMAND} 3 0
FunctionEnd

Function CloseInstaller
  SendMessage $HWNDPARENT ${WM_CLOSE} 0 0
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Welcome
; ---------------------------------------------------------------------------
Function WelcomePage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\bg_welcome.bmp" $BgHandle

  !insertmacro FlxText $R8 ${ST_VCENTER} 60 25 180 24 "FLX CLIENT" $HFontBrand ${COL_TEXT} ${COL_SIDEBAR}
  !insertmacro FlxStep "Welcome" 165 $HFontStepBold ${COL_TEXT}
  !insertmacro FlxStep "Terms & Privacy" 199 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Options" 233 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Install" 267 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Done" 301 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 26 500 200 18 "Setup ${VERSION}" $HFontTiny ${COL_DIM} ${COL_SIDEBAR}

  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 198 480 40 "Welcome to FLX CLIENT" $HFontTitle ${COL_TEXT} ${COL_MAIN}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 248 470 50 "This installs FLX CLIENT on your PC.$\r$\nIt only takes a minute." $HFontBody ${COL_MUTED} ${COL_MAIN}

  !insertmacro FlxText $BtnNext ${ST_CENTER} 718 487 80 26 "Next" $HFontButton ${COL_TEXT} ${COL_ACCENT}
  !insertmacro FlxOnClick $BtnNext OnWelcomeNext

  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function OnWelcomeNext
  Pop $0
  Call GoNext
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Terms & Privacy
; ---------------------------------------------------------------------------
Function TermsPage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\bg_terms.bmp" $BgHandle

  !insertmacro FlxText $R8 ${ST_VCENTER} 60 25 180 24 "FLX CLIENT" $HFontBrand ${COL_TEXT} ${COL_SIDEBAR}
  !insertmacro FlxStep "Welcome" 165 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Terms & Privacy" 199 $HFontStepBold ${COL_TEXT}
  !insertmacro FlxStep "Options" 233 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Install" 267 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Done" 301 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 26 500 200 18 "Setup ${VERSION}" $HFontTiny ${COL_DIM} ${COL_SIDEBAR}

  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 114 480 40 "Terms & Privacy" $HFontTitle ${COL_TEXT} ${COL_MAIN}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 160 500 50 "Review our Terms of Service and Privacy Policy.$\r$\nYou must accept them to install FLX CLIENT." $HFontBody ${COL_MUTED} ${COL_MAIN}

  !insertmacro FlxText $R8 ${ST_VCENTER} 360 227 390 22 "Terms of Service" $HFontBody ${COL_LINK} ${COL_ROW}
  !insertmacro FlxOnClick $R8 OnOpenTerms
  !insertmacro FlxText $R8 ${ST_VCENTER} 360 279 390 22 "Privacy Policy" $HFontBody ${COL_LINK} ${COL_ROW}
  !insertmacro FlxOnClick $R8 OnOpenPrivacy

  StrCpy $BmpA 0
  StrCpy $BmpB 0
  ${NSD_CreateBitmap} 332 344 18 18 ""
  Pop $ChkTermsOff
  ${NSD_SetBitmap} $ChkTermsOff "$PLUGINSDIR\chk_off.bmp" $BmpA
  ${NSD_CreateBitmap} 332 344 18 18 ""
  Pop $ChkTermsOn
  ${NSD_SetBitmap} $ChkTermsOn "$PLUGINSDIR\chk_on.bmp" $BmpB
  ${If} $TermsAccept == 1
    ShowWindow $ChkTermsOff ${SW_HIDE}
  ${Else}
    ShowWindow $ChkTermsOn ${SW_HIDE}
  ${EndIf}
  !insertmacro FlxText $R8 ${ST_VCENTER} 358 342 440 22 "I have read and accept the Terms of Service and Privacy Policy" $HFontBody ${COL_CHK_TEXT} ${COL_MAIN}
  !insertmacro FlxOnClick $R8 OnTermsToggle
  !insertmacro FlxOnClick $ChkTermsOff OnTermsToggle
  !insertmacro FlxOnClick $ChkTermsOn OnTermsToggle

  !insertmacro FlxText $TermsError ${ST_TOPLEFT} 332 372 470 18 "" $HFontSmall ${COL_ERROR} ${COL_MAIN}

  !insertmacro FlxText $BtnBack ${ST_VCENTER} 332 488 60 24 "Back" $HFontBody ${COL_BACK} ${COL_MAIN}
  !insertmacro FlxOnClick $BtnBack OnTermsBack
  !insertmacro FlxText $BtnNext ${ST_CENTER} 718 487 80 26 "Next" $HFontButton ${COL_TEXT} ${COL_ACCENT}
  !insertmacro FlxOnClick $BtnNext OnTermsNext

  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
  ${NSD_FreeBitmap} $BmpA
  ${NSD_FreeBitmap} $BmpB
FunctionEnd

Function TermsLeave
  ${If} $TermsAccept != 1
    ${NSD_SetText} $TermsError "Please accept the Terms and Privacy Policy to continue."
    Abort
  ${EndIf}
FunctionEnd

Function OnTermsNext
  Pop $0
  ${If} $TermsAccept != 1
    ${NSD_SetText} $TermsError "Please accept the Terms and Privacy Policy to continue."
    Return
  ${EndIf}
  ${NSD_SetText} $TermsError ""
  Call GoNext
FunctionEnd

Function OnTermsBack
  Pop $0
  Call GoBack
FunctionEnd

Function OnTermsToggle
  Pop $0
  ${If} $TermsAccept == 1
    StrCpy $TermsAccept 0
    ShowWindow $ChkTermsOn ${SW_HIDE}
    ShowWindow $ChkTermsOff ${SW_SHOW}
  ${Else}
    StrCpy $TermsAccept 1
    ShowWindow $ChkTermsOff ${SW_HIDE}
    ShowWindow $ChkTermsOn ${SW_SHOW}
  ${EndIf}
  ${NSD_SetText} $TermsError ""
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

  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\bg_options.bmp" $BgHandle

  !insertmacro FlxText $R8 ${ST_VCENTER} 60 25 180 24 "FLX CLIENT" $HFontBrand ${COL_TEXT} ${COL_SIDEBAR}
  !insertmacro FlxStep "Welcome" 165 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Terms & Privacy" 199 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Options" 233 $HFontStepBold ${COL_TEXT}
  !insertmacro FlxStep "Install" 267 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxStep "Done" 301 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 26 500 200 18 "Setup ${VERSION}" $HFontTiny ${COL_DIM} ${COL_SIDEBAR}

  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 114 480 40 "Install options" $HFontTitle ${COL_TEXT} ${COL_MAIN}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 164 470 18 "I N S T A L L   F O L D E R" $HFontSmall ${COL_SMALL} ${COL_MAIN}

  ; Borderless single-line edit inside the rounded field painted into bg_options.
  nsDialogs::CreateControl EDIT 0x50010080 0 348 201 360 22 "$InstallPath"
  Pop $PathEdit
  SendMessage $PathEdit ${WM_SETFONT} $HFontBody 1
  SetCtlColors $PathEdit ${COL_LINK} ${COL_FIELD}
  GetFunctionAddress $R9 OnPathChange
  nsDialogs::OnChange $PathEdit $R9

  !insertmacro FlxText $BtnBrowse ${ST_CENTER} 744 197 56 28 "Browse" $HFontButton ${COL_TEXT} ${COL_DARK_BTN}
  !insertmacro FlxOnClick $BtnBrowse OnOptionsBrowse

  StrCpy $BmpA 0
  StrCpy $BmpB 0
  StrCpy $BmpC 0
  StrCpy $BmpD 0
  ${NSD_CreateBitmap} 332 254 18 18 ""
  Pop $ChkDesktopOff
  ${NSD_SetBitmap} $ChkDesktopOff "$PLUGINSDIR\chk_off.bmp" $BmpA
  ${NSD_CreateBitmap} 332 254 18 18 ""
  Pop $ChkDesktopOn
  ${NSD_SetBitmap} $ChkDesktopOn "$PLUGINSDIR\chk_on.bmp" $BmpB
  ${If} $DesktopShortcut == 1
    ShowWindow $ChkDesktopOff ${SW_HIDE}
  ${Else}
    ShowWindow $ChkDesktopOn ${SW_HIDE}
  ${EndIf}
  !insertmacro FlxText $R8 ${ST_VCENTER} 358 252 340 22 "Create a Desktop shortcut" $HFontBody ${COL_CHK_TEXT} ${COL_MAIN}
  !insertmacro FlxOnClick $R8 OnDesktopToggle
  !insertmacro FlxOnClick $ChkDesktopOff OnDesktopToggle
  !insertmacro FlxOnClick $ChkDesktopOn OnDesktopToggle

  ${NSD_CreateBitmap} 332 292 18 18 ""
  Pop $ChkStartOff
  ${NSD_SetBitmap} $ChkStartOff "$PLUGINSDIR\chk_off.bmp" $BmpC
  ${NSD_CreateBitmap} 332 292 18 18 ""
  Pop $ChkStartOn
  ${NSD_SetBitmap} $ChkStartOn "$PLUGINSDIR\chk_on.bmp" $BmpD
  ${If} $StartMenuShortcut == 1
    ShowWindow $ChkStartOff ${SW_HIDE}
  ${Else}
    ShowWindow $ChkStartOn ${SW_HIDE}
  ${EndIf}
  !insertmacro FlxText $R8 ${ST_VCENTER} 358 290 340 22 "Create a Start Menu shortcut" $HFontBody ${COL_CHK_TEXT} ${COL_MAIN}
  !insertmacro FlxOnClick $R8 OnStartToggle
  !insertmacro FlxOnClick $ChkStartOff OnStartToggle
  !insertmacro FlxOnClick $ChkStartOn OnStartToggle

  !insertmacro FlxText $PathError ${ST_TOPLEFT} 332 330 470 18 "" $HFontSmall ${COL_ERROR} ${COL_MAIN}

  !insertmacro FlxText $BtnBack ${ST_VCENTER} 332 488 60 24 "Back" $HFontBody ${COL_BACK} ${COL_MAIN}
  !insertmacro FlxOnClick $BtnBack OnOptionsBack
  !insertmacro FlxText $BtnInstall ${ST_CENTER} 718 487 80 26 "Install" $HFontButton ${COL_TEXT} ${COL_ACCENT}
  !insertmacro FlxOnClick $BtnInstall OnOptionsInstall

  ${NSD_SetFocus} $PathEdit
  nsDialogs::Show
  ${NSD_FreeBitmap} $BgHandle
  ${NSD_FreeBitmap} $BmpA
  ${NSD_FreeBitmap} $BmpB
  ${NSD_FreeBitmap} $BmpC
  ${NSD_FreeBitmap} $BmpD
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
    ${NSD_SetText} $PathError ""
  ${EndIf}
FunctionEnd

Function OptionsLeave
  ${NSD_GetText} $PathEdit $0
  ${If} $0 == ""
    ${NSD_SetText} $PathError "Choose an install folder."
    Abort
  ${EndIf}
  StrCpy $InstallPath "$0"
  StrCpy $INSTDIR "$0"
  ${NSD_SetText} $PathError ""
FunctionEnd

Function OnDesktopToggle
  Pop $0
  ${If} $DesktopShortcut == 1
    StrCpy $DesktopShortcut 0
    ShowWindow $ChkDesktopOn ${SW_HIDE}
    ShowWindow $ChkDesktopOff ${SW_SHOW}
  ${Else}
    StrCpy $DesktopShortcut 1
    ShowWindow $ChkDesktopOff ${SW_HIDE}
    ShowWindow $ChkDesktopOn ${SW_SHOW}
  ${EndIf}
FunctionEnd

Function OnStartToggle
  Pop $0
  ${If} $StartMenuShortcut == 1
    StrCpy $StartMenuShortcut 0
    ShowWindow $ChkStartOn ${SW_HIDE}
    ShowWindow $ChkStartOff ${SW_SHOW}
  ${Else}
    StrCpy $StartMenuShortcut 1
    ShowWindow $ChkStartOff ${SW_HIDE}
    ShowWindow $ChkStartOn ${SW_SHOW}
  ${EndIf}
FunctionEnd

; ---------------------------------------------------------------------------
; Page: Installing (work runs from a short timer so the UI paints between steps)
; ---------------------------------------------------------------------------
Function InstallPage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\bg_install.bmp" $BgHandle

  !insertmacro FlxText $R8 ${ST_VCENTER} 60 25 180 24 "FLX CLIENT" $HFontBrand ${COL_TEXT} ${COL_SIDEBAR}
  !insertmacro FlxStep "Welcome" 165 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Terms & Privacy" 199 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Options" 233 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Install" 267 $HFontStepBold ${COL_TEXT}
  !insertmacro FlxStep "Done" 301 $HFontStep ${COL_STEP_PENDING}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 26 500 200 18 "Setup ${VERSION}" $HFontTiny ${COL_DIM} ${COL_SIDEBAR}

  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 192 500 40 "Installing FLX CLIENT" $HFontTitle ${COL_TEXT} ${COL_MAIN}

  ; Native, unthemed progress bar so the green fill colour is respected.
  nsDialogs::CreateControl "msctls_progress32" 0x54000001 0 332 258 450 6 ""
  Pop $ProgressBar
  System::Call 'uxtheme::SetWindowTheme(p $ProgressBar, w "", w "")'
  SendMessage $ProgressBar 0x0409 0 0x65DF3C
  SendMessage $ProgressBar 0x0401 0 0x1E2B24
  SendMessage $ProgressBar 0x0406 0 100
  SendMessage $ProgressBar 0x0402 0 0

  !insertmacro FlxText $StatusLabel ${ST_TOPLEFT} 332 272 450 20 "Preparing..." $HFontSmall ${COL_STATUS} ${COL_MAIN}

  !insertmacro FlxText $BtnCancel ${ST_CENTER} 722 487 76 26 "Cancel" $HFontButton ${COL_TEXT} ${COL_DARK_BTN}
  !insertmacro FlxOnClick $BtnCancel OnInstallCancel

  StrCpy $InstallStage 0
  StrCpy $InstallPercent 0
  StrCpy $InstallStatus "Preparing..."
  StrCpy $InstallCancel 0
  StrCpy $InstallDone 0
  ${NSD_CreateTimer} InstallTick 90

  nsDialogs::Show
  ${NSD_KillTimer} InstallTick
  ${NSD_FreeBitmap} $BgHandle
FunctionEnd

Function PaintInstallProgress
  ${NSD_SetText} $StatusLabel "$InstallStatus"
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
; ---------------------------------------------------------------------------
Function DonePage
  Call HideWizardControls
  nsDialogs::Create 1018
  Pop $Dialog
  ${If} $Dialog == error
    Abort
  ${EndIf}
  Call SizeWizard

  StrCpy $BgHandle 0
  ${NSD_CreateBitmap} 0 0 ${UI_W} ${UI_H} ""
  Pop $BgCtl
  ${NSD_SetBitmap} $BgCtl "$PLUGINSDIR\bg_done.bmp" $BgHandle

  !insertmacro FlxText $R8 ${ST_VCENTER} 60 25 180 24 "FLX CLIENT" $HFontBrand ${COL_TEXT} ${COL_SIDEBAR}
  !insertmacro FlxStep "Welcome" 165 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Terms & Privacy" 199 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Options" 233 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Install" 267 $HFontStep ${COL_STEP_DONE}
  !insertmacro FlxStep "Done" 301 $HFontStepBold ${COL_TEXT}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 26 500 200 18 "Setup ${VERSION}" $HFontTiny ${COL_DIM} ${COL_SIDEBAR}

  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 212 400 40 "All set!" $HFontTitle ${COL_TEXT} ${COL_MAIN}
  !insertmacro FlxText $R8 ${ST_TOPLEFT} 332 258 450 24 "FLX CLIENT is installed and ready." $HFontBody ${COL_MUTED} ${COL_MAIN}
  !insertmacro FlxText $BtnLaunch ${ST_CENTER} 342 309 192 28 "Launch FLX CLIENT" $HFontButton ${COL_TEXT} ${COL_ACCENT}
  !insertmacro FlxOnClick $BtnLaunch OnDoneLaunch
  !insertmacro FlxText $BtnClose ${ST_CENTER} 722 487 76 26 "Close" $HFontButton ${COL_TEXT} ${COL_DARK_BTN}
  !insertmacro FlxOnClick $BtnClose OnDoneClose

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
  File /oname=$PLUGINSDIR\chk_on.bmp "${UI_DIR}/chk_on.bmp"
  File /oname=$PLUGINSDIR\chk_off.bmp "${UI_DIR}/chk_off.bmp"

  CreateFont $HFontTitle "Segoe UI" 22 700
  CreateFont $HFontBody "Segoe UI" 10 400
  CreateFont $HFontSmall "Segoe UI" 9 400
  CreateFont $HFontTiny "Segoe UI" 8 400
  CreateFont $HFontBrand "Segoe UI" 11 700
  CreateFont $HFontStep "Segoe UI" 10 400
  CreateFont $HFontStepBold "Segoe UI" 10 600
  CreateFont $HFontButton "Segoe UI" 10 600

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
