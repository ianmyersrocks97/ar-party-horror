@echo off
setlocal
powershell.exe -NoLogo -NoProfile -File "%~dp0tools\restart-haunt-preview.ps1" %*
set "HAUNT_RESTART_RESULT=%ERRORLEVEL%"
pause
exit /b %HAUNT_RESTART_RESULT%
