$ErrorActionPreference = "Stop"
$Raiz = Split-Path -Parent $MyInvocation.MyCommand.Path
Set-Location $Raiz

Write-Host "CodariaFood - instalacao no Windows"
Write-Host "Pasta: $Raiz"
Write-Host ""

function Test-Node {
  $node = Get-Command node -ErrorAction SilentlyContinue
  if (-not $node) { return $false }
  $versao = [int](node -p "process.versions.node.split('.')[0]")
  return $versao -ge 22
}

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
  exit 1
}

Write-Host "Node.js $(node --version) encontrado."
if ((Test-Path pacote-pronto.json) -and (Test-Path server.js)) {
  Write-Host "Pacote ja compilado: nao precisa baixar dependencias nem preparar o sistema."
} else {
  Write-Host "Instalando as dependencias..."
  if (Test-Path package-lock.json) { npm ci } else { npm install }
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
  Write-Host "Preparando o sistema..."
  npm run build
  if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
}

$NodeBin = (Get-Command node).Source
try {
  if (-not (Get-NetFirewallRule -DisplayName "CodariaFood caixa" -ErrorAction SilentlyContinue)) {
    New-NetFirewallRule -DisplayName "CodariaFood caixa" -Direction Inbound -Action Allow -Protocol TCP -LocalPort 3100 -Profile Private | Out-Null
  }
} catch {
  Write-Host "Nao consegui liberar a porta 3100 no firewall. Se o celular nao alcancar o caixa, libere a porta 3100 na rede privada."
}
$Lancador = Join-Path $Raiz "scripts\iniciar-oculto.vbs"
$Aspas = [char]34
$LinhaRun = "shell.Run " + $Aspas + $Aspas + $Aspas + $NodeBin + $Aspas + $Aspas + " " + $Aspas + $Aspas + $Raiz + "\scripts\iniciar.mjs" + $Aspas + $Aspas + $Aspas + ", 0, False"
$ConteudoLancador = "Set shell = CreateObject(" + $Aspas + "WScript.Shell" + $Aspas + ")`r`nshell.CurrentDirectory = " + $Aspas + $Raiz + $Aspas + "`r`n" + $LinhaRun + "`r`n"
Set-Content -Path $Lancador -Value $ConteudoLancador -Encoding ASCII

$Acao = New-ScheduledTaskAction -Execute "wscript.exe" -Argument "`"$Lancador`"" -WorkingDirectory $Raiz
$Gatilho = New-ScheduledTaskTrigger -AtLogOn
$Config = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1)
try {
  Register-ScheduledTask -TaskName "CodariaFood" -Action $Acao -Trigger $Gatilho -Settings $Config -Description "Sistema do restaurante CodariaFood" -Force | Out-Null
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
$Atalho.Description = "Abrir o sistema do restaurante em tela cheia"
$Atalho.Save()

$Respondendo = $false
for ($Tentativa = 0; $Tentativa -lt 30; $Tentativa++) {
  try {
    $Resposta = Invoke-WebRequest "http://localhost:3100/api/login" -UseBasicParsing -TimeoutSec 2
    if ($Resposta.StatusCode -eq 200) { $Respondendo = $true; break }
  } catch { Start-Sleep -Seconds 1 }
}
if (-not $Respondendo) {
  Write-Host "O servidor ainda nao respondeu. Abrindo pelo atalho ele tenta subir de novo; o erro fica em $Raiz\data\codariafood.log."
}

$Ip = (Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notlike "169.254.*" -and $_.IPAddress -ne "127.0.0.1" } | Select-Object -First 1).IPAddress
Write-Host ""
Write-Host "Pronto. O computador continua livre para uso normal."
Write-Host "Neste computador: http://localhost:3100"
if ($Ip) { Write-Host "Nos outros aparelhos da rede: http://${Ip}:3100" }
Write-Host "Log do servidor: $Raiz\data\codariafood.log"
Write-Host "Primeiro acesso do dono: e-mail e senha inicial criados no CRM (Admin Food). No primeiro login a senha e trocada e o caixa se vincula sozinho."
