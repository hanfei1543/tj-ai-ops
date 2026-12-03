@echo off
rem ===========================================================================
rem TJ bridge + reverse-SSH autostart  --  double-click this file ONCE.
rem If Windows shows a UAC prompt, click Yes.
rem It installs two hidden scheduled tasks and starts the supervisor now.
rem Nothing under C:\irs is changed; the running bridge is not restarted.
rem ===========================================================================
setlocal
net session >nul 2>&1
if errorlevel 1 (
  powershell -NoProfile -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-tj-autostart.ps1"
echo.
pause
endlocal
