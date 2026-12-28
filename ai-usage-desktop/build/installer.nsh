; Start with Windows, hidden in the tray. Same value name and command that main.js uses.
!macro customInstall
  ${ifNot} ${FileExists} "$APPDATA\${PRODUCT_NAME}\autostart-off"
  ${andIfNot} ${FileExists} "$APPDATA\Wedgetail\autostart-off" ; earlier names of the app
  ${andIfNot} ${FileExists} "$APPDATA\AI Usage Meter\autostart-off"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter"
    Delete "$APPDATA\${PRODUCT_NAME}\autostart-off"
  ${endIf}
!macroend
