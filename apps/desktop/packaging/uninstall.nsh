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

!macro customUnInstall
  ${IfNot} ${isUpdated}
    InitPluginsDir
    File "/oname=$PLUGINSDIR\remove-shortcuts.ps1" "${BUILD_RESOURCES_DIR}\remove-shortcuts.ps1"
    nsExec::Exec '"$SYSDIR\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -NonInteractive -ExecutionPolicy RemoteSigned -File "$PLUGINSDIR\remove-shortcuts.ps1" "$INSTDIR\${APP_EXECUTABLE_FILENAME}" "$DESKTOP" "$SMPROGRAMS"'
    Pop $0
    ReadRegStr $0 HKCU "Software\Classes\yourlms\shell\open\command" ""
    ${If} $0 == '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" "%1"'
      DeleteRegKey HKCU "Software\Classes\yourlms"
    ${EndIf}
  ${EndIf}
  ; A one-click uninstaller is always silent here, so only /S itself means "do not ask".
  ClearErrors
  ${GetParameters} $R0
  ${GetOptions} $R0 "/S" $R1
  ${If} ${Errors}
  ${AndIfNot} ${isUpdated}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Also remove sign-in data and settings for Your LMS Test on this computer?" IDNO keepProfile
    RMDir /r "$APPDATA\Your LMS Test"
    keepProfile:
  ${EndIf}
!macroend
