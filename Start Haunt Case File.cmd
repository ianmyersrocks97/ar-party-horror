@echo off
setlocal
cd /d "%~dp0host" || exit /b 1
set "HOST=0.0.0.0"
set "PORT=3100"
set "HAUNT_CASE_FILE=1"
if not defined HAUNT_GORE set "HAUNT_GORE=1"
if not defined HAUNT_TV set "HAUNT_TV=1"
if not defined HAUNT_SWARM set "HAUNT_SWARM=1"
if not defined HAUNT_DIRECTOR set "HAUNT_DIRECTOR=1"
if not defined HAUNT_GENERATE set "HAUNT_GENERATE=1"
if not defined HAUNT_ECHOES set "HAUNT_ECHOES=1"
if not "%~2"=="" set "HAUNT_ECHO_ID=%~2"
if "%HAUNT_DIRECTOR%"=="1" if not defined HAUNT_DIRECTOR_MODEL if not defined HAUNT_DIRECTOR_PORT if exist "%LOCALAPPDATA%\Programs\Ollama\ollama.exe" if exist "%LOCALAPPDATA%\Haunt\director-models\manifests\registry.ollama.ai\library\qwen3\1.7b" (
  set "HAUNT_DIRECTOR_MODEL=qwen3:1.7b"
  set "HAUNT_DIRECTOR_PORT=11447"
  set "HAUNT_DIRECTOR_MODELS=%LOCALAPPDATA%\Haunt\director-models"
  set "HAUNT_DIRECTOR_OLLAMA=%LOCALAPPDATA%\Programs\Ollama\ollama.exe"
)
if /i "%HAUNT_DIRECTOR_MODEL%"=="off" set "HAUNT_DIRECTOR_MODEL="
if not defined HAUNT_MOTIONBRICKS_ROOT if exist "%LOCALAPPDATA%\Haunt\motionbricks\.venv\Scripts\python.exe" if exist "%LOCALAPPDATA%\Haunt\motionbricks\motionbricks\assets\onnx\soma\mmm_v6_soma_fp16.onnx" set "HAUNT_MOTIONBRICKS_ROOT=%LOCALAPPDATA%\Haunt\motionbricks"
if not defined HAUNT_MOTIONBRICKS (
  set "HAUNT_MOTIONBRICKS=1"
  if not defined HAUNT_REQUIRE_CUDA set "HAUNT_REQUIRE_CUDA=1"
)
set "HAUNT_INVESTIGATION=werewolf"
if not "%~1"=="" set "HAUNT_INVESTIGATION=%~1"
echo HAUNT Case File
echo PC console: http://localhost:3100/host
if "%HAUNT_DIRECTOR%"=="1" echo Director enabled. Wait for phones and puzzle in PREP. Starting early uses the authored case.
if "%HAUNT_TV%"=="1" echo Optional TV setup after scanning the room: http://localhost:3100/tv
echo Open SHOP during a break, then choose 3D SHOP on aligned phones.
if "%HAUNT_TV%%HAUNT_SWARM%"=="11" echo Watch the TV through an aligned phone when each round begins.
node dist\server.js
pause
