$ErrorActionPreference = "Stop"

Write-Host "Setting up AI Wiki Tutor..."

function Invoke-Checked {
  param(
    [Parameter(Mandatory = $true)]
    [scriptblock]$Command,
    [Parameter(Mandatory = $true)]
    [string]$Description
  )

  Write-Host "Running: $Description"
  & $Command
  if ($LASTEXITCODE -ne 0) {
    throw "$Description failed with exit code $LASTEXITCODE"
  }
}

$nodeVersion = node --version
$npmVersion = npm --version
Write-Host "Node: $nodeVersion"
Write-Host "npm: $npmVersion"

if (-not (Test-Path "package-lock.json")) {
  throw "package-lock.json is missing. Run this script from the repository root."
}

Invoke-Checked { npm ci } "npm ci"
Invoke-Checked { npm run postinstall } "npm run postinstall"
Invoke-Checked { npm run typecheck } "npm run typecheck"
Invoke-Checked { npm test } "npm test"
Invoke-Checked { npm run build } "npm run build"

Write-Host "Setup complete."
