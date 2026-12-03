' Windowless launcher for tunnel-watchdog.ps1 (TJ-Tunnel-Watchdog, every 3 min).
' wscript is a GUI host, so no console window flashes on the IRS desktop.
Option Explicit
Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\TJ_STAGE29\worker\tunnel-watchdog.ps1""", 0, False
