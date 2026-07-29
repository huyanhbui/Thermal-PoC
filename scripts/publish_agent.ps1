$repoRoot = Split-Path -Parent $PSScriptRoot
Push-Location (Join-Path $repoRoot "agent")
dotnet publish -c Release -r win-x64 --self-contained -p:PublishSingleFile=true -o ..\publish\NodeAgent
Pop-Location
