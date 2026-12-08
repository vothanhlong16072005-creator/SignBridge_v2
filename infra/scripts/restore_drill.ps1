$ErrorActionPreference = 'Stop'
& python (Join-Path $PSScriptRoot 'database_gate.py') drill
exit $LASTEXITCODE
