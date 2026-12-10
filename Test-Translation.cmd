@echo off
setlocal
powershell.exe -NoLogo -NoProfile -ExecutionPolicy Bypass -File "%~dp0Test-Translation.ps1"
set "koto_exit=%ERRORLEVEL%"
pause
exit /b %koto_exit%
