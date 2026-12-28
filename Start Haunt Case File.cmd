@echo off
setlocal
cd /d "%~dp0host" || exit /b 1
set "HOST=0.0.0.0"
set "PORT=3100"
set "HAUNT_INVESTIGATION=werewolf"
if /i "%~1"=="scarecrow" set "HAUNT_INVESTIGATION=scarecrow"
echo HAUNT Case File - %HAUNT_INVESTIGATION%
echo PC console: http://localhost:3100/host
echo Open CASE FILE during the first break. SHOP remains available.
node dist\server.js
pause
