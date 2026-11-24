@echo off
rem HAUNT P2 native Phase 1 host (Socket.IO). Phones on the same Wi-Fi enter http://<this PC LAN IP>:3000 in Haunt P2.
cd /d "%~dp0host"
if not exist dist\server.js call npx tsc -p .
set HOST=0.0.0.0
set PORT=3000
node dist\server.js
pause
