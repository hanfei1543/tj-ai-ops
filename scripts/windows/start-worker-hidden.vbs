' Windowless launcher: starts worker self-heal loop with no console window.
' Run by Task Scheduler via wscript.exe (GUI host, no console).
Option Explicit
Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\irs\start-worker.ps1""", 0, False
