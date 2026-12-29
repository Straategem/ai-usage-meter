; Start with Windows, hidden in the tray. Same value name and command that main.js uses.
!macro customInstall
  ${ifNot} ${FileExists} "$APPDATA\Wedgetail AI usage tracker\autostart-off" ; the settings folder, see DATA in main.js
  ${andIfNot} ${FileExists} "$APPDATA\Wedgetail\autostart-off" ; earlier names of the app
  ${andIfNot} ${FileExists} "$APPDATA\AI Usage Meter\autostart-off"
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter"
    Delete "$APPDATA\Wedgetail AI usage tracker\autostart-off"
  ${endIf}
!macroend
