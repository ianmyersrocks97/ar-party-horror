@echo off
cd /d D:\AR-Party-Horror\gameplay-dev\minotaur
set HOST=192.168.0.7
set PORT=3220
set HAUNT_ROOM=minotaur-room-a
set HAUNT_SEED=1
echo Phones on your Wi-Fi: open http://192.168.0.7:3220/
node server.js
pause
