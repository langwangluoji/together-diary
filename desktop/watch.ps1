param([Parameter(Mandatory=$true)][string]$NodePath)
$ErrorActionPreference = 'Stop'
& $NodePath (Join-Path $PSScriptRoot 'cli.mjs') watch
exit $LASTEXITCODE
