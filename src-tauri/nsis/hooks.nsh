; Included by Tauri's installer template (bundle.windows.nsis.installerHooks), after
; MUI2 and before the pages.
;
; The installer is per user and unelevated, so a folder such as one under Program Files
; cannot be written to, and NSIS would only say "Error opening file for writing". The
; folder is checked when the folder page is left. Silent and passive runs, which include
; updates, never show that page and so are not checked.

; The same macro as in MUI2's Pages\Directory.nsh, with a leave function added. The
; template only sets a PRE function on this page.
!macroundef MUI_PAGE_DIRECTORY
!macro MUI_PAGE_DIRECTORY
  !verbose push
  !verbose ${MUI_VERBOSE}

  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE CheckInstallFolder
  !insertmacro MUI_PAGE_INIT
  !insertmacro MUI_PAGEDECLARATION_DIRECTORY

  !verbose pop
!macroend

; Sets the error flag when $R0 is neither a folder nor a file. The second test is for a
; drive root, the first for a folder whose contents may not be listed.
!macro SetErrorIfMissing
  ClearErrors
  ${IfNot} ${FileExists} "$R0"
  ${AndIfNot} ${FileExists} "$R0\*.*"
    SetErrors
  ${EndIf}
!macroend

; Creates the folder and a file in it, because Windows grants those two rights
; separately, then removes what it created. Staying on the page is done with Abort.
Function CheckInstallFolder
  Push $R0 ; the folder being walked
  Push $R1 ; the closest folder that was already there
  Push $R2 ; the test file
  Push $R3 ; "1" when the folder can be written to
  Push $R4 ; $INSTDIR without trailing backslashes

  StrCpy $R4 $INSTDIR
  ${Do}
    StrCpy $R2 $R4 1 -1
    ${If} $R2 != "\"
      ${ExitDo}
    ${EndIf}
    StrCpy $R4 $R4 -1
  ${Loop}
  StrCpy $R0 $R4

  ${Do}
    !insertmacro SetErrorIfMissing
    ${IfNot} ${Errors}
      ${ExitDo}
    ${EndIf}
    ${GetParent} $R0 $R2
    ${If} $R2 == ""
      ${ExitDo}
    ${EndIf}
    StrCpy $R0 $R2
  ${Loop}
  StrCpy $R1 $R0

  StrCpy $R3 0
  CreateDirectory $R4
  ; The trailing backslash keeps a drive root from meaning the drive's current folder.
  GetTempFileName $R2 "$R4\"
  ; Opened again because a returned name alone does not prove the file was made.
  ClearErrors
  FileOpen $R0 $R2 a
  ${IfNot} ${Errors}
    FileClose $R0
    Delete $R2
    StrCpy $R3 1
  ${EndIf}

  ; RMDir without /r only removes empty folders, and the walk stops at what was there.
  StrCpy $R0 $R4
  ${DoWhile} $R0 != $R1
    RMDir $R0
    ${GetParent} $R0 $R0
  ${Loop}

  ${If} $R3 != 1
    MessageBox MB_OK|MB_ICONEXCLAMATION "$(^Name) can't be installed in this folder because Windows does not allow writing to it:$\r$\n$\r$\n$INSTDIR$\r$\n$\r$\nChoose another folder, for example one outside Program Files."
    Pop $R4
    Pop $R3
    Pop $R2
    Pop $R1
    Pop $R0
    Abort
  ${EndIf}

  Pop $R4
  Pop $R3
  Pop $R2
  Pop $R1
  Pop $R0
FunctionEnd
