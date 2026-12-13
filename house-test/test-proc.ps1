Import-Module 'D:/AR-Party-Horror/house-test/House-Shared.psm1' -Force
$cfg = Get-HouseConfig
$runtimeDir = New-UniqueRuntimeDir -BaseDir 'D:/AR-Party-Horror/house-test'
$hostEnv = @{}
Get-ChildItem Env: | ForEach-Object { $hostEnv[$_.Name] = $_.Value }
$hostEnv['HOST'] = '192.168.0.7'
$hostEnv['PORT'] = '3230'
$hostEnv['TMP'] = $runtimeDir
$hostEnv['TEMP'] = $runtimeDir
$proc = Start-HiddenProcess -FilePath $cfg.HostExe -Arguments @($cfg.HostScript) -WorkingDirectory $runtimeDir -Environment $hostEnv
$pid = $proc.Id
Write-Host "Started PID: $pid"