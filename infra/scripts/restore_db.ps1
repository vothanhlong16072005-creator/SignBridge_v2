param(
    [Parameter(Mandatory)][string]$Container,
    [Parameter(Mandatory)][string]$Database,
    [Parameter(Mandatory)][string]$User,
    [Parameter(Mandatory)][string]$Archive
)
$ErrorActionPreference = 'Stop'
& python (Join-Path $PSScriptRoot 'database_gate.py') restore $Container $Database $User $Archive
exit $LASTEXITCODE
