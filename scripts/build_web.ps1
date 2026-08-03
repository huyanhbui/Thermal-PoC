$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location (Join-Path $repoRoot "web")
npm ci
npm run build
Pop-Location
