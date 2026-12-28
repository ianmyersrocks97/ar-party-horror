@echo off
setlocal
cd /d "%~dp0host" || exit /b 1
set "HOST=0.0.0.0"
set "PORT=3100"
if not defined HAUNT_TV set "HAUNT_TV=1"
if not defined HAUNT_MOTIONBRICKS (
  set "HAUNT_MOTIONBRICKS=1"
  if not defined HAUNT_REQUIRE_CUDA set "HAUNT_REQUIRE_CUDA=1"
)
set "HAUNT_INVESTIGATION=werewolf"
if /i "%~1"=="scarecrow" set "HAUNT_INVESTIGATION=scarecrow"
echo HAUNT Case File - %HAUNT_INVESTIGATION%
echo PC console: http://localhost:3100/host
if "%HAUNT_TV%"=="1" echo Optional TV setup after scanning the room: http://localhost:3100/tv
echo Open CASE FILE during the first break. SHOP remains available.
node dist\server.js
pause
