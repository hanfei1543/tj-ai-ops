' Windowless launcher for the IRS bridge/SSH tunnel supervisor.
' Started by Task Scheduler via wscript.exe (GUI host => no console window at all).
' Run by: TJ-Tunnel-Supervisor (ONLOGON) and TJ-Tunnel-Watchdog (every 3 min).
Option Explicit
Dim shell
Set shell = CreateObject("WScript.Shell")
shell.Run "powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File ""C:\TJ_STAGE29\worker\tunnel-supervisor.ps1""", 0, False
