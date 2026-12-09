param([switch]$CheckOnly)
$ErrorActionPreference = 'Stop'

# Manual handoff: the agent must not execute the restart while its tool policy blocks it.
# This one-time recovery recognizes only the stale process inspected on 2026-11-20.
$repoRoot = [IO.Path]::GetFullPath((Join-Path $PSScriptRoot '..'))
$nodeExe = 'C:\Program Files\nodejs\node.exe'
$sceneEntry = Join-Path $repoRoot 'gameplay-dev\minotaur-scene\server.cjs'
$previewUrl = 'http://127.0.0.1:3222/sandbox/content/'

try {
    if ($repoRoot -ne 'D:\AR-Party-Horror') { throw 'This recovery launcher belongs to D:\AR-Party-Horror.' }
    if (!(Test-Path -LiteralPath $nodeExe) -or !(Test-Path -LiteralPath $sceneEntry)) { throw 'Node or the scene entry is missing.' }
    $diagnosticText = & $nodeExe (Join-Path $PSScriptRoot 'haunt-dev.cjs') doctor --json
    $diagnostic = ($diagnosticText -join "`n") | ConvertFrom-Json
    if (!$diagnostic.checks) { throw 'The setup doctor returned no checks.' }
    $required = @('git-root', 'disk-project', 'node', 'dependency-ws', 'source-seal', 'protected-seal', 'input-seal')
    foreach ($name in $required) {
        $check = @($diagnostic.checks | Where-Object name -eq $name)
        if ($check.Count -ne 1 -or !$check[0].ok) { throw "Setup check failed: $name" }
    }
    $sceneChecks = @($diagnostic.checks | Where-Object { $_.name -in @('http-scene', 'http-content', 'http-dressing-client', 'http-catalog') })
    if ($sceneChecks.Count -eq 4 -and @($sceneChecks | Where-Object { !$_.ok }).Count -eq 0) {
        Write-Host "The preview routes already pass: $previewUrl"
        exit 0
    }

    $listeners = @(Get-NetTCPConnection -State Listen | Where-Object LocalPort -eq 3222)
    $oldPreview = $null
    if ($listeners.Count -gt 0) {
        if ($listeners.Count -ne 1 -or $listeners[0].LocalAddress -ne '127.0.0.1' -or $listeners[0].OwningProcess -ne 50216) {
            throw 'Port 3222 has changed ownership. No process was stopped; inspect it before restarting.'
        }
        $oldPreview = Get-Process -Id 50216
        $identity = Get-CimInstance Win32_Process -Filter 'ProcessId = 50216'
        $created = ([DateTimeOffset]$oldPreview.StartTime.ToUniversalTime()).ToUnixTimeMilliseconds()
        if ($created -ne 1794751104755 -or $identity.ExecutablePath -ne $nodeExe -or $identity.CommandLine.Trim() -ne '"C:\Program Files\nodejs\node.exe" server.cjs') {
            throw 'The old preview identity changed. No process was stopped.'
        }
        if (!($diagnostic.checks | Where-Object name -eq 'http-scene').ok) { throw 'Port 3222 no longer serves the expected Minotaur page.' }
    }
    if ($CheckOnly) {
        Write-Host 'Preflight passed. CheckOnly did not stop or start any process.'
        Write-Host "Target: $sceneEntry -> $previewUrl"
        exit 0
    }

    $logRoot = Join-Path $repoRoot ('gameplay-dev\overseer-20261120\manual-activation-' + (Get-Date -Format 'yyyyMMdd-HHmmss-fff'))
    New-Item -ItemType Directory -Path $logRoot | Out-Null
    if ($oldPreview) {
        # Use the inspected process object, then wait for that same process to exit.
        $oldPreview | Stop-Process
        if (!$oldPreview.WaitForExit(10000)) { throw 'The old preview did not exit within ten seconds.' }
    }
    $started = Start-Process -FilePath $nodeExe -ArgumentList @($sceneEntry) -WorkingDirectory (Split-Path $sceneEntry) -WindowStyle Hidden -RedirectStandardOutput (Join-Path $logRoot 'stdout.log') -RedirectStandardError (Join-Path $logRoot 'stderr.log') -PassThru
    @{ pid=$started.Id; entry=$sceneEntry; url=$previewUrl; at=(Get-Date).ToUniversalTime().ToString('o') } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $logRoot 'process.json')
    $ready = $false
    for ($attempt = 0; $attempt -lt 5; $attempt++) {
        Start-Sleep -Seconds 1
        $started.Refresh()
        if ($started.HasExited) { throw "Preview exited. Read $logRoot\stderr.log" }
        $resultText = & $nodeExe (Join-Path $PSScriptRoot 'haunt-dev.cjs') doctor --json
        $result = ($resultText -join "`n") | ConvertFrom-Json
        $resultText | Set-Content -LiteralPath (Join-Path $logRoot 'doctor.json')
        $routes = @($result.checks | Where-Object { $_.name -in @('http-scene', 'http-content', 'http-dressing-client', 'http-catalog') })
        if ($routes.Count -eq 4 -and @($routes | Where-Object { !$_.ok }).Count -eq 0) { $ready = $true; break }
    }
    if (!$ready) { throw "Preview started, but content routes failed. Logs: $logRoot" }
    Write-Host "Preview ready: $previewUrl"
    Write-Host "Logs: $logRoot"
    Write-Host 'Room mapper and saved rooms were not modified. Candidate room plans still require authoring.'
    exit 0
} catch {
    Write-Host "Haunt preview recovery failed: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
