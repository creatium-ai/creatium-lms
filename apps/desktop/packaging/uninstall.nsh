!macro customUnInstall
  ${IfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Also remove sign-in data and settings for Your LMS Test on this computer?" IDNO keepProfile
    RMDir /r "$APPDATA\Your LMS Test"
    keepProfile:
  ${EndIf}
!macroend
