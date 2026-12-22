@echo off
rem Unified HAUNT host: all 34 haunts. Phones on the same Wi-Fi find it on their own.
rem Port 3100 because WSL holds 3000 on localhost.
cd /d "%~dp0host" || exit /b 1
set HOST=0.0.0.0
set PORT=3100
echo TV / PC screen: http://localhost:3100/host
echo Phone app download: http://192.168.0.7:3100/downloads/haunt-p3.apk
node dist\server.js
pause
