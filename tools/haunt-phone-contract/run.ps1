# Replay only synthetic snapshots from the loopback campaign tests. Requires
# Windows, Node, host dependencies and an up-to-date Unity editor assembly.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$EditorData,
    [Parameter(Mandatory)][string]$GameAssembly,
    [Parameter(Mandatory)][string]$NewtonsoftAssembly,
    [string[]]$AssemblyDirectories = @()
)
$ErrorActionPreference = 'Stop'
$EditorData = (Resolve-Path -LiteralPath $EditorData).ProviderPath
$GameAssembly = (Resolve-Path -LiteralPath $GameAssembly).ProviderPath
$NewtonsoftAssembly = (Resolve-Path -LiteralPath $NewtonsoftAssembly).ProviderPath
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
$temp = Join-Path ([IO.Path]::GetTempPath()) ('haunt-phone-' + [guid]::NewGuid().ToString('N'))
$frames = Join-Path $temp 'snapshots.ndjson'
$exe = Join-Path $temp 'Wire.exe'
Push-Location -LiteralPath (Join-Path $PSScriptRoot '../../host')
try {
    $null = New-Item -ItemType Directory -Path $temp
    $env:MONO_PATH = ($modules | Select-Object -Unique) -join [IO.Path]::PathSeparator
    & $mono $compiler '-nologo' "-r:$GameAssembly" "-r:$NewtonsoftAssembly" "-r:$core" "-r:$standard" "-out:$exe" (Join-Path $PSScriptRoot 'Wire.cs')
    if ($LASTEXITCODE) { throw 'Phone contract compilation failed' }

    & npm.cmd run build
    if ($LASTEXITCODE) { throw 'LAN host compilation failed' }
    $env:HAUNT_TEST_SNAPSHOT_FILE = $frames
    $suites = @('test/unified-wave13.test.mjs', 'test/unified-sage-campaign.test.mjs', 'test/unified-flood-campaign.test.mjs')
    & node --test --test-concurrency=1 --test-reporter=tap @suites
    if ($LASTEXITCODE) { throw 'Campaign tests failed' }
    if (!(Test-Path -LiteralPath $frames -PathType Leaf)) { throw 'No campaign frames were recorded' }
    & $mono $exe $frames
    if ($LASTEXITCODE) { throw 'Phone snapshot verification failed' }
}
finally {
    $env:HAUNT_TEST_SNAPSHOT_FILE = $previousCapture
    $env:MONO_PATH = $previousMono
    Pop-Location
    foreach ($file in @($frames, $exe)) {
        if (Test-Path -LiteralPath $file -PathType Leaf) { Remove-Item -LiteralPath $file -Force }
    }
    if (Test-Path -LiteralPath $temp -PathType Container) { [IO.Directory]::Delete($temp) }
}
