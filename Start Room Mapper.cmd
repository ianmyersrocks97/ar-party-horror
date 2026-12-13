@echo off
cd /d "%~dp0host"
node run-room-mapper.mjs
if errorlevel 1 pause
