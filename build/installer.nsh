; Close any running copy first, including version 1 started from an unzipped folder.
; Not with /T: that would also close every app the user opened from the web.
!macro customInit
  nsExec::Exec 'taskkill /F /IM WEBHEAD.exe'
  Pop $0
!macroend

; Leave nothing behind: stop it, and take it out of the programs that start with Windows.
!macro customUnInit
  nsExec::Exec 'taskkill /F /IM WEBHEAD.exe'
  Pop $0
!macroend
!macro customUnInstall
  ${ifNot} ${isUpdated}
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "app.webhead.desktop"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "electron.app.WEBHEAD"
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run" "app.webhead.desktop"
  ${endIf}
!macroend
