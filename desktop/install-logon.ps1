$ErrorActionPreference = 'Stop'
$bundledNode = Join-Path $PSScriptRoot 'runtime\node.exe'
$node = if (Test-Path -LiteralPath $bundledNode) { (Resolve-Path -LiteralPath $bundledNode).Path } else { (Get-Command node.exe -CommandType Application | Select-Object -First 1).Source }
$watch = (Resolve-Path (Join-Path $PSScriptRoot 'watch.ps1')).Path
$shell = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
$account = [Security.Principal.WindowsIdentity]::GetCurrent().Name
$task = 'TogetherDiaryEncryptedArchive'
$arguments = '-NoProfile -NonInteractive -WindowStyle Hidden -ExecutionPolicy Bypass -File "' + $watch + '" -NodePath "' + $node + '"'
$action = New-ScheduledTaskAction -Execute $shell -Argument $arguments
$trigger = New-ScheduledTaskTrigger -AtLogOn -User $account
$principal = New-ScheduledTaskPrincipal -UserId $account -LogonType Interactive -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit ([timespan]::Zero) -MultipleInstances IgnoreNew
Register-ScheduledTask -TaskName $task -Action $action -Trigger $trigger -Principal $principal -Settings $settings | Out-Null
Write-Output 'Installed TogetherDiaryEncryptedArchive for the current user.'
