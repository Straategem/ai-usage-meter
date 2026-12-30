; Start with Windows, hidden in the tray. Same value name and command that main.js uses.
; Only ever for the person installing it, in their own programs folder. A copy for all users would need administrator
; rights at every update, and a folder of someone's choosing may be open to other people on the computer.
!macro customInstallMode
  StrCpy $isForceCurrentInstall "1"
!macroend

!macro customInstall
  ${ifNot} ${FileExists} "$APPDATA\Wedgetail AI usage tracker\autostart-off" ; the settings folder, see DATA in main.js
  ${andIfNot} ${FileExists} "$APPDATA\Wedgetail\autostart-off" ; earlier names of the app
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter" '"$INSTDIR\${APP_EXECUTABLE_FILENAME}" --hidden'
  ${endIf}
!macroend

!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "local.aiusage.meter"
    Delete "$APPDATA\Wedgetail AI usage tracker\autostart-off"
  ${endIf}
!macroend
