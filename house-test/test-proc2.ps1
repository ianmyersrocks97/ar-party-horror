$psi = New-Object System.Diagnostics.ProcessStartInfo
$psi.GetType().FullName
$psi.FileName = "C:/Program Files/nodejs/node.exe"
$psi.Arguments = "D:/AR-Party-Horror/host/dist/server.js"
$psi.WorkingDirectory = "D:/AR-Party-Horror/house-test"
$psi.WindowStyle = [System.Diagnostics.ProcessWindowStyle]::Hidden
$psi.CreateNoWindow = $true
$psi.UseShellExecute = $false
$psi.RedirectStandardOutput = $true
$psi.RedirectStandardError = $true
$proc = [System.Diagnostics.Process]::Start($psi)
$proc.Id