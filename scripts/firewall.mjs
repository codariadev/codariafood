import { spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REGRAS_FIREWALL = [
  { nome: "CodariaFood caixa", protocolo: "TCP", porta: 3100 },
  { nome: "CodariaFood descoberta", protocolo: "UDP", porta: 3101 },
];

export const FAIXAS_LOCAIS = ["10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "169.254.0.0/16"];

export function comandoFirewallWindows() {
  const definicoes = REGRAS_FIREWALL.map((r) => `@{ Nome = "${r.nome}"; Protocolo = "${r.protocolo}"; Porta = ${r.porta} }`).join(", ");
  return [
    "$ErrorActionPreference = 'Stop'",
    `foreach ($Definicao in @(${definicoes})) {`,
    "  $Regra = Get-NetFirewallRule -DisplayName $Definicao.Nome -ErrorAction SilentlyContinue | Select-Object -First 1",
    "  $Filtro = if ($Regra) { $Regra | Get-NetFirewallPortFilter } else { $null }",
    "  $Endereco = if ($Regra) { $Regra | Get-NetFirewallAddressFilter } else { $null }",
    "  $Certa = $Regra -and $Regra.Enabled -eq 'True' -and $Regra.Direction -eq 'Inbound' -and $Regra.Action -eq 'Allow' -and [string]$Regra.Profile -match 'Domain' -and [string]$Regra.Profile -match 'Private' -and [string]$Regra.Profile -match 'Public' -and $Filtro -and [string]$Filtro.Protocol -eq $Definicao.Protocolo -and [string]$Filtro.LocalPort -eq [string]$Definicao.Porta -and $Endereco -and [string]$Endereco.RemoteAddress -match 'LocalSubnet'",
    "  if (-not $Regra) {",
    "    New-NetFirewallRule -DisplayName $Definicao.Nome -Direction Inbound -Action Allow -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta -Profile Domain,Private,Public -RemoteAddress LocalSubnet | Out-Null",
    "  } elseif (-not $Certa) {",
    "    Set-NetFirewallRule -DisplayName $Definicao.Nome -Enabled True -Direction Inbound -Action Allow -Profile Domain,Private,Public | Out-Null",
    "    $Regra | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta | Out-Null",
    "    $Regra | Get-NetFirewallAddressFilter | Set-NetFirewallAddressFilter -RemoteAddress LocalSubnet | Out-Null",
    "  }",
    "}",
    "Write-Output 'FIREWALL_OK'",
  ].join("\n");
}

export function comandosUfw() {
  const comandos = [];
  for (const faixa of FAIXAS_LOCAIS) {
    for (const regra of REGRAS_FIREWALL) {
      comandos.push(`ufw allow from ${faixa} to any port ${regra.porta} proto ${regra.protocolo.toLowerCase()} comment '${regra.nome} rede local'`);
    }
  }
  return comandos;
}

export function comandosFirewalld() {
  const comandos = [];
  for (const faixa of FAIXAS_LOCAIS) {
    for (const regra of REGRAS_FIREWALL) {
      comandos.push(`firewall-cmd --permanent --add-rich-rule='rule family="ipv4" source address="${faixa}" port port="${regra.porta}" protocol="${regra.protocolo.toLowerCase()}" accept'`);
    }
  }
  comandos.push("firewall-cmd --reload");
  return comandos;
}

function gravarStatus(dados, status) {
  if (!dados) return;
  try {
    mkdirSync(dados, { recursive: true });
    writeFileSync(path.join(dados, "firewall-status.json"), JSON.stringify({ ...status, em: new Date().toISOString() }, null, 2) + "\n");
  } catch { }
}

function garantirWindows(registrar) {
  const resultado = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comandoFirewallWindows()], { encoding: "utf8", windowsHide: true, timeout: 30000 });
  if (String(resultado.stdout || "").includes("FIREWALL_OK")) {
    registrar("Firewall conferido: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa) liberadas so para a rede local (LocalSubnet), nos perfis Domain, Private e Public.");
    return { ok: true, escopo: "LocalSubnet" };
  }
  const detalhe = String(resultado.stderr || resultado.error?.message || "sem detalhe").trim().slice(0, 300);
  registrar(`Firewall NAO liberado: nao consegui criar/corrigir as regras TCP 3100 e UDP 3101 so para a rede local (${detalhe}). Sem isso o celular nao alcanca o caixa, principalmente em rede Publica. Rode o atalho/instalador como administrador uma vez ou libere as portas no PowerShell como administrador.`);
  return { ok: false, detalhe };
}

function rodarSh(comando, timeout = 15000) {
  return spawnSync("sh", ["-c", comando], { encoding: "utf8", timeout });
}

function garantirLinux(registrar) {
  if (rodarSh("command -v ufw >/dev/null 2>&1").status === 0) {
    const status = rodarSh("sudo -n ufw status 2>/dev/null");
    if (status.status !== 0) {
      const instrucao = comandosUfw().map((c) => `sudo ${c}`).join(" && ");
      registrar(`Firewall (ufw) presente, mas nao consegui conferir nem liberar sem senha: TCP 3100/UDP 3101 podem estar bloqueadas para o celular. Rode uma vez: ${instrucao}`);
      return { ok: false, detalhe: "ufw sem permissao para conferir", instrucao };
    }
    if (/Status:\s*active/i.test(String(status.stdout || ""))) {
      const comando = comandosUfw().map((c) => `sudo -n ${c} >/dev/null 2>&1`).join(" && ");
      const resultado = rodarSh(comando, 30000);
      if (resultado.status === 0) {
        registrar("Firewall (ufw) conferido: TCP 3100 e UDP 3101 liberadas so para as faixas da rede local (10/8, 172.16/12, 192.168/16, 169.254/16).");
        return { ok: true, escopo: "rede-local" };
      }
      const instrucao = comandosUfw().map((c) => `sudo ${c}`).join(" && ");
      registrar(`Firewall (ufw) ativo, mas nao consegui liberar TCP 3100/UDP 3101 so para a rede local. Rode uma vez: ${instrucao}`);
      return { ok: false, detalhe: "ufw sem permissao para liberar", instrucao };
    }
    return { ok: true, semFirewall: true, detalhe: "ufw inativo" };
  }
  if (rodarSh("command -v firewall-cmd >/dev/null 2>&1").status === 0) {
    const estado = rodarSh("firewall-cmd --state 2>/dev/null");
    if (estado.status === 0 && /running/i.test(String(estado.stdout || ""))) {
      const comando = comandosFirewalld().map((c) => `sudo -n ${c} >/dev/null 2>&1`).join(" && ");
      const resultado = rodarSh(comando, 30000);
      if (resultado.status === 0) {
        registrar("Firewall (firewalld) conferido: TCP 3100 e UDP 3101 liberadas so para as faixas da rede local (10/8, 172.16/12, 192.168/16, 169.254/16).");
        return { ok: true, escopo: "rede-local" };
      }
      const instrucao = comandosFirewalld().map((c) => `sudo ${c}`).join(" && ");
      registrar(`Firewall (firewalld) ativo, mas nao consegui liberar TCP 3100/UDP 3101 so para a rede local sem senha. Rode uma vez: ${instrucao}`);
      return { ok: false, detalhe: "firewalld sem permissao para liberar", instrucao };
    }
    return { ok: true, semFirewall: true, detalhe: "firewalld inativo" };
  }
  return { ok: true, semFirewall: true };
}

export function garantirRegrasFirewall({ dados = "", registrar = () => {} } = {}) {
  let resultado;
  try {
    if (process.platform === "win32") resultado = garantirWindows(registrar);
    else if (process.platform === "linux") resultado = garantirLinux(registrar);
    else resultado = { ok: true, semFirewall: true };
  } catch (erro) {
    registrar(`Firewall: falha inesperada ao conferir as regras TCP 3100/UDP 3101 (${erro.message}).`);
    resultado = { ok: false, detalhe: erro.message };
  }
  gravarStatus(dados, resultado);
  return resultado;
}

const executadoDireto = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (executadoDireto) {
  const indice = process.argv.indexOf("--dados");
  const dados = indice >= 0 ? path.resolve(process.argv[indice + 1]) : "";
  const registrar = (mensagem) => {
    const linha = `[${new Date().toISOString()}] ${mensagem}\n`;
    if (dados) {
      try { mkdirSync(dados, { recursive: true }); appendFileSync(path.join(dados, "codariafood.log"), linha); } catch { }
    }
    process.stdout.write(linha);
  };
  const resultado = garantirRegrasFirewall({ dados, registrar });
  process.exit(resultado.ok ? 0 : 1);
}
