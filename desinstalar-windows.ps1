param([string]$Raiz = "")

$ErrorActionPreference = "SilentlyContinue"
if (-not $Raiz) { $Raiz = Split-Path -Parent $MyInvocation.MyCommand.Path }
try { $Raiz = [System.IO.Path]::GetFullPath($Raiz).TrimEnd('\') } catch { }
$RaizNormalizada = $Raiz.Replace('\', '/').ToLowerInvariant()

Write-Host "Removendo o inicio automatico, os atalhos e o servidor do CodariaFood desta pasta."
Write-Host "Seus dados e a pasta do sistema NAO serao apagados."
Write-Host "Pasta: $Raiz"

$Tarefa = Get-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
if ($Tarefa) {
  $TextoTarefa = (@($Tarefa.Actions) | ForEach-Object { "$($_.Arguments) $($_.WorkingDirectory)" }) -join " "
  if ($TextoTarefa.Replace('\', '/').ToLowerInvariant().Contains($RaizNormalizada)) {
    Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
    Unregister-ScheduledTask -TaskName "CodariaFood" -Confirm:$false -ErrorAction SilentlyContinue
    Write-Host "Tarefa agendada CodariaFood parada e removida."
  } else {
    Write-Host "Tarefa agendada CodariaFood aponta para outra pasta; nao mexi nela."
  }
}

$Encerrador = Join-Path $Raiz "scripts\encerrar-servidor-antigo.mjs"
$Node = Get-Command node -ErrorAction SilentlyContinue
if ($Node -and (Test-Path $Encerrador)) {
  & $Node.Source $Encerrador --raiz $Raiz --motivo "desinstalacao Windows"
  if ($LASTEXITCODE -ne 0) {
    Write-Host "Aviso: nao consegui confirmar o encerramento do servidor desta pasta; confira se algo ainda responde em http://localhost:3100."
  }
} else {
  $Processos = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
    $Comando = ([string]$_.CommandLine).Replace('\', '/').ToLowerInvariant()
    ([string]$_.Name -match '^(node|next)(\.exe)?$') -and $Comando.Contains($RaizNormalizada) -and
    ($Comando -like '*scripts/iniciar.mjs*' -or $Comando -like '*server.js*')
  })
  foreach ($Processo in $Processos) {
    Write-Host "Encerrando servidor desta pasta: PID $($Processo.ProcessId)"
    & taskkill.exe /PID $Processo.ProcessId /T /F | Out-Null
  }
}

foreach ($PastaAtalho in @(
  [System.Environment]::GetFolderPath("Desktop"),
  [System.Environment]::GetFolderPath("Programs"),
  [System.Environment]::GetFolderPath("Startup"),
  (Join-Path $env:PUBLIC "Desktop")
)) {
  if ($PastaAtalho) {
    Remove-Item (Join-Path $PastaAtalho "CodariaFood.lnk") -Force -ErrorAction SilentlyContinue
  }
}
Write-Host "Atalhos removidos (area de trabalho, menu Iniciar e Inicializar)."

$Registro = Get-ItemProperty -Path "HKCU:\Software\CodariaFood" -ErrorAction SilentlyContinue
if ($Registro -and ([string]$Registro.Raiz).Replace('\', '/').ToLowerInvariant() -eq $RaizNormalizada) {
  Remove-Item -Path "HKCU:\Software\CodariaFood" -Recurse -Force -ErrorAction SilentlyContinue
  Write-Host "Registro HKCU\Software\CodariaFood removido."
} elseif ($Registro) {
  Write-Host "Registro HKCU\Software\CodariaFood aponta para outra pasta; nao mexi nele."
}

foreach ($NomeRegra in @("CodariaFood caixa", "CodariaFood descoberta")) {
  $Regra = Get-NetFirewallRule -DisplayName $NomeRegra -ErrorAction SilentlyContinue
  if ($Regra) {
    Remove-NetFirewallRule -DisplayName $NomeRegra -ErrorAction SilentlyContinue
    if (Get-NetFirewallRule -DisplayName $NomeRegra -ErrorAction SilentlyContinue) {
      Write-Host "Aviso: regra de firewall '$NomeRegra' nao removida (precisa de administrador). Rode este desinstalador como administrador para remover."
    } else {
      Write-Host "Regra de firewall '$NomeRegra' removida."
    }
  }
}

try { & "$env:SystemRoot\System32\ie4uinit.exe" -show | Out-Null } catch { }

Write-Host "Pronto. Dados e pasta do sistema intactos em $Raiz."
Write-Host "Para apagar tudo de vez, exclua a pasta do CodariaFood manualmente."
