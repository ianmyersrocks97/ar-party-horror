@echo off
setlocal
set "HAUNT_CHECK_ROOT=%~dp0"
if not exist "%HAUNT_CHECK_ROOT%gameplay-dev\minotaur-scene\server.cjs" set "HAUNT_CHECK_ROOT=D:\AR-Party-Horror"
node "%~dp0tools\haunt-dev.cjs" doctor --root "%HAUNT_CHECK_ROOT%" %*
