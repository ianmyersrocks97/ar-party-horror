<# 
  Start-House.ps1: Safe repeatable launcher
  - Validates BOTH service owners before starting anything; never early-success after only host
  - Healthy expected service -> reuse; unknown/wrong/unhealthy owner -> fail without kill/restart
  - Truly absent service may start using PS5.1-supported Start-Process args only
  - Hidden window, explicit binary/args/CWD/stdout/stderr logs, returned PIDs
  - Host HOST=192.168.0.7 PORT=3000 temporarily inherited then restore exact parent env in finally
  - Fresh unique owned runtime dir for genuinely absent host to protect relative SQLite; never fixed/reused DB folder
  - Python actual -m http.server 3219 --bind 192.168.0.7 --directory preparedAPKONLY (no nonexistent helper)
  - Bounded readiness and nonzero on failure
  - Current original PID 38028(host)/11832(download) MUST remain healthy unchanged; don't kill/reset/stop them
  - Optional -LanAddress/-HostPort/-DownloadPort parameters make isolated lifecycle tests possible
  - Defaults target real house
#>

[CmdletBinding()]
param(
    [string]$LanAddress = "192.168.0.7",
    [int]$HostPort = 3000,
    [int]$DownloadPort = 3219
)

$ErrorActionPreference = "Stop"
$scriptRoot = $PSScriptRoot
$houseTestDir = "D:/AR-Party-Horror/house-test"

Import-Module (Join-Path $scriptRoot "House-Shared.psm1") -Force

$cfg = Get-HouseConfig -LanAddress $LanAddress -HostPort $HostPort -DownloadPort $DownloadPort
$startedHost = $false
$startedDownload = $false
$hostProcess = $null
$downloadProcess = $null
$parentEnv = @{}

function Log { param($msg) Write-Host "[$(Get-Date -Format o)] $msg" }
function Fail { param($msg) Log "FAIL: $msg"; exit 1 }

Log "Start-House.ps1 starting..."

# Capture exact parent environment for restoration
Get-ChildItem Env: | ForEach-Object { $parentEnv[$_.Name] = $_.Value }
Log "Parent environment captured for restoration"

try {
    # ===== VALIDATE BOTH SERVICE OWNERS FIRST =====
    Log "Validating BOTH service owners before any action..."

    $hostOwner = Test-PortOwnerMatches -Port $cfg.HostPort -ExpectedPid $cfg.ExpectedHostPid -ExpectedExePath $cfg.HostExe -ExpectedArgSubstring "server.js"
    $dlOwner  = Test-PortOwnerMatches -Port $cfg.DownloadPort -ExpectedPid $cfg.ExpectedDownloadPid -ExpectedExePath $cfg.PythonExe -ExpectedArgSubstring "http.server"

    $hostHealthy = $false
    $dlHealthy   = $false

    # Check host health if owner matches
    if ($hostOwner.Match) {
        $healthUrl = "http://$($cfg.LanAddress):$($cfg.HostPort)/health"
        $healthResult = Invoke-HttpRequest -Url $healthUrl -Method GET -TimeoutMs 5000
        if (-not $healthResult.Error -and $healthResult.Status -eq 200) {
            try {
                $hj = $healthResult.Body | ConvertFrom-Json -ErrorAction Stop
                if ($hj.status -eq "ok") { $hostHealthy = $true }
            } catch { }
        }
    }

    # Check download health if owner matches
    if ($dlOwner.Match) {
        $apkUrl = "http://$($cfg.LanAddress):$($cfg.DownloadPort)/haunt-v4.apk"
        $apkResult = Invoke-HttpRequest -Url $apkUrl -Method HEAD -TimeoutMs 5000
        if (-not $apkResult.Error -and $apkResult.Status -eq 200) {
            if ($apkResult.Headers.ContainsKey("Content-Length") -and [int]$apkResult.Headers["Content-Length"] -eq $cfg.ApkBytes) {
                $dlHealthy = $true
            }
        }
    }

    Log "Host validation: Match=$($hostOwner.Match) Healthy=$hostHealthy"
    Log "Download validation: Match=$($dlOwner.Match) Healthy=$dlHealthy"

    # If both healthy and match expected owners -> reuse, start nothing
    if ($hostOwner.Match -and $hostHealthy -and $dlOwner.Match -and $dlHealthy) {
        Log "BOTH services healthy with expected owners - starting nothing per design"
        exit 0
    }

    # If any port has wrong/unhealthy owner -> fail without kill/restart
    if ($hostOwner.Owner -and (-not $hostOwner.Match -or -not $hostHealthy)) {
        Fail "Host port $($cfg.HostPort) has wrong/unhealthy owner (PID $($hostOwner.Owner.Pid), exe $($hostOwner.Owner.Path)) - refusing to start, existing healthy case must start nothing"
    }
    if ($dlOwner.Owner -and (-not $dlOwner.Match -or -not $dlHealthy)) {
        Fail "Download port $($cfg.DownloadPort) has wrong/unhealthy owner (PID $($dlOwner.Owner.Pid), exe $($dlOwner.Owner.Path)) - refusing to start, existing healthy case must start nothing"
    }

    # ===== START ABSENT HOST IF NEEDED =====
    if (-not $hostOwner.Match -or -not $hostHealthy) {
        Log "Host absent or unhealthy - will start fresh instance"
        $runtimeDir = New-UniqueRuntimeDir -BaseDir $houseTestDir
        Log "Fresh runtime CWD for host (protects relative SQLite): $runtimeDir"

        $logsDir = Join-Path $runtimeDir "logs"
        New-Item -ItemType Directory -Path $logsDir -Force | Out-Null
        $stdoutLog = Join-Path $logsDir "host-stdout.log"
        $stderrLog = Join-Path $logsDir "host-stderr.log"

        # Prepare environment: inherit parent, override HOST/PORT/TMP/TEMP
        $hostEnv = $parentEnv.Clone()
        $hostEnv["HOST"] = $cfg.LanAddress
        $hostEnv["PORT"] = [string]$cfg.HostPort
        $hostEnv["TMP"] = $runtimeDir
        $hostEnv["TEMP"] = $runtimeDir

        Log "Starting host: $($cfg.HostExe) $($cfg.HostScript) in $runtimeDir with HOST=$($cfg.LanAddress) PORT=$($cfg.HostPort)"
        $hostProcess = Start-HiddenProcess `
            -FilePath $cfg.HostExe `
            -Arguments @($cfg.HostScript) `
            -WorkingDirectory $runtimeDir `
            -Environment $hostEnv `
            -StdoutLog $stdoutLog `
            -StderrLog $stderrLog

        $startedHost = $true
        Log "Host started PID: $($hostProcess.Id)"

        # Bounded readiness check
        Log "Waiting for host readiness on port $($cfg.HostPort)..."
        if (-not (Wait-PortReady -Port $cfg.HostPort -TimeoutSec 15 -LanAddress $cfg.LanAddress)) {
            Fail "Host port $($cfg.HostPort) not listening after 15s"
        }
        $healthUrl = "http://$($cfg.LanAddress):$($cfg.HostPort)/health"
        $ready = $false
        for ($i=0; $i -lt 10; $i++) {
            $hr = Invoke-HttpRequest -Url $healthUrl -Method GET -TimeoutMs 3000
            if (-not $hr.Error -and $hr.Status -eq 200) {
                try { $hj = $hr.Body | ConvertFrom-Json -ErrorAction Stop; if ($hj.status -eq "ok") { $ready = $true; break } } catch { }
            }
            Start-Sleep -Seconds 1
        }
        if (-not $ready) { Fail "Host /health not healthy after start" }
        Log "Host ready and healthy PID $($hostProcess.Id)"
    } else {
        Log "Host already healthy with expected owner - reusing"
    }

    # ===== START ABSENT DOWNLOAD SERVER IF NEEDED =====
    if (-not $dlOwner.Match -or -not $dlHealthy) {
        Log "Download server absent or unhealthy - will start fresh instance"
        $runtimeDirDl = New-UniqueRuntimeDir -BaseDir $houseTestDir
        Log "Fresh runtime CWD for download server: $runtimeDirDl"

        $logsDirDl = Join-Path $runtimeDirDl "logs"
        New-Item -ItemType Directory -Path $logsDirDl -Force | Out-Null
        $stdoutLogDl = Join-Path $logsDirDl "download-stdout.log"
        $stderrLogDl = Join-Path $logsDirDl "download-stderr.log"

        # Python -m http.server --bind LAN --directory APK_ONLY
        $dlArgs = @("-m", "http.server", [string]$cfg.DownloadPort, "--bind", $cfg.LanAddress, "--directory", $cfg.ApkDir)

        Log "Starting download server: $($cfg.PythonExe) $($dlArgs -join ' ')"
        $downloadProcess = Start-HiddenProcess `
            -FilePath $cfg.PythonExe `
            -Arguments $dlArgs `
            -WorkingDirectory $runtimeDirDl `
            -Environment $parentEnv `
            -StdoutLog $stdoutLogDl `
            -StderrLog $stderrLogDl

        $startedDownload = $true
        Log "Download server started PID: $($downloadProcess.Id)"

        # Bounded readiness check
        Log "Waiting for download server readiness on port $($cfg.DownloadPort)..."
        if (-not (Wait-PortReady -Port $cfg.DownloadPort -TimeoutSec 10 -LanAddress $cfg.LanAddress)) {
            Fail "Download port $($cfg.DownloadPort) not listening after 10s"
        }
        $apkUrl = "http://$($cfg.LanAddress):$($cfg.DownloadPort)/haunt-v4.apk"
        $ready = $false
        for ($i=0; $i -lt 10; $i++) {
            $ar = Invoke-HttpRequest -Url $apkUrl -Method HEAD -TimeoutMs 3000
            if (-not $ar.Error -and $ar.Status -eq 200 -and $ar.Headers.ContainsKey("Content-Length") -and [int]$ar.Headers["Content-Length"] -eq $cfg.ApkBytes) {
                $ready = $true; break
            }
            Start-Sleep -Seconds 1
        }
        if (-not $ready) { Fail "Download server APK HEAD not healthy after start" }
        Log "Download server ready and healthy PID $($downloadProcess.Id)"
    } else {
        Log "Download server already healthy with expected owner - reusing"
    }

    Log "Start-House.ps1 complete - all services verified/started as needed"
    exit 0
}
finally {
    # Restore exact parent environment
    foreach ($k in $parentEnv.Keys) {
        if ([Environment]::GetEnvironmentVariable($k, "Process") -ne $parentEnv[$k]) {
            [Environment]::SetEnvironmentVariable($k, $parentEnv[$k], "Process")
        }
    }
    Log "Parent environment restored"
}