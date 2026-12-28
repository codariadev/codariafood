param([string]$Novo = "", [string]$Destino = "")

$ErrorActionPreference = "Stop"
$RaizAtual = Split-Path -Parent $MyInvocation.MyCommand.Path

function Normalizar-Pasta {
  param([string]$Caminho)
  if (-not $Caminho) { return "" }
  try { return [System.IO.Path]::GetFullPath($Caminho).TrimEnd('\') } catch { return $Caminho.TrimEnd('\') }
}

function Pasta-InstalacaoValida {
  param([string]$Caminho)
  if (-not $Caminho) { return $false }
  $Pasta = Normalizar-Pasta $Caminho
  return (Test-Path $Pasta) -and ((Test-Path (Join-Path $Pasta "data")) -or (Test-Path (Join-Path $Pasta "pacote-pronto.json")) -or (Test-Path (Join-Path $Pasta "server.js")))
}

function Extrair-RaizDeComando {
  param([string]$Texto)
  if (-not $Texto) { return "" }
  $Achado = [regex]::Match($Texto, '"([^"]+\\scripts\\(?:iniciar-oculto\.vbs|abrir\.mjs|iniciar\.mjs))"', 'IgnoreCase')
  if (-not $Achado.Success) {
    $Achado = [regex]::Match($Texto, '([A-Za-z]:\\[^"]+\\scripts\\(?:iniciar-oculto\.vbs|abrir\.mjs|iniciar\.mjs))', 'IgnoreCase')
  }
  if (-not $Achado.Success) { return "" }
  return Split-Path -Parent (Split-Path -Parent $Achado.Groups[1].Value)
}

function Localizar-InstalacaoExistente {
  $Candidatos = @()
  try {
    $Registro = Get-ItemProperty -Path "HKCU:\Software\CodariaFood" -ErrorAction SilentlyContinue
    if ($Registro -and $Registro.Raiz) { $Candidatos += [string]$Registro.Raiz }
  } catch { }
  try {
    $Tarefa = Get-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue
    if ($Tarefa) {
      foreach ($Acao in @($Tarefa.Actions)) {
        $Candidatos += Extrair-RaizDeComando ([string]$Acao.Arguments)
        if ($Acao.WorkingDirectory) { $Candidatos += [string]$Acao.WorkingDirectory }
      }
    }
  } catch { }
  try {
    $Shell = New-Object -ComObject WScript.Shell
    foreach ($AtalhoCaminho in @(
      (Join-Path ([System.Environment]::GetFolderPath("Desktop")) "CodariaFood.lnk"),
      (Join-Path ([System.Environment]::GetFolderPath("Startup")) "CodariaFood.lnk")
    )) {
      if (Test-Path $AtalhoCaminho) {
        $Atalho = $Shell.CreateShortcut($AtalhoCaminho)
        $Candidatos += Extrair-RaizDeComando ([string]$Atalho.Arguments)
        if ($Atalho.WorkingDirectory) { $Candidatos += [string]$Atalho.WorkingDirectory }
      }
    }
  } catch { }

  foreach ($Candidato in $Candidatos) {
    $Pasta = Normalizar-Pasta $Candidato
    if ($Pasta -and (Pasta-InstalacaoValida $Pasta)) { return $Pasta }
  }
  return ""
}

$Fonte = ""
$DestinoFinal = ""
if ($Novo) {
  $Fonte = Normalizar-Pasta $Novo
  $DestinoFinal = if ($Destino) { Normalizar-Pasta $Destino } else { Normalizar-Pasta $RaizAtual }
} elseif ((Test-Path (Join-Path $RaizAtual "pacote-pronto.json")) -and (Test-Path (Join-Path $RaizAtual "server.js"))) {
  $Fonte = Normalizar-Pasta $RaizAtual
  $Existente = Localizar-InstalacaoExistente
  $DestinoFinal = if ($Destino) { Normalizar-Pasta $Destino } elseif ($Existente) { $Existente } else { $Fonte }
} else {
  $Fonte = Normalizar-Pasta $RaizAtual
  $DestinoFinal = if ($Destino) { Normalizar-Pasta $Destino } else { $Fonte }
}

$PastaDadosDestino = Join-Path $DestinoFinal "data"
$ArquivoLog = Join-Path $PastaDadosDestino "codariafood.log"
New-Item -ItemType Directory -Force -Path $PastaDadosDestino | Out-Null

function Registrar-Log {
  param([string]$Mensagem)
  $Linha = "[{0}] {1}" -f (Get-Date).ToUniversalTime().ToString("o"), $Mensagem
  try { Add-Content -Path $ArquivoLog -Value $Linha -Encoding UTF8 } catch { }
  Write-Host $Mensagem
}

function Consultar-Servidor {
  try {
    $Dados = Invoke-RestMethod "http://127.0.0.1:3100/api/login" -TimeoutSec 2
    $EhFood = ($Dados.sistema -eq "codariafood") -or ($null -ne $Dados.nome_estabelecimento) -or ($null -ne $Dados.mostrar_pins_padrao) -or ($null -ne $Dados.modo_demo)
    return [pscustomobject]@{ Respondendo = $true; EhFood = [bool]$EhFood; Dados = $Dados }
  } catch {
    return [pscustomobject]@{ Respondendo = $false; EhFood = $false; Dados = $null }
  }
}

function Encerrar-ServidorAntigoFood {
  Registrar-Log "Encerramento forcado de servidor antigo do CodariaFood iniciado (atualizacao)."
  try { Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue } catch { }

  for ($Tentativa = 1; $Tentativa -le 4; $Tentativa++) {
    $Servidor = Consultar-Servidor
    $Ouvintes = @()
    try { $Ouvintes = @(Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique) } catch { }
    $Processos = @()
    try {
      $Processos = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^(node|next)(\.exe)?$' -or $_.CommandLine -match 'codariafood|scripts[\\/]iniciar\.mjs|server\.js'
      })
    } catch { }
    $Candidatos = @($Processos | Where-Object {
      $Comando = ([string]$_.CommandLine).Replace('\', '/').ToLowerInvariant()
      $NomeProcesso = ([string]$_.Name).ToLowerInvariant()
      ($NomeProcesso -match '^(node|next)(\.exe)?$') -and
      ($Comando -notmatch 'encerrar-servidor-antigo\.mjs|instalar-windows\.ps1|atualizar-windows\.ps1|scripts/abrir\.mjs') -and (
      ($Comando -like '*scripts/iniciar.mjs*') -or
      ($Comando -like '*codariafood*' -and ($Comando -like '*server.js*' -or $Comando -like '*next*' -or $Comando -like '*iniciar.mjs*')) -or
      ((($Comando -like '*next start*') -or ($Comando -like '*next-server*') -or ($Comando -like '*next/dist/bin/next*')) -and ($Comando -match '(-p|--port)[ =]?3100\b')) -or
      (($Ouvintes -contains $_.ProcessId) -and $Servidor.EhFood)
      )
    })

    if ($Candidatos.Count -eq 0) {
      if (-not $Servidor.Respondendo -and $Ouvintes.Count -eq 0) {
        Registrar-Log "Nenhum servidor antigo do CodariaFood estava de pe; porta 3100 livre."
        return
      }
      if ($Servidor.Respondendo -and -not $Servidor.EhFood) {
        throw "A porta 3100 esta ocupada por outro programa, nao pelo CodariaFood. Feche esse programa ou libere a porta e rode de novo."
      }
      throw "O CodariaFood antigo continua na porta 3100, mas nao consegui identificar/encerrar o processo. Rode o atualizador como administrador; a atualizacao nao continua com codigo velho no ar."
    }

    $Ids = @($Candidatos | ForEach-Object { [int]$_.ProcessId })
    $Raizes = @($Candidatos | Where-Object { $Ids -notcontains [int]$_.ParentProcessId })
    foreach ($Processo in $Raizes) {
      Registrar-Log "Encerrando forcadamente processo antigo do CodariaFood: PID $($Processo.ProcessId) - $($Processo.CommandLine)"
      & taskkill.exe /PID $Processo.ProcessId /T /F | Out-Null
    }
    Start-Sleep -Milliseconds 900
    $Depois = Consultar-Servidor
    $OuvintesDepois = @()
    try { $OuvintesDepois = @(Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique) } catch { }
    if (-not $Depois.Respondendo -and $OuvintesDepois.Count -eq 0) {
      Registrar-Log "Servidor antigo encerrado forcadamente; porta 3100 livre."
      return
    }
    Registrar-Log "Ainda ha servidor antigo na porta 3100 apos a tentativa $Tentativa. Tentando encerrar de novo."
    Start-Sleep -Milliseconds 700
  }
  throw "Nao consegui encerrar forcadamente o servidor antigo do CodariaFood. Rode como administrador; a atualizacao nao continua com codigo velho no ar."
}

function Rodar-InstaladorDestino {
  $Instalador = Join-Path $DestinoFinal "instalar-windows.ps1"
  if (-not (Test-Path $Instalador)) { throw "Instalador nao encontrado em $DestinoFinal." }
  Registrar-Log "Rodando o instalador da pasta instalada para registrar, subir o build novo e abrir http://localhost:3100."
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Instalador
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Write-Host "Atualizando o CodariaFood sem apagar seus dados..."
Write-Host "Pacote novo: $Fonte"
Write-Host "Pasta instalada: $DestinoFinal"

# Regra permanente: toda atualizacao encerra forcadamente qualquer servidor
# antigo do Food antes de copiar, compilar ou subir o novo, sem excecao.
Encerrar-ServidorAntigoFood

$FonteEhPacote = (Test-Path (Join-Path $Fonte "pacote-pronto.json")) -and (Test-Path (Join-Path $Fonte "server.js"))
if ($FonteEhPacote) {
  if ($Fonte -ne $DestinoFinal) {
    New-Item -ItemType Directory -Force -Path $DestinoFinal | Out-Null
    if (-not (Test-Path (Join-Path $DestinoFinal ".git"))) {
      Get-ChildItem -Path $DestinoFinal -Force | Where-Object { $_.Name -notin @("data", ".env.local") } | ForEach-Object {
        Remove-Item -Path $_.FullName -Recurse -Force
      }
    }
    Get-ChildItem -Path $Fonte -Force | Where-Object { $_.Name -ne "data" } | ForEach-Object {
      Copy-Item -Path $_.FullName -Destination $DestinoFinal -Recurse -Force
    }
    Registrar-Log "Arquivos novos copiados para a pasta instalada. A pasta data foi mantida como estava."
  } else {
    Registrar-Log "Pacote novo ja esta na pasta instalada; seguindo para registrar e subir o build novo."
  }
  Rodar-InstaladorDestino
  exit 0
}

Set-Location $DestinoFinal
if (Test-Path .git) { git pull --ff-only }
if (Test-Path package-lock.json) { npm ci } else { npm install }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Rodar-InstaladorDestino
