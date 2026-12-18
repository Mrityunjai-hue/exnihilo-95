; ExNihilo 95 — NSIS Installer & Uninstaller Hooks (Tauri v2)
; Ensures running instances close cleanly and exposes a Start Menu Uninstaller shortcut.

!macro NSIS_HOOK_PREINSTALL
  ; Close any running instance before upgrading/reinstalling so binaries are never locked
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "exnihilo-95.exe"'
  Pop $0
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "ExNihilo 95.exe"'
  Pop $0
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Expose an explicit Uninstaller entry inside the Start Menu folder alongside Windows Apps & Features
  CreateDirectory "$SMPROGRAMS\ExNihilo 95"
  CreateShortCut "$SMPROGRAMS\ExNihilo 95\Uninstall ExNihilo 95.lnk" "$INSTDIR\uninstall.exe"
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  ; Close any running instance before removing files
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "exnihilo-95.exe"'
  Pop $0
  nsExec::Exec '"$SYSDIR\taskkill.exe" /F /IM "ExNihilo 95.exe"'
  Pop $0
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  ; Remove explicit Start Menu Uninstaller shortcut, empty folder, and custom deep-link protocol key
  Delete "$SMPROGRAMS\ExNihilo 95\Uninstall ExNihilo 95.lnk"
  RMDir "$SMPROGRAMS\ExNihilo 95"
  DeleteRegKey HKCU "Software\Classes\exnihilo"
!macroend
