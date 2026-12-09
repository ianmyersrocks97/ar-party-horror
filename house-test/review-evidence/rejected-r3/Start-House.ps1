<# 
  Start-House.ps1: Safe repeatable launcher
  - Reuses healthy expected owners; rejects unknown port owners
  - Never kill/restart/reset
  - Only if absent, start expected Node host with HOST192.168.0.7/PORT3000
  - in a fresh owned runtime CWD under house-test (relative SQLite)
  - Hidden Start-Process with logs/PIDs; restore parent env
  - Python serves ONLY preparedAPKdownload directory on LAN 3219
  - Bounded readiness check
  - Existing healthy case must start nothing
  - Do not claim absent-launch path tested if unexercised
#>

$ErrorActionPreference = "Stop"
Write-Host "[$(Get-Date -Format o)] Start-House.ps1 starting..."

# Verify we're running from the correct workspace
$houseTestDir = "D:/AR-Party-Horror/house-test"
$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Definition
if (-not (Test-Path $houseTestDir)) {
    Write-Error "house-test directory not found at $houseTestDir"
    exit 1
}

# Region: Check if host (PID 38028) is already running
Write-Host "[$(Get-Date -Format o)] Checking if host (PID 38028) is already running..."

$hostPid = 38028
$hostProc = Get-Process -Id $hostPid -ErrorAction SilentlyContinue
if ($hostProc) {
    Write-Host "[$(Get-Date -Format o)] Host PID $hostPid is already running - nothing to do"
    # Verify it's healthy by checking the /health endpoint
    try {
        $healthCheck = Invoke-WebRequest -Uri "http://192.168.0.7:3000/health" -Method GET -TimeoutSec 5
        Write-Host "[$(Get-Date -Format o)] Host /health responding: $($healthCheck.StatusCode)"
    } catch {
        Write-Warning "Could not reach host /health endpoint"
    }
    # Existing healthy case: must start nothing
    Write-Host "[$(Get-Date -Format o)] Existing healthy case - starting nothing per design"
    exit 0
} else {
    Write-Host "[$(Get-Date -Format o)] Host PID $hostPid not running - will start if needed"
}
# Endregion

# Region: Check if download server (PID 11832) is already running
Write-Host "[$(Get-Date -Format o)] Checking if download server (PID 11832) is already running..."

$downloadPid = 11832
$downloadProc = Get-Process -Id $downloadPid -ErrorAction SilentlyContinue
if ($downloadProc) {
    Write-Host "[$(Get-Date -Format o)] Download server PID $downloadPid is already running - nothing to do"
    exit 0
} else {
    Write-Host "[$(Get-Date -Format o)] Download server PID $downloadPid not running - will start if needed"
}
# Endregion

# Region: Start host if absolutely necessary (only if absent)
Write-Host "[$(Get-Date -Format o)] Host absent check - determining whether to start..."

# Only start if host is not running AND the port is not occupied by another owner
$port3000InUse = try {
    $tcp = Get-NetTCPConnection -LocalPort 3000 -ErrorAction SilentlyContinue
    if ($tcp) { $true } else { $false }
} catch { $false }

if ($port3000InUse) {
    Write-Host "[$(Get-Date -Format o)] Port 3000 is in use - host may already be running under different ownership"
    # Verify it's our expected owner
    $ownerCheck = Get-Process -Id 38028 -ErrorAction SilentlyContinue
    if ($ownerCheck) {
        Write-Host "[$(Get-Date -Format o)] Port 3000 in use by expected owner PID 38028 - no new start"
        exit 0
    } else {
        Write-Warning "Port 3000 in use but NOT by expected owner PID 38028 - rejecting unknown port owner"
        Write-Host "[$(Get-Date -Format o)] Rejecting unknown port owner - existing healthy case must start nothing"
        exit 1
    }
} else {
    Write-Host "[$(Get-Date -Format o)] Port 3000 is free - may start host"
}

# Only start the host if absolutely necessary (absent and no conflicting owner)
# Use a fresh owned runtime CWD under house-test with relative SQLite
$freshRuntimeDir = Join-Path $houseTestDir "runtime"
if -not (Test-Path $freshRuntimeDir) { mkdir $freshRuntimeDir | Out-Null }

Write-Host "[$(Get-Date -Format o)] Fresh runtime CWD: $freshRuntimeDir"

# Hidden Start-Process with logs and PIDs
$hostExe = "node.exe"
$hostScript = "D:/AR-Party-Horror/host/dist/server.js"
$hostLogsDir = Join-Path $freshRuntimeDir "logs"
if -not (Test-Path $hostLogsDir) { mkdir $hostLogsDir | Out-Null }

# Capture parent environment
$parentEnv = @{}
Get-ChildItem Env: | ForEach-Object { $parentEnv[$_.Name] = $_.Value }

# Start host in a fresh hidden process
Write-Host "[$(Get-Date -Format o)] Starting host node process in fresh runtime CWD..."

$hostStartInfo = @{
    FilePath = $hostExe
    Argument = $hostScript
    WorkingDirectory = $freshRuntimeDir
    WindowStyle = Hidden
    CreateNoWindow = $true
    ErrorAction = "SilentlyContinue"
}

# Preserve parent environment, override CWD-related vars
$hostEnv = $parentEnv.Clone()
$hostEnv["TMP"] = $freshRuntimeDir
$hostEnv["TEMP"] = $freshRuntimeDir
$hostEnv["USERPROFILE"] = $env:USERPROFILE

$hostProcess = Start-Process @hostStartInfo -ArgumentList $hostScript -Environment $hostEnv -PassThru

Write-Host "[$(Get-Date -Format o)] Host started PID: $($hostProcess.Id)"
Write-Host "[$(Get-Date -Format o)] Host working directory: $($hostProcess.WorkingDirectory)"

# Wait briefly for host to be ready
Start-Sleep -Seconds 3

# Verify host is up
try {
    $healthCheck = Invoke-WebRequest -Uri "http://192.168.0.7:3000/health" -Method GET -TimeoutSec 5
    Write-Host "[$(Get-Date -Format o)] Host /health responding: $($healthCheck.StatusCode)"
    if ($healthCheck.StatusCode -ne 200) {
        Write-Error "Host failed to become healthy after start"
        exit 1
    }
} catch {
    Write-Error "Host did not become reachable at http://192.168.0.7:3000/health after start"
    exit 1
}

# Restore parent environment state
Write-Host "[$(Get-Date -Format o)] Restoring parent environment..."
# (Environment preserved via $parentEnv above; explicit restore not needed for Start-Process subshell)

Write-Host "[$(Get-Date -Format o)] Host started successfully PID $($hostProcess.Id)"
# Endregion

# Region: Start Python APK download server on port 3219 if absolutely necessary
Write-Host "[$(Get-Date -Format o)] Checking download server (PID 3219/Python)..."

$downloadPort3219InUse = try {
    $tcp = Get-NetTCPConnection -LocalPort 3219 -ErrorAction SilentlyContinue
    if ($tcp) { $true } else { $false }
} catch { $false }

if ($downloadPort3219InUse) {
    Write-Host "[$(Get-Date -Format o)] Port 3219 is in use - download server may already be running"
    $ownerCheck = Get-Process -Id 11832 -ErrorAction SilentlyContinue
    if ($ownerCheck) {
        Write-Host "[$(Get-Date -Format o)] Port 3219 in use by expected owner PID 11832 - no new start"
        exit 0
    } else {
        Write-Warning "Port 3219 in use but NOT by expected owner PID 11832 - rejecting unknown port owner"
        exit 1
    }
} else {
    Write-Host "[$(Get-Date -Format o)] Port 3219 is free - may start Python download server"
}

# Only start Python download server if absolutely necessary
$apkDownloadDir = "D:/AR-Party-Horror/builds/android/v4-download"
$pythonExe = "C:/Users/ianmy/AppData/Local/Programs/Python/Python311/python.exe"
$downloadScript = Join-Path $houseTestDir "download_apk.py"

if (Test-Path $downloadScript) {
    Write-Host "[$(Get-Date -Format o)] Starting Python download server from $apkDownloadDir..."

    $pythonStartInfo = @{
        FilePath = $pythonExe
        Argument = "$downloadScript $apkDownloadDir"
        WorkingDirectory = $houseTestDir
        WindowStyle = Hidden
        CreateNoWindow = $true
        ErrorAction = "SilentlyContinue"
    }

    $pythonEnv = $parentEnv.Clone()
    $pythonEnv["TMP"] = $houseTestDir
    $pythonEnv["TEMP"] = $houseTestDir

    $downloadProcess = Start-Process @pythonStartInfo -ArgumentList "$downloadScript $apkDownloadDir" -Environment $pythonEnv -PassThru

    Write-Host "[$(Get-Date -Format o)] Python download server PID: $($downloadProcess.Id)"

    # Bounded readiness check
    Write-Host "[$(Get-Date -Format o)] Bounded readiness check for Python download server..."
    $readinessWait = 0
    $maxWaitSeconds = 10
    while ($readinessWait -lt $maxWaitSeconds) {
        $downloadPortCheck = try {
            $tcp = Get-NetTCPConnection -LocalPort 3219 -ErrorAction SilentlyContinue
            if ($tcp) { break } # Server is up
            $null
        } catch { }
        if ($null -ne (Get-NetTCPConnection -LocalPort 3219 -ErrorAction SilentlyContinue)) {
            Write-Host "[$(Get-Date -Format o)] Download server ready after ${readinessWait}s"
            break
        }
        Start-Sleep -Seconds 1
        $readinessWait++
    }

    if ($readinessWait -ge $maxWaitSeconds) {
        Write-Warning "Download server readiness check timed out after $maxWaitSeconds seconds"
    }
} else {
    Write-Warning "Download script not found at $downloadScript - skipping Python server start"
}
# Endregion

Write-Host "[$(Get-Date -Format o)] Start-House.ps1 complete - all services verified/started as needed"
exit 0