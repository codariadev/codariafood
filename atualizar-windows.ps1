$ErrorActionPreference = "Stop"
$Raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Raiz
Write-Host "Atualizando o CodariaFood sem apagar seus dados..."
if (Test-Path .git) { git pull --ff-only }
if (Test-Path package-lock.json) { npm ci } else { npm install }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
$Tarefa = Get-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
if ($Tarefa) {
  Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
  Start-ScheduledTask -TaskName "CodariaFood"
  Write-Host "Sistema atualizado e reiniciado."
} else {
  Write-Host "Sistema atualizado. Feche e abra de novo para usar a versao nova."
}
