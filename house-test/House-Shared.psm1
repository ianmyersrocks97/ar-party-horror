# House-Shared.psm1: Common helpers for Test-House.ps1 and Start-House.ps1
# Windows PowerShell 5.1 compatible, no external dependencies

$script:HouseShared = @{
    LanAddress = "192.168.0.7"
    HostPort   = 3000
    DownloadPort = 3219
    ApkPath    = "D:/AR-Party-Horror/builds/android/v4-download/haunt-v4.apk"
    ApkSha256  = "3E93C103BFFAADE8A76E804FFCF34A1323F01A66EF6EE90A0018A304C0910481"
    ApkBytes   = 32308367
    MetaPath   = "D:/AR-Party-Horror/builds/android/horror-phase01-pixel10-4e9c21f-dirty-20261115-v4.json"
    HostExe    = "C:/Program Files/nodejs/node.exe"
    HostScript = "D:/AR-Party-Horror/host/dist/server.js"
    PythonExe  = "C:/Users/ianmy/AppData/Local/Programs/Python/Python311/python.exe"
    ApkDir     = "D:/AR-Party-Horror/builds/android/v4-download"
    ExpectedHostPid   = 38028
    ExpectedDownloadPid = 11832
    PhysicalTags = @("door","window","mirror","vent","corner")
    Capabilities = @{
        physicalPhone = $false
        commonFrame   = $false
        minotaurIntegration = $false
    }
}

function Get-HouseConfig {
    param(
        [string]$LanAddress,
        [int]$HostPort,
        [int]$DownloadPort
    )
    $cfg = $script:HouseShared.Clone()
    if ($LanAddress)  { $cfg.LanAddress = $LanAddress }
    if ($HostPort)    { $cfg.HostPort = $HostPort }
    if ($DownloadPort){ $cfg.DownloadPort = $DownloadPort }
    return $cfg
}

function Get-ListenerOwner {
    param([int]$Port)
    try {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction Stop
        if ($conns) {
            $pid = $conns[0].OwningProcess
            $proc = Get-Process -Id $pid -ErrorAction SilentlyContinue
            if ($proc) {
                return @{
                    Pid = $pid
                    ProcessName = $proc.ProcessName
                    Path = $proc.Path
                    StartTime = $proc.StartTime
                }
            }
        }
    } catch { }
    return $null
}

function Test-PortOwnerMatches {
    param(
        [int]$Port,
        [int]$ExpectedPid,
        [string]$ExpectedExePath,
        [string]$ExpectedArgSubstring
    )
    $owner = Get-ListenerOwner -Port $Port
    if (-not $owner) { return @{ Match=$false; Reason="No listener on port $Port"; Owner=$null } }
    if ($owner.Pid -ne $ExpectedPid) {
        return @{ Match=$false; Reason="Port $Port owned by PID $($owner.Pid), expected $ExpectedPid"; Owner=$owner }
    }
    $normActual = $owner.Path.Replace('\','/').ToLower()
    $normExpected = $ExpectedExePath.Replace('\','/').ToLower()
    if ($normActual -ne $normExpected) {
        return @{ Match=$false; Reason="Port $Port owner exe $($owner.Path) != expected $ExpectedExePath"; Owner=$owner }
    }
    return @{ Match=$true; Reason="OK"; Owner=$owner }
}

function Invoke-HttpRequest {
    param(
        [string]$Url,
        [string]$Method = "GET",
        [int]$TimeoutMs = 5000
    )
    try {
        $req = [System.Net.WebRequest]::Create($Url)
        $req.Method = $Method
        $req.Timeout = $TimeoutMs
        $req.ReadWriteTimeout = $TimeoutMs
        $resp = $req.GetResponse()
        $status = [int]$resp.StatusCode
        $body = ""
        if ($Method -eq "GET") {
            $stream = $resp.GetResponseStream()
            $reader = New-Object System.IO.StreamReader($stream, [System.Text.Encoding]::UTF8)
            $body = $reader.ReadToEnd()
            $reader.Close()
        }
        $headers = @{}
        foreach ($h in $resp.Headers.AllKeys) { $headers[$h] = $resp.Headers[$h] }
        $resp.Close()
        return @{ Status=$status; Body=$body; Headers=$headers; Error=$null }
    } catch {
        return @{ Status=0; Body=""; Headers=@{}; Error=$_.Exception.Message }
    }
}

function Get-ApkMetadata {
    param([string]$MetaPath)
    if (-not (Test-Path $MetaPath)) { return $null }
    try {
        $content = Get-Content $MetaPath -Raw -ErrorAction Stop
        return $content | ConvertFrom-Json -ErrorAction Stop
    } catch { return $null }
}

function Compute-FileSha256 {
    param([string]$Path)
    $bytes = [System.IO.File]::ReadAllBytes($Path)
    $sha = [System.Security.Cryptography.SHA256]::Create()
    $hash = $sha.ComputeHash($bytes)
    $sha.Dispose()
    return ($hash | ForEach-Object { $_.ToString("x2") }) -join ""
}

function New-UniqueRuntimeDir {
    param([string]$BaseDir)
    $stamp = (Get-Date).ToString("yyyyMMdd-HHmmss-fff")
    $dir = Join-Path $BaseDir "runtime-$stamp"
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    return $dir
}

function Start-HiddenProcess {
    param(
        [string]$FilePath,
        [string[]]$Arguments,
        [string]$WorkingDirectory,
        [hashtable]$Environment,
        [string]$StdoutLog,
        [string]$StderrLog
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = ($Arguments -join " ")
    $psi.WorkingDirectory = $WorkingDirectory
    $psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
    $psi.CreateNoWindow = $true
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    if ($Environment) {
        foreach ($k in $Environment.Keys) { 
            $psi.EnvironmentVariables[$k] = $Environment[$k] 
        }
    }
    $proc = [System.Diagnostics.Process]::Start($psi)
    return $proc
}

function Wait-PortReady {
    param([int]$Port, [int]$TimeoutSec = 10, [string]$LanAddress = "192.168.0.7")
    $elapsed = 0
    while ($elapsed -lt $TimeoutSec) {
        $conns = Get-NetTCPConnection -LocalPort $Port -State Listen -ErrorAction SilentlyContinue
        if ($conns) { return $true }
        Start-Sleep -Seconds 1
        $elapsed++
    }
    return $false
}

Export-ModuleMember -Function Get-HouseConfig, Get-ListenerOwner, Test-PortOwnerMatches, Invoke-HttpRequest, Get-ApkMetadata, Compute-FileSha256, New-UniqueRuntimeDir, Start-HiddenProcess, Wait-PortReady
Export-ModuleMember -Variable script:HouseShared