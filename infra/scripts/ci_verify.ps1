$ErrorActionPreference = 'Stop'
& python (Join-Path $PSScriptRoot 'database_gate.py') gate
exit $LASTEXITCODE
