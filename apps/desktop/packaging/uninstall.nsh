!macro customUnInstall
  ${IfNot} ${Silent}
  ${AndIfNot} ${isUpdated}
    MessageBox MB_YESNO|MB_DEFBUTTON2|MB_ICONQUESTION "Also remove sign-in data and settings for ${PRODUCT_NAME} on this computer?" IDNO keepProfile
    RMDir /r "$APPDATA\${PRODUCT_NAME}"
    keepProfile:
  ${EndIf}
!macroend
