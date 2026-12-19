@echo off
setlocal
rem HAUNT P3 native URP 14.0.12 + Markerless Spatial v2 dev APK pipeline.
rem Prerequisites: active Unity 2022.3.62f3 Personal/Pro license in Unity Hub.
rem Step 1: Import URP 14.0.12 & wire HauntP3_URPAsset + ARBackgroundRendererFeature + BodycamDarknessFeature
rem Step 2: Run NUnit EditMode spatial/math/confidence tests
rem Step 3: Build Android arm64 IL2CPP APK (builds\haunt-p3-v<ver>-<sha>.apk)

cd /d "%~dp0"
if not exist "builds" mkdir "builds"
if not defined UNITY_EXE set "UNITY_EXE=%USERPROFILE%\Unity\Hub\Editor\2022.3.62f3\Editor\Unity.exe"

if not exist "%UNITY_EXE%" (
  echo [ERROR] Unity 2022.3.62f3 not found at "%UNITY_EXE%"
  exit /b 2
)

echo [1/3] Running UrpP3AssetSetup.EnsureP3UrpAssets...
"%UNITY_EXE%" -batchmode -nographics -quit -projectPath "%~dp0phone" -buildTarget Android -executeMethod ARPartyHorror.Editor.UrpP3AssetSetup.EnsureP3UrpAssets -logFile "%~dp0builds\urp-setup.log"
if errorlevel 1 (
  echo [ERROR] URP setup failed (exit %errorlevel%). Check builds\urp-setup.log (ensure Unity Hub license is active).
  exit /b %errorlevel%
)

echo [2/3] Running EditMode NUnit tests...
"%UNITY_EXE%" -batchmode -nographics -projectPath "%~dp0phone" -runTests -testPlatform EditMode -testResults "%~dp0builds\editmode-results.xml" -logFile "%~dp0builds\editmode-tests.log"
if errorlevel 1 (
  echo [ERROR] EditMode tests failed (exit %errorlevel%). Check builds\editmode-results.xml and builds\editmode-tests.log.
  exit /b %errorlevel%
)

echo [3/3] Building Android P3 APK via HorrorApkBuild.BuildP3...
"%UNITY_EXE%" -batchmode -quit -projectPath "%~dp0phone" -buildTarget Android -executeMethod HorrorApkBuild.BuildP3 -logFile "%~dp0builds\build-p3.log"
set "BUILD_EXIT=%errorlevel%"
echo exit=%BUILD_EXIT% (log: builds\build-p3.log, grep P3_BUILD_)
exit /b %BUILD_EXIT%
