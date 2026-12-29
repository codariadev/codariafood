param([switch]$NaoAbrirNavegador)

$ErrorActionPreference = "Stop"
$Raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Raiz
$PastaDados = Join-Path $Raiz "data"
$ArquivoLog = Join-Path $PastaDados "codariafood.log"
New-Item -ItemType Directory -Force -Path $PastaDados | Out-Null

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
  param([string]$Motivo = "instalacao/atualizacao")

  Registrar-Log "Encerramento forcado de servidor antigo do CodariaFood iniciado ($Motivo)."
  try { Stop-ScheduledTask -TaskName "CodariaFood" -ErrorAction SilentlyContinue } catch { }

  for ($Tentativa = 1; $Tentativa -le 4; $Tentativa++) {
    $Servidor = Consultar-Servidor
    $Ouvintes = @()
    try {
      $Ouvintes = @(Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
    } catch { }

    $Processos = @()
    try {
      $Processos = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue | Where-Object {
        $_.Name -match '^(node|next)(\.exe)?$' -or $_.CommandLine -match 'codariafood|scripts[\\/]iniciar\.mjs|server\.js'
      })
    } catch { }

    $RaizNormalizada = $Raiz.Replace('\', '/').ToLowerInvariant()
    $Candidatos = @($Processos | Where-Object {
      $Comando = ([string]$_.CommandLine).Replace('\', '/').ToLowerInvariant()
      $NomeProcesso = ([string]$_.Name).ToLowerInvariant()
      ($NomeProcesso -match '^(node|next)(\.exe)?$') -and
      ($Comando -notmatch 'encerrar-servidor-antigo\.mjs|instalar-windows\.ps1|atualizar-windows\.ps1|scripts/abrir\.mjs') -and (
      (($Comando -like '*scripts/iniciar.mjs*') -and (($RaizNormalizada -and $Comando.Contains($RaizNormalizada)) -or ($Comando -like '*codariafood*'))) -or
      ($Comando -like '*codariafood*' -and ($Comando -like '*server.js*' -or $Comando -like '*next*' -or $Comando -like '*iniciar.mjs*')) -or
      ($RaizNormalizada -and $Comando.Contains($RaizNormalizada) -and ($Comando -like '*server.js*' -or $Comando -like '*next*')) -or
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
      throw "O CodariaFood antigo continua na porta 3100, mas nao consegui identificar/encerrar o processo. Rode o instalador/atualizador como administrador e tente de novo; a atualizacao nao continua com codigo velho no ar."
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
    try {
      $OuvintesDepois = @(Get-NetTCPConnection -LocalPort 3100 -State Listen -ErrorAction SilentlyContinue | Select-Object -ExpandProperty OwningProcess -Unique)
    } catch { }
    if (-not $Depois.Respondendo -and $OuvintesDepois.Count -eq 0) {
      Registrar-Log "Servidor antigo encerrado forcadamente; porta 3100 livre."
      return
    }
    Registrar-Log "Ainda ha servidor antigo na porta 3100 apos a tentativa $Tentativa. Tentando encerrar de novo."
    Start-Sleep -Milliseconds 700
  }

  throw "Nao consegui encerrar forcadamente o servidor antigo do CodariaFood. Rode como administrador; a atualizacao nao continua com codigo velho no ar."
}

function Build-Esperado {
  $Arquivo = Join-Path $Raiz "pacote-pronto.json"
  if (-not (Test-Path $Arquivo)) { return "" }
  try { return [string](Get-Content $Arquivo -Raw | ConvertFrom-Json).build_id } catch { return "" }
}

function Esperar-ServidorNovo {
  $Esperado = Build-Esperado
  for ($Tentativa = 0; $Tentativa -lt 45; $Tentativa++) {
    $Servidor = Consultar-Servidor
    if ($Servidor.Respondendo -and $Servidor.EhFood) {
      $BuildNoAr = [string]$Servidor.Dados.build_id
      if (-not $Esperado -or $BuildNoAr -eq $Esperado) {
        Registrar-Log "Servidor novo respondendo em http://localhost:3100 (build no ar: $BuildNoAr)."
        return $true
      }
      Registrar-Log "Servidor respondendo com build errado (no ar: $BuildNoAr; esperado: $Esperado)."
      return $false
    }
    Start-Sleep -Seconds 1
  }
  return $false
}

function Test-Node {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { return $false }
  $versao = [int](node -p "process.versions.node.split('.')[0]")
  return $versao -ge 22
}

function Validar-Pacote {
  if (Test-Path pacote-pronto.json) {
    $Faltando = @()
    if (-not (Test-Path server.js)) { $Faltando += "server.js" }
    if (-not (Test-Path "node_modules/next/package.json")) { $Faltando += "node_modules/next" }
    if (-not (Test-Path "node_modules/react/package.json")) { $Faltando += "node_modules/react" }
    if (-not (Test-Path "scripts/iniciar.mjs")) { $Faltando += "scripts/iniciar.mjs" }
    if ($Faltando.Count -gt 0) {
      Write-Host "ERRO: este pacote veio incompleto, sem: $($Faltando -join ', '). Baixe o pacote completo mais novo e instale de novo; o servidor que estava no ar nao foi encerrado e seus dados na pasta data nao sao apagados."
      exit 1
    }
    if (-not (Build-Esperado)) {
      Write-Host "ERRO: pacote-pronto.json sem build_id. Baixe o pacote completo mais novo; o servidor que estava no ar nao foi encerrado."
      exit 1
    }
    Write-Host "Pacote validado antes de encerrar qualquer servidor: completo, com dependencias dentro do pacote."
  }
}

Write-Host "CodariaFood - instalacao no Windows"
Write-Host "Pasta: $Raiz"
Write-Host ""

Validar-Pacote

if (-not (Test-Node)) {
  Write-Host "O CodariaFood precisa do Node.js 22 ou mais novo, e ele nao foi encontrado."
  $winget = Get-Command winget -ErrorAction SilentlyContinue
  if ($winget) {
    Write-Host "Tentando instalar pelo winget..."
    winget install --id OpenJS.NodeJS.LTS --exact --accept-source-agreements --accept-package-agreements
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
  }
}

if (-not (Test-Node)) {
  try {
    Write-Host "Baixando o instalador oficial do Node.js..."
    $Indice = Invoke-RestMethod "https://nodejs.org/dist/index.json"
    $Lts = $Indice | Where-Object { $_.lts } | Select-Object -First 1
    $Msi = Join-Path $env:TEMP "node-$($Lts.version)-x64.msi"
    Invoke-WebRequest "https://nodejs.org/dist/$($Lts.version)/node-$($Lts.version)-x64.msi" -OutFile $Msi
    Start-Process msiexec.exe -ArgumentList "/i `"$Msi`" /qn /norestart" -Wait -Verb RunAs
    $env:Path = [System.Environment]::GetEnvironmentVariable("Path", "Machine") + ";" + [System.Environment]::GetEnvironmentVariable("Path", "User")
  } catch {
    Write-Host "O download automatico do Node.js nao deu certo."
  }
}

if (-not (Test-Node)) {
  Write-Host ""
  Write-Host "Nao foi possivel instalar o Node.js automaticamente."
  Write-Host "Instale a versao 22 ou mais nova em https://nodejs.org, feche e abra o terminal, e rode este instalador de novo."
  Write-Host "O servidor que estava no ar nao foi encerrado."
  exit 1
}

Validar-Pacote
Write-Host "Node.js $(node --version) encontrado."
if ((Test-Path pacote-pronto.json) -and (Test-Path server.js)) {
  Write-Host "Pacote ja compilado e completo (dependencias dentro do pacote): nao precisa baixar nada nem preparar o sistema."
} else {
  Write-Host "Instalando as dependencias..."
  if (Test-Path package-lock.json) { npm ci } else { npm install }
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Preparando o sistema..."
  npm run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

Encerrar-ServidorAntigoFood -Motivo "instalacao/atualizacao"

$NodeBin = (Get-Command node).Source
try {
  foreach ($Definicao in @(
    @{ Nome = "CodariaFood caixa"; Protocolo = "TCP"; Porta = 3100 },
    @{ Nome = "CodariaFood descoberta"; Protocolo = "UDP"; Porta = 3101 }
  )) {
    $Regra = Get-NetFirewallRule -DisplayName $Definicao.Nome -ErrorAction SilentlyContinue
    if (-not $Regra) {
      New-NetFirewallRule -DisplayName $Definicao.Nome -Direction Inbound -Action Allow -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta -Profile Domain,Private,Public -RemoteAddress LocalSubnet | Out-Null
    } else {
      Set-NetFirewallRule -DisplayName $Definicao.Nome -Enabled True -Direction Inbound -Action Allow -Profile Domain,Private,Public | Out-Null
      $Regra | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta | Out-Null
      $Regra | Get-NetFirewallAddressFilter | Set-NetFirewallAddressFilter -RemoteAddress LocalSubnet | Out-Null
    }
  }
  Registrar-Log "Firewall liberado so para a rede local (LocalSubnet): TCP 3100 (sistema) e UDP 3101 (descoberta do caixa) nos perfis Domain, Private e Public."
} catch {
  Write-Host "Nao consegui liberar as portas 3100/TCP e 3101/UDP no firewall so para a rede local. Se o celular nao alcancar o caixa, libere essas portas com RemoteAddress LocalSubnet nos perfis Domain, Private e Public, como administrador."
}

$Lancador = Join-Path $Raiz "scripts\iniciar-oculto.vbs"
if (Test-Path $Lancador) {
  $PastaBackupLancador = Join-Path $Raiz ".atualizacao"
  New-Item -ItemType Directory -Force -Path $PastaBackupLancador | Out-Null
  Copy-Item $Lancador (Join-Path $PastaBackupLancador ("iniciar-oculto.vbs.bak-" + (Get-Date -Format "yyyyMMddHHmmss"))) -Force -ErrorAction SilentlyContinue
}
$Aspas = [char]34
$NodeVbs = $NodeBin.Replace($Aspas, $Aspas + $Aspas)
$RaizVbs = $Raiz.Replace($Aspas, $Aspas + $Aspas)
$LinhaRun = "shell.Run " + $Aspas + $Aspas + $Aspas + $NodeVbs + $Aspas + $Aspas + " " + $Aspas + $Aspas + $RaizVbs + "\scripts\iniciar.mjs" + $Aspas + $Aspas + $Aspas + ", 0, False"
$ConteudoLancador = "Set shell = CreateObject(" + $Aspas + "WScript.Shell" + $Aspas + ")`r`nshell.CurrentDirectory = " + $Aspas + $RaizVbs + $Aspas + "`r`n" + $LinhaRun + "`r`n"
Set-Content -Path $Lancador -Value $ConteudoLancador -Encoding Unicode

$Acao = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$Lancador`"" -WorkingDirectory $Raiz
$Gatilho = New-ScheduledTaskTrigger -AtLogOn
$Config = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
try {
  Register-ScheduledTask -TaskName "CodariaFood" -Action $Acao -Trigger $Gatilho -Settings $Config -Description "Sistema do restaurante CodariaFood" -Force | Out-Null
  $AtalhoInicializarAntigo = Join-Path ([System.Environment]::GetFolderPath("Startup")) "CodariaFood.lnk"
  if (Test-Path $AtalhoInicializarAntigo) { Remove-Item $AtalhoInicializarAntigo -Force -ErrorAction SilentlyContinue }
  Start-ScheduledTask -TaskName "CodariaFood"
} catch {
  Write-Host "Sem permissao para a tarefa agendada. Usando a pasta Inicializar do usuario."
  $Inicializar = [System.Environment]::GetFolderPath("Startup")
  $ShellIni = New-Object -ComObject WScript.Shell
  $AtalhoIni = $ShellIni.CreateShortcut((Join-Path $Inicializar "CodariaFood.lnk"))
  $AtalhoIni.TargetPath = "wscript.exe"
  $AtalhoIni.Arguments = "`"$Lancador`""
  $AtalhoIni.WorkingDirectory = $Raiz
  $AtalhoIni.Save()
  Start-Process wscript.exe -ArgumentList "`"$Lancador`"" -WorkingDirectory $Raiz
}

$AreaTrabalho = [System.Environment]::GetFolderPath("Desktop")
$Shell = New-Object -ComObject WScript.Shell
$Atalho = $Shell.CreateShortcut((Join-Path $AreaTrabalho "CodariaFood.lnk"))
$Atalho.TargetPath = $NodeBin
$Atalho.Arguments = "`"$Raiz\scripts\abrir.mjs`" --tela-cheia"
$Atalho.WorkingDirectory = $Raiz
$Atalho.Description = "Abrir o CodariaFood direto em http://localhost:3100 em tela cheia. Esc sai da tela cheia."
$Icone = Join-Path $Raiz "public\icon.ico"
if (Test-Path $Icone) { $Atalho.IconLocation = "$Icone,0" }
$Atalho.Save()
try {
  $MenuIniciar = [System.Environment]::GetFolderPath("Programs")
  $AtalhoMenu = $Shell.CreateShortcut((Join-Path $MenuIniciar "CodariaFood.lnk"))
  $AtalhoMenu.TargetPath = $NodeBin
  $AtalhoMenu.Arguments = "`"$Raiz\scripts\abrir.mjs`" --tela-cheia"
  $AtalhoMenu.WorkingDirectory = $Raiz
  $AtalhoMenu.Description = $Atalho.Description
  if (Test-Path $Icone) { $AtalhoMenu.IconLocation = "$Icone,0" }
  $AtalhoMenu.Save()
} catch { }

try {
  New-Item -Path "HKCU:\Software\CodariaFood" -Force | Out-Null
  New-ItemProperty -Path "HKCU:\Software\CodariaFood" -Name "Raiz" -Value $Raiz -PropertyType String -Force | Out-Null
  New-ItemProperty -Path "HKCU:\Software\CodariaFood" -Name "BuildId" -Value (Build-Esperado) -PropertyType String -Force | Out-Null
} catch { }

try { & "$env:SystemRoot\System32\ie4uinit.exe" -show | Out-Null } catch { }

if (-not (Esperar-ServidorNovo)) {
  Registrar-Log "ERRO: o servidor novo nao respondeu com o build esperado. Veja $ArquivoLog."
  Write-Host "O servidor novo nao respondeu com o build esperado. O erro fica em $ArquivoLog."
  exit 1
}

if (-not $NaoAbrirNavegador) {
  Registrar-Log "Abrindo o navegador direto em http://localhost:3100 em tela cheia. Para sair da tela cheia, aperte Esc."
  Start-Process $NodeBin -ArgumentList "`"$Raiz\scripts\abrir.mjs`" --tela-cheia" -WorkingDirectory $Raiz -Wait
}

$Ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "169.254.*" -and $_.IPAddress -ne "127.0.0.1" } | Select-Object -First 1).IPAddress
Write-Host ""
Write-Host "Pronto. O computador continua livre para uso normal."
Write-Host "Neste computador: http://localhost:3100"
Write-Host "Tela cheia: aperte Esc para sair."
if ($Ip) { Write-Host "Nos outros aparelhos da rede: http://${Ip}:3100" }
Write-Host "Log do servidor: $ArquivoLog"
Write-Host "Primeiro acesso do dono: e-mail e senha inicial criados no CRM (Admin Food). No primeiro login a senha e trocada e o caixa se vincula sozinho."
