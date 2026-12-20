# Replay only synthetic snapshots from the loopback campaign tests. Requires
# Windows, Node, host dependencies and an up-to-date Unity editor assembly.
# Supply the phone project's zxing.unity.dll to include the desktop QR handoff.
# Use -SkipHostBuild only when host/dist is already current.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$EditorData,
    [Parameter(Mandatory)][string]$GameAssembly,
    [Parameter(Mandatory)][string]$NewtonsoftAssembly,
    [string[]]$AssemblyDirectories = @(),
    [string]$ZXingAssembly,
    [switch]$SkipHostBuild
)
$ErrorActionPreference = 'Stop'
$EditorData = (Resolve-Path -LiteralPath $EditorData).ProviderPath
$GameAssembly = (Resolve-Path -LiteralPath $GameAssembly).ProviderPath
$NewtonsoftAssembly = (Resolve-Path -LiteralPath $NewtonsoftAssembly).ProviderPath
if ($ZXingAssembly) { $ZXingAssembly = (Resolve-Path -LiteralPath $ZXingAssembly).ProviderPath }
$mono = Join-Path $EditorData 'MonoBleedingEdge/bin/mono.exe'
$compiler = Join-Path $EditorData 'MonoBleedingEdge/lib/mono/4.5/csc.exe'
$standard = Join-Path $EditorData 'MonoBleedingEdge/lib/mono/4.5/Facades/netstandard.dll'
$core = Join-Path $EditorData 'Managed/UnityEngine/UnityEngine.CoreModule.dll'
$modules = @(
    (Split-Path -Parent $GameAssembly)
    (Split-Path -Parent $NewtonsoftAssembly)
    (Join-Path $EditorData 'Managed')
    (Join-Path $EditorData 'Managed/UnityEngine')
    foreach ($path in $AssemblyDirectories) { (Resolve-Path -LiteralPath $path).ProviderPath }
)
$previousMono = $env:MONO_PATH
$previousCapture = $env:HAUNT_TEST_SNAPSHOT_FILE
$previousPairing = $env:HAUNT_TEST_PAIRING_FILE
$temp = Join-Path ([IO.Path]::GetTempPath()) ('haunt-phone-' + [guid]::NewGuid().ToString('N'))
$frames = Join-Path $temp 'snapshots.ndjson'
$exe = Join-Path $temp 'Wire.exe'
$pairing = Join-Path $temp 'pairing.json'
$pairingExe = Join-Path $temp 'Pairing.exe'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../../host')
try {
    $null = New-Item -ItemType Directory -Path $temp
    $env:MONO_PATH = ($modules | Select-Object -Unique) -join [IO.Path]::PathSeparator
    $references = @("-r:$GameAssembly", "-r:$NewtonsoftAssembly", "-r:$core", "-r:$standard")
    & $mono $compiler '-nologo' @references "-out:$exe" (Join-Path $PSScriptRoot 'Wire.cs')
    if ($LASTEXITCODE) { throw 'Phone contract compilation failed' }
    if ($ZXingAssembly) {
        $facade = Join-Path $EditorData 'Managed/UnityEngine/UnityEngine.dll'
        $drawing = Join-Path $EditorData 'MonoBleedingEdge/lib/mono/4.5/System.Drawing.dll'
        & $mono $compiler '-nologo' @references "-r:$facade" "-r:$drawing" "-r:$ZXingAssembly" "-out:$pairingExe" (Join-Path $PSScriptRoot 'Pairing.cs')
        if ($LASTEXITCODE) { throw 'Phone QR contract compilation failed' }
    }

    if (!$SkipHostBuild) {
        & npm.cmd run build
        if ($LASTEXITCODE) { throw 'LAN host compilation failed' }
    }
    $env:HAUNT_TEST_SNAPSHOT_FILE = $frames
    $suites = @('test/unified-wave13.test.mjs', 'test/unified-sage-campaign.test.mjs', 'test/unified-flood-campaign.test.mjs')
    if ($ZXingAssembly) {
        $env:HAUNT_TEST_PAIRING_FILE = $pairing
        $suites += 'test/desktop-phone-pairing.test.mjs'
    }
    & node --test --test-concurrency=1 --test-reporter=tap @suites
    if ($LASTEXITCODE) { throw 'Campaign tests failed' }
    if (!(Test-Path -LiteralPath $frames -PathType Leaf)) { throw 'No campaign frames were recorded' }
    & $mono $exe $frames
    if ($LASTEXITCODE) { throw 'Phone snapshot verification failed' }
    if ($ZXingAssembly) {
        if (!(Test-Path -LiteralPath $pairing -PathType Leaf)) { throw 'No synthetic desktop QR was recorded' }
        # ZXing references UnityEngine.Color32. Prefer the type-forwarding facade
        # over the editor's monolithic copy so it resolves to UnityEngine.CoreModule.
        $env:MONO_PATH = @((Split-Path -Parent $facade), (Split-Path -Parent $ZXingAssembly), $env:MONO_PATH) -join [IO.Path]::PathSeparator
        & $mono $pairingExe $pairing
        if ($LASTEXITCODE) { throw 'Phone QR verification failed' }
    }
}
finally {
    $env:HAUNT_TEST_SNAPSHOT_FILE = $previousCapture
    $env:HAUNT_TEST_PAIRING_FILE = $previousPairing
    $env:MONO_PATH = $previousMono
    Pop-Location
    foreach ($file in @($frames, $exe, $pairing, $pairingExe)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file -Force }
    }
    if (Test-Path -LiteralPath $temp -PathType Container) { [IO.Directory]::Delete($temp) }
}
