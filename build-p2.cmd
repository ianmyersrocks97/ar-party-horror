@echo off
rem HAUNT P2 native dev APK (Phase 0/1 diagnostics). Output: builds\haunt-p2-v<ver>-<sha>.apk
cd /d "%~dp0"
"C:\Users\ianmy\Unity\Hub\Editor\2022.3.62f3\Editor\Unity.exe" -batchmode -quit -projectPath "%~dp0phone" -buildTarget Android -executeMethod HorrorApkBuild.BuildP2 -logFile "%~dp0builds\build-p2.log"
echo exit=%errorlevel%  (log: builds\build-p2.log, grep P2_BUILD_)
