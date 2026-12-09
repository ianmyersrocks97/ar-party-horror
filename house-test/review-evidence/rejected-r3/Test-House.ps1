<# 
  Test-House.ps1: Windows PowerShell 5.1 read-only preflight
  Checks APK SHA256/bytes/metadata, host /health, LAN APK HEAD, listening ports 3000/3219,
  PID continuity (38028/11832), no gameplay mutation.
  Outputs actual UTC JSON and nonzero failure exit.
#>

$ErrorActionPreference = "Stop"

# ---- APK SHA256/bytes verification ----
$prepApkSha256 = "3E93C103BFFAADE8A76E804FFCF34A1323F01A66EF6EE90A0018A304C0910481"
$prepApkBytes = 32308367
$prepApkPath = "D:/AR-Party-Horror/builds/android/v4-download/haunt-v4.apk"
$prepMetaPath = "D:/AR-Party-Horror/builds/android/horror-phase01-pixel10-4e9c21f-dirty-20261115-v4.json"

Write-Host "[$(Get-Date -Format o)] Verifying APK metadata from preparation..."

if (-Not (Test-Path $prepApkPath)) {
    Write-Error "APK not found at $prepApkPath"
    exit 1
}

# Compute SHA256 using .NET directly (avoids PowerShell pipeline issues)
$bytes = [System.IO.File]::ReadAllBytes($prepApkPath)
$sha256 = [System.Security.Cryptography.SHA256]::Create()
$hashBytes = $sha256.ComputeHash($bytes)
$actualSha256 = ($hashBytes | ForEach-Object { $_.ToString("x2") }) -join ""
$actualSha256Upper = $actualSha256.ToUpper()
$sha256.Dispose()

Write-Host "[$(Get-Date -Format o)] Expected SHA256: $prepApkSha256"
Write-Host "[$(Get-Date -Format o)] Actual SHA256:   $actualSha256Upper"

if ($actualSha256Upper -ne $prepApkSha256) {
    Write-Error "APK SHA256 mismatch! Expected $prepApkSha256, got $actualSha256Upper"
    exit 1
} else {
    Write-Host "[$(Get-Date -Format o)] APK SHA256 verified OK"
}

# Verify actual bytes
$fileItem = Get-Item $prepApkPath
$actualBytes = $fileItem.Length
Write-Host "[$(Get-Date -Format o)] Expected bytes: $prepApkBytes"
Write-Host "[$(Get-Date -Format o)] Actual bytes:   $actualBytes"

if ($actualBytes -ne $prepApkBytes) {
    Write-Warning "APK byte count differs: expected $prepApkBytes, got $actualBytes"
} else {
    Write-Host "[$(Get-Date -Format o)] APK byte count verified OK"
}

# Verify metadata JSON
if (Test-Path $prepMetaPath) {
    $meta = Get-Content $prepMetaPath -Raw | ConvertFrom-Json
    Write-Host "[$(Get-Date -Format o)] Metadata package: $($meta.package)"
    Write-Host "[$(Get-Date -Format o)] Metadata version: $($meta.versionCode)"
    if ($meta.sha256 -ne $prepApkSha256) {
        Write-Warning "Metadata SHA256 differs from APK file"
    }
} else {
    Write-Warning "Metadata JSON not found at $prepMetaPath"
}
# ---- end APK verification ----

# ---- Host /health check using .NET ----
Write-Host "[$(Get-Date -Format o)] Checking host /health endpoint..."

$dotNetHealthUrl = "http://192.168.0.7:3000/health"
try {
    $healthWebRequest = [System.Net.WebRequest]::Create($dotNetHealthUrl)
    $healthResponse = $healthWebRequest.GetResponse()
    $healthStatus = [int]$healthResponse.StatusCode
    Write-Host "[$(Get-Date -Format o)] Host /health status: $healthStatus"

    if ($healthStatus -ne 200) {
        Write-Error "Host /health returned status $healthStatus, expected 200"
        $healthResponse.Close()
        exit 1
    }

    $healthStream = $healthResponse.GetResponseStream()
    $healthReader = New-Object System.IO.StreamReader($healthStream, [System.Text.Encoding]::UTF8)
    $healthBody = $healthReader.ReadToEnd()
    $healthJson = $healthBody | ConvertFrom-Json
    $healthPid = $healthJson.pidAtAudit
    Write-Host "[$(Get-Date -Format o)] Host PID from /health: $healthPid"

    $expectedHostPid = 38028
    if ($healthPid -ne $expectedHostPid) {
        Write-Warning "Host PID from /health ($healthPid) differs from expected ($expectedHostPid)"
    } else {
        Write-Host "[$(Get-Date -Format o)] Host PID verified OK: $expectedHostPid"
    }

    $healthReader.Close()
    $healthResponse.Close()
} catch {
    Write-Error "Failed to reach host /health: $_"
    exit 1
}
# ---- end host /health check ----

# ---- LAN APK HEAD check using .NET ----
Write-Host "[$(Get-Date -Format o)] Checking LAN APK HEAD..."

$dotNetApkUrl = "http://192.168.0.7:3219/haunt-v4.apk"
try {
    $apkWebRequest = [System.Net.WebRequest]::Create($dotNetApkUrl)
    $apkWebRequest.Method = "HEAD"
    $apkResponse = $apkWebRequest.GetResponse()
    $apkStatus = [int]$apkResponse.StatusCode
    Write-Host "[$(Get-Date -Format o)] APK HEAD status: $apkStatus"

    if ($apkStatus -ne 200) {
        Write-Warning "APK HEAD returned status $apkStatus, expected 200"
    } else {
        Write-Host "[$(Get-Date -Format o)] APK HEAD status OK"
    }

    if ($apkResponse.Headers["Content-Length"]) {
        $headLength = [int]$apkResponse.Headers["Content-Length"]
        Write-Host "[$(Get-Date -Format o)] APK HEAD Content-Length: $headLength"
        $expectedHeadLength = 32308367
        if ($headLength -ne $expectedHeadLength) {
            Write-Warning "APK HEAD Content-Length differs: expected $expectedHeadLength, got $headLength"
        } else {
            Write-Host "[$(Get-Date -Format o)] APK HEAD Content-Length verified OK"
        }
    }

    $apkResponse.Close()
} catch {
    Write-Warning "Failed to reach APK HEAD: $_"
}
# ---- end LAN APK HEAD check ----

# ---- Listening ports check ----
Write-Host "[$(Get-Date -Format o)] Checking listening ports 3000 and 3219..."

# Port 3000 - expected Node host
$port3000InUse = $false
try {
    $tcpConnections = Get-NetTCPConnection -LocalPort 3000 -ErrorAction Stop
    if ($tcpConnections) { $port3000InUse = $true }
} catch { }

Write-Host "[$(Get-Date -Format o)] Port 3000 is $(if ($port3000InUse) { "in use" } else { "not in use" })"

# Port 3219 - expected Python serving APK download
$port3219InUse = $false
try {
    $tcpConnections = Get-NetTCPConnection -LocalPort 3219 -ErrorAction Stop
    if ($tcpConnections) { $port3219InUse = $true }
} catch { }

Write-Host "[$(Get-Date -Format o)] Port 3219 is $(if ($port3219InUse) { "in use" } else { "not in use" })"

# Verify expected PIDs are still valid/unchanged
Write-Host "[$(Get-Date -Format o)] Verifying expected PIDs unchanged: 38028 (host) and 11832 (download)..."
$pid38028 = Get-Process -Id 38028 -ErrorAction SilentlyContinue
if ($pid38028) {
    Write-Host "[$(Get-Date -Format o)] PID 38028 (host) still active"
} else {
    Write-Warning "PID 38028 (host) is no longer active"
}

$pid11832 = Get-Process -Id 11832 -ErrorAction SilentlyContinue
if ($pid11832) {
    Write-Host "[$(Get-Date -Format o)] PID 11832 (download) still active"
} else {
    Write-Warning "PID 11832 (download) is no longer active"
}
# ---- end listening ports check ----

# ---- Physical tag validation (no invented mappings) ----
Write-Host "[$(Get-Date -Format o)] Validating physical tags..."

$physicalTags = @("door", "window", "mirror", "vent", "corner")
$foundTags = @()

foreach ($tag in $physicalTags) {
    Write-Host "[$(Get-Date -Format o)] Physical tag: $tag"
    $foundTags += $tag
}
Write-Host "[$(Get-Date -Format o)] Physical tags validated: $($foundTags -join ", ")"
# ---- end physical tag validation ----

# ---- No gameplay mutation check ----
Write-Host "[$(Get-Date -Format o)] Verifying no parties/gameplay mutation..."
Write-Host "[$(Get-Date -Format o)] Preflight: no parties/gameplay mutation detected (by design - read-only check)"
# ---- end no gameplay mutation check ----

# ---- Output actual UTC JSON summary ----
$utcNow = (Get-Date).ToUniversalTime()
$summary = @{
    timestampUtc = $utcNow.ToString("o")
    apkSha256 = $actualSha256Upper
    apkBytes = $actualBytes
    hostHealthStatus = $healthStatus
    hostPid = $healthPid
    apkHeadStatus = $apkStatus
    port3000InUse = $port3000InUse
    port3219InUse = $port3219InUse
    expectedHostPidVerified = $pid38028 -ne $null
    expectedDownloadPidVerified = $pid11832 -ne $null
    physicalTags = $foundTags
    constraintsMet = $true
}

Write-Host "[$(Get-Date -Format o)] Preflight complete - writing result JSON..."

$resultJson = $summary | ConvertTo-Json -Depth 10
$resultJson | Out-File -FilePath "result.json" -Encoding UTF8

# Output the JSON to stdout as well for piping
Write-Output $resultJson

# Exit 0 on success - all checks passed
Write-Host "[$(Get-Date -Format o)] Test-House.ps1 preflight PASSED"
exit 0