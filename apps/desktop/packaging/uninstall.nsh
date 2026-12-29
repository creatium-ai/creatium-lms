!macro customInstall
  ; Leave only the basename as data, never as a command or a destination.
  FileOpen $0 "$INSTDIR\lms-install.txt" w
  FileWriteUTF16LE $0 "$EXEFILE"
  FileClose $0
  ; The browser can send setup before the installed app has run once.
  WriteRegStr HKCU "Software\Classes\yourlms" "" "URL:Your LMS Test"
  WriteRegStr HKCU "Software\Classes\yourlms" "URL Protocol" ""
  WriteRegStr HKCU "Software\Classes\yourlms\shell\open\command" "" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
!macroend

!macro removeCompanyLinks folder
  FindFirst $0 $1 "${folder}\* (Your LMS Test).lnk"
  ${While} $1 != ""
    ShellLink::GetShortCutTarget "${folder}\$1"
    Pop $2
    ${If} $2 == "$INSTDIR\${APP_EXECUTABLE_FILENAME}"
      Delete "${folder}\$1"
    ${EndIf}
    FindNext $0 $1
  ${EndWhile}
  FindClose $0
!macroend

!macro customUnInstall
  ${IfNot} ${isUpdated}
    !insertmacro removeCompanyLinks "$DESKTOP"
    !insertmacro removeCompanyLinks "$SMPROGRAMS"
    ReadRegStr $0 HKCU "Software\Classes\yourlms\shell\open\command" ""
    ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
      DeleteRegKey HKCU "Software\Classes\yourlms"
    ${EndIf}
  ${EndIf}
  ${IfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Also remove sign-in data and settings for Your LMS Test on this computer?" IDNO keepProfile
    RMDir /r "$APPDATA\Your LMS Test"
    keepProfile:
  ${EndIf}
!macroend
