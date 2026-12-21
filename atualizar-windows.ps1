param([string]$Novo = "")
$ErrorActionPreference = "Stop"
$Raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Raiz
Write-Host "Atualizando o CodariaFood sem apagar seus dados..."

function Reiniciar {
  $Tarefa = Get-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
  if ($Tarefa) {
    Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
    Start-ScheduledTask -TaskName "CodariaFood"
    Write-Host "Sistema atualizado e reiniciado."
  } else {
    Write-Host "Sistema atualizado. Feche e abra de novo para usar a versao nova."
  }
}

if ($Novo) {
  if (-not (Test-Path (Join-Path $Novo "pacote-pronto.json")) -or -not (Test-Path (Join-Path $Novo "server.js"))) {
    Write-Host "A pasta informada nao e um pacote pronto do CodariaFood: $Novo"
    exit 1
  }
  $Tarefa = Get-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
  if ($Tarefa) { Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue }
  Get-ChildItem -Path $Novo | Where-Object { $_.Name -ne "data" } | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $Raiz -Recurse -Force
  }
  Write-Host "Arquivos novos copiados. A pasta data foi mantida como estava."
  Reiniciar
  exit 0
}

if ((Test-Path pacote-pronto.json) -and (Test-Path server.js)) {
  Write-Host "Este e o pacote ja compilado. Para atualizar, descompacte o pacote novo"
  Write-Host "em outra pasta e rode: .\atualizar-windows.ps1 -Novo C:\caminho\da\pasta-nova"
  Write-Host "Seus dados da pasta data nao sao tocados."
  exit 0
}

if (Test-Path .git) { git pull --ff-only }
if (Test-Path package-lock.json) { npm ci } else { npm install }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Reiniciar
