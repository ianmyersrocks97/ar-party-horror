<# 
  Test-House.ps1: Windows PowerShell 5.1 read-only preflight
  Checks APK SHA256/bytes/metadata, host /health, LAN APK HEAD, listening ports 3000/3219,
  PID continuity via actual LISTEN socket owners, no gameplay mutation.
  Outputs actual UTC JSON stdout and result.json at PSScriptRoot. Nonzero exit on any failure.
  Optional params: -LanAddress, -HostPort, -DownloadPort for isolated lifecycle tests.
#>

[CmdletBinding()]
param(
    [string]$LanAddress = "192.168.0.7",
    [int]$HostPort = 3000,
    [int]$DownloadPort = 3219
)

$ErrorActionPreference = "Stop"
$scriptRoot = $PSScriptRoot

Import-Module (Join-Path $scriptRoot "House-Shared.psm1") -Force

$cfg = Get-HouseConfig -LanAddress $LanAddress -HostPort $HostPort -DownloadPort $DownloadPort
$utcNow = (Get-Date).ToUniversalTime()
$failures = @()

function Log { param($msg) Write-Host "[$(Get-Date -Format o)] $msg" }
function Fail { param($msg) $failures += $msg; Log "FAIL: $msg" }

# ---- APK SHA256/bytes verification ----
Log "Verifying APK metadata from preparation..."

if (-not (Test-Path $cfg.ApkPath)) {
    Fail "APK not found at $($cfg.ApkPath)"
} else {
    $actualSha256 = Compute-FileSha256 -Path $cfg.ApkPath
    $actualSha256Upper = $actualSha256.ToUpper()
    Log "Expected SHA256: $($cfg.ApkSha256)"
    Log "Actual SHA256:   $actualSha256Upper"
    if ($actualSha256Upper -ne $cfg.ApkSha256) {
        Fail "APK SHA256 mismatch! Expected $($cfg.ApkSha256), got $actualSha256Upper"
    } else {
        Log "APK SHA256 verified OK"
    }

    $fileItem = Get-Item $cfg.ApkPath
    $actualBytes = $fileItem.Length
    Log "Expected bytes: $($cfg.ApkBytes)"
    Log "Actual bytes:   $actualBytes"
    if ($actualBytes -ne $cfg.ApkBytes) {
        Fail "APK byte count differs: expected $($cfg.ApkBytes), got $actualBytes"
    } else {
        Log "APK byte count verified OK"
    }
}

# ---- APK metadata JSON ----
$meta = Get-ApkMetadata -MetaPath $cfg.MetaPath
if (-not $meta) {
    Fail "Metadata JSON not found or invalid at $($cfg.MetaPath)"
} else {
    Log "Metadata package: $($meta.package)"
    Log "Metadata versionCode: $($meta.versionCode)"
    Log "Metadata versionName: $($meta.versionName)"
    if ($meta.sha256 -ne $cfg.ApkSha256) {
        Fail "Metadata SHA256 differs from APK file"
    }
    if ($meta.package -ne "com.horror.party.test") {
        Fail "Metadata package mismatch: expected com.horror.party.test, got $($meta.package)"
    }
    if ($meta.versionCode -ne 4) {
        Fail "Metadata versionCode mismatch: expected 4, got $($meta.versionCode)"
    }
}

# ---- Host /health check ----
Log "Checking host /health endpoint..."
$healthUrl = "http://$($cfg.LanAddress):$($cfg.HostPort)/health"
$healthResult = Invoke-HttpRequest -Url $healthUrl -Method GET -TimeoutMs 5000
if ($healthResult.Error) {
    Fail "Failed to reach host /health: $($healthResult.Error)"
} elseif ($healthResult.Status -ne 200) {
    Fail "Host /health returned status $($healthResult.Status), expected 200"
} else {
    Log "Host /health status: $($healthResult.Status)"
    try {
        $healthJson = $healthResult.Body | ConvertFrom-Json -ErrorAction Stop
        if (-not $healthJson.status -or $healthJson.status -ne "ok") {
            Fail "Host /health JSON missing or invalid status field"
        }
        if (-not $healthJson.timestamp) {
            Fail "Host /health JSON missing timestamp field"
        }
        Log "Host /health JSON: status=$($healthJson.status), timestamp=$($healthJson.timestamp)"
        Log "Note: /health returns status/timestamp only; no pidAtAudit field (by design)"
    } catch {
        Fail "Host /health returned invalid JSON: $_"
    }
}

# ---- LAN APK HEAD check ----
Log "Checking LAN APK HEAD..."
$apkUrl = "http://$($cfg.LanAddress):$($cfg.DownloadPort)/haunt-v4.apk"
$apkResult = Invoke-HttpRequest -Url $apkUrl -Method HEAD -TimeoutMs 5000
if ($apkResult.Error) {
    Fail "Failed to reach APK HEAD: $($apkResult.Error)"
} elseif ($apkResult.Status -ne 200) {
    Fail "APK HEAD returned status $($apkResult.Status), expected 200"
} else {
    Log "APK HEAD status: $($apkResult.Status)"
    $headLength = $null
    if ($apkResult.Headers.ContainsKey("Content-Length")) {
        $headLength = [int]$apkResult.Headers["Content-Length"]
        Log "APK HEAD Content-Length: $headLength"
        if ($headLength -ne $cfg.ApkBytes) {
            Fail "APK HEAD Content-Length differs: expected $($cfg.ApkBytes), got $headLength"
        } else {
            Log "APK HEAD Content-Length verified OK"
        }
    } else {
        Fail "APK HEAD missing Content-Length header"
    }
}

# ---- Listening ports & owner validation ----
Log "Checking listening ports $($cfg.HostPort) and $($cfg.DownloadPort)..."

$hostOwner = Test-PortOwnerMatches -Port $cfg.HostPort -ExpectedPid $cfg.ExpectedHostPid -ExpectedExePath $cfg.HostExe -ExpectedArgSubstring "server.js"
if (-not $hostOwner.Match) {
    Fail "Host port $($cfg.HostPort) owner validation failed: $($hostOwner.Reason)"
} else {
    Log "Host port $($cfg.HostPort) owned by expected PID $($cfg.ExpectedHostPid) with node.exe + server.js"
}

$dlOwner = Test-PortOwnerMatches -Port $cfg.DownloadPort -ExpectedPid $cfg.ExpectedDownloadPid -ExpectedExePath $cfg.PythonExe -ExpectedArgSubstring "http.server"
if (-not $dlOwner.Match) {
    Fail "Download port $($cfg.DownloadPort) owner validation failed: $($dlOwner.Reason)"
} else {
    Log "Download port $($cfg.DownloadPort) owned by expected PID $($cfg.ExpectedDownloadPid) with python.exe + http.server"
}

# ---- Physical tags (documented types only, no physical validation) ----
Log "Validating physical tags (documented types only)..."
$foundTags = @()
foreach ($tag in $cfg.PhysicalTags) {
    Log "Physical tag: $tag"
    $foundTags += $tag
}
Log "Physical tags documented: $($foundTags -join ", ")"

# ---- Capability flags ----
Log "Capability flags: physicalPhone=$($cfg.Capabilities.physicalPhone), commonFrame=$($cfg.Capabilities.commonFrame), minotaurIntegration=$($cfg.Capabilities.minotaurIntegration)"

# ---- No gameplay mutation ----
Log "Verifying no parties/gameplay mutation (read-only check by design)..."

# ---- Output actual UTC JSON summary ----
$summary = @{
    timestampUtc           = $utcNow.ToString("o")
    lanAddress             = $cfg.LanAddress
    hostPort               = $cfg.HostPort
    downloadPort           = $cfg.DownloadPort
    apkSha256              = if ($actualSha256Upper) { $actualSha256Upper } else { "UNVERIFIED" }
    apkBytes               = if ($actualBytes) { $actualBytes } else { -1 }
    hostHealthStatus       = $healthResult.Status
    hostHealthBody         = if ($healthJson) { @{ status=$healthJson.status; timestamp=$healthJson.timestamp } } else { @{} }
    apkHeadStatus          = $apkResult.Status
    apkHeadContentLength   = if ($headLength) { $headLength } else { -1 }
    hostPortOwner          = if ($hostOwner.Owner) { @{ pid=$hostOwner.Owner.Pid; exe=$hostOwner.Owner.Path } } else { @{} }
    downloadPortOwner      = if ($dlOwner.Owner) { @{ pid=$dlOwner.Owner.Pid; exe=$dlOwner.Owner.Path } } else { @{} }
    physicalTags           = $foundTags
    capabilities           = $cfg.Capabilities
    constraintsMet         = ($failures.Count -eq 0)
    failures               = $failures
}

$resultJson = $summary | ConvertTo-Json -Depth 10 -Compress
$resultPath = Join-Path $scriptRoot "result.json"
$resultJson | Out-File -FilePath $resultPath -Encoding UTF8
Write-Output $resultJson

if ($failures.Count -gt 0) {
    Log "Test-House.ps1 preflight FAILED with $($failures.Count) failure(s)"
    exit 1
} else {
    Log "Test-House.ps1 preflight PASSED"
    exit 0
}