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
  return (Test-Path $Pasta) -and ((Test-Path (Join-Path $Pasta "pacote-pronto.json")) -or ((Test-Path (Join-Path $Pasta "server.js")) -and (Test-Path (Join-Path $Pasta "scripts\iniciar.mjs"))))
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
      (($Comando -like '*scripts/iniciar.mjs*') -and ($Comando -like '*codariafood*')) -or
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
  Registrar-Log "Rodando o instalador da pasta instalada para registrar, subir o build e abrir http://localhost:3100."
  & powershell.exe -NoProfile -ExecutionPolicy Bypass -File $Instalador
  return $LASTEXITCODE
}

function Validar-PacoteNovo {
  param([string]$Pasta)
  $Faltando = @()
  if (-not (Test-Path (Join-Path $Pasta "server.js"))) { $Faltando += "server.js" }
  if (-not (Test-Path (Join-Path $Pasta "pacote-pronto.json"))) { $Faltando += "pacote-pronto.json" }
  if (-not (Test-Path (Join-Path $Pasta "node_modules\next\package.json"))) { $Faltando += "node_modules/next" }
  if (-not (Test-Path (Join-Path $Pasta "node_modules\react\package.json"))) { $Faltando += "node_modules/react" }
  if (-not (Test-Path (Join-Path $Pasta "scripts\iniciar.mjs"))) { $Faltando += "scripts/iniciar.mjs" }
  if (-not (Test-Path (Join-Path $Pasta "instalar-windows.ps1"))) { $Faltando += "instalar-windows.ps1" }
  if ($Faltando.Count -gt 0) {
    throw "Pacote novo incompleto, sem: $($Faltando -join ', '). Nada foi encerrado nem alterado; o caixa segue na versao atual."
  }
  $Build = ""
  try { $Build = [string](Get-Content (Join-Path $Pasta "pacote-pronto.json") -Raw | ConvertFrom-Json).build_id } catch { }
  if (-not $Build) { throw "pacote-pronto.json do pacote novo sem build_id. Nada foi encerrado nem alterado." }
  Registrar-Log "Pacote novo validado antes de encerrar o servidor (build $Build, completo)."
}

function Validar-Destino {
  if ($Fonte -ne $DestinoFinal) {
    if ($Fonte.StartsWith($DestinoFinal + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "Pacote novo dentro da pasta instalada; descompacte em outra pasta. Nada foi alterado."
    }
    if ($DestinoFinal.StartsWith($Fonte + "\", [System.StringComparison]::OrdinalIgnoreCase)) {
      throw "Pasta instalada dentro do pacote novo; confira os caminhos. Nada foi alterado."
    }
  }
  if (Test-Path (Join-Path $DestinoFinal ".git")) { return }
  $Itens = @(Get-ChildItem -Path $DestinoFinal -Force -ErrorAction SilentlyContinue | Where-Object { $_.Name -notin @("data", ".env.local", ".atualizacao") })
  if ($Itens.Count -eq 0) { return }
  if (Pasta-InstalacaoValida $DestinoFinal) { return }
  throw "A pasta de destino ($DestinoFinal) nao parece uma instalacao do CodariaFood. Nada foi encerrado, apagado ou alterado."
}

function Mover-Entradas {
  param([string]$Origem, [string]$DestinoPasta)
  New-Item -ItemType Directory -Force -Path $DestinoPasta | Out-Null
  Get-ChildItem -Path $Origem -Force | Where-Object { $_.Name -notin @("data", ".env.local", ".atualizacao") } | ForEach-Object {
    $Alvo = Join-Path $DestinoPasta $_.Name
    if (Test-Path $Alvo) {
      Move-Item -Path $Alvo -Destination ($Alvo + ".conflito-" + (Get-Date -Format "yyyyMMddHHmmss"))
    }
    Move-Item -Path $_.FullName -Destination $Alvo
  }
}

function Gravar-JournalManual {
  param([string]$Fase, [string]$Anterior, [string]$Staging)
  $PastaJournal = Join-Path $DestinoFinal ".atualizacao"
  New-Item -ItemType Directory -Force -Path $PastaJournal | Out-Null
  $Journal = [ordered]@{
    fase = $Fase
    anterior = $Anterior
    staging = $Staging
    fonte = $Fonte
    destino = $DestinoFinal
    em = (Get-Date).ToUniversalTime().ToString("o")
  }
  $Temporario = Join-Path $PastaJournal ("journal-manual.json.tmp-" + $PID)
  $Journal | ConvertTo-Json | Set-Content -Path $Temporario -Encoding UTF8
  Move-Item -Path $Temporario -Destination (Join-Path $PastaJournal "journal-manual.json") -Force
}

Write-Host "Atualizando o CodariaFood sem apagar seus dados..."
Write-Host "Pacote novo: $Fonte"
Write-Host "Pasta instalada: $DestinoFinal"

$FonteEhPacote = (Test-Path (Join-Path $Fonte "pacote-pronto.json")) -and (Test-Path (Join-Path $Fonte "server.js"))
if ($FonteEhPacote) {
  Validar-PacoteNovo $Fonte
  Validar-Destino
  if ($Fonte -eq $DestinoFinal) {
    Registrar-Log "Pacote novo ja esta na pasta instalada; sem copia anterior para rollback automatico. Validando e instalando."
    exit (Rodar-InstaladorDestino)
  }
  $Carimbo = (Get-Date -Format "yyyyMMddHHmmss") + "-" + $PID
  $Staging = Join-Path $DestinoFinal (".atualizacao\nova-manual-" + $Carimbo)
  $Anterior = Join-Path $DestinoFinal (".atualizacao\anterior-manual-" + $Carimbo)
  New-Item -ItemType Directory -Force -Path $Staging, $Anterior | Out-Null
  Gravar-JournalManual "preparando" $Anterior $Staging
  Get-ChildItem -Path $Fonte -Force | Where-Object { $_.Name -notin @("data", ".env.local", ".atualizacao") } | ForEach-Object {
    Copy-Item -Path $_.FullName -Destination $Staging -Recurse -Force
  }
  Validar-PacoteNovo $Staging
  Registrar-Log "Copia do pacote novo preparada e validada em $Staging; so agora o servidor antigo e encerrado."
  Gravar-JournalManual "validada" $Anterior $Staging
  Encerrar-ServidorAntigoFood
  Gravar-JournalManual "movendo-anterior" $Anterior $Staging
  Mover-Entradas $DestinoFinal $Anterior
  Gravar-JournalManual "movendo-nova" $Anterior $Staging
  Mover-Entradas $Staging $DestinoFinal
  Gravar-JournalManual "aguardando-health" $Anterior $Staging
  Registrar-Log "Arquivos novos no lugar. Versao anterior guardada em $Anterior; pasta data mantida como estava."
  if ((Rodar-InstaladorDestino) -eq 0) {
    Gravar-JournalManual "concluida" $Anterior $Staging
    Registrar-Log "Atualizacao manual concluida e confirmada pelo health. Anterior guardado em $Anterior."
    exit 0
  }
  Registrar-Log "Versao nova nao confirmou o health; voltando para a anterior guardada em $Anterior, sem apagar dados."
  try { Encerrar-ServidorAntigoFood } catch { }
  $Falhou = Join-Path $DestinoFinal (".atualizacao\falhou-manual-" + $Carimbo)
  New-Item -ItemType Directory -Force -Path $Falhou | Out-Null
  Mover-Entradas $DestinoFinal $Falhou
  Mover-Entradas $Anterior $DestinoFinal
  Gravar-JournalManual "revertida" $Anterior $Staging
  if ((Rodar-InstaladorDestino) -eq 0) {
    Registrar-Log "Rollback concluido: versao anterior respondendo de novo. Codigo que falhou guardado em $Falhou."
  } else {
    Registrar-Log "ERRO: rollback restaurou os arquivos anteriores, mas o servidor anterior nao confirmou health. Veja $ArquivoLog."
  }
  exit 1
}

Validar-Destino
Set-Location $DestinoFinal
$HeadAnterior = ""
if (Test-Path .git) {
  $HeadAnterior = (git rev-parse HEAD 2>$null)
  git pull --ff-only
}
if (Test-Path package-lock.json) { npm ci } else { npm install }
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run build
if ($LASTEXITCODE -ne 0) {
  Registrar-Log "Build novo falhou antes de encerrar o servidor; nada foi trocado."
  if ($HeadAnterior) {
    git reset --hard $HeadAnterior
    npm run build
  }
  exit 1
}
if ((Rodar-InstaladorDestino) -eq 0) { exit 0 }
Registrar-Log "Instalacao da versao nova nao confirmou health; tentando voltar o codigo anterior."
if ($HeadAnterior) {
  try { Encerrar-ServidorAntigoFood } catch { }
  git reset --hard $HeadAnterior
  if (Test-Path package-lock.json) { npm ci } else { npm install }
  npm run build
  Rodar-InstaladorDestino | Out-Null
}
exit 1
