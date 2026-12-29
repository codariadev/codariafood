import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

const REGRAS = [
  { nome: "CodariaFood caixa", protocolo: "TCP", porta: 3100 },
  { nome: "CodariaFood descoberta", protocolo: "UDP", porta: 3101 },
];

function gravarStatus(dados, status) {
  if (!dados) return;
  try {
    mkdirSync(dados, { recursive: true });
    writeFileSync(path.join(dados, "firewall-status.json"), JSON.stringify({ ...status, em: new Date().toISOString() }, null, 2) + "\n");
  } catch { }
}

function garantirWindows(registrar) {
  const definicoes = REGRAS.map((r) => `@{ Nome = "${r.nome}"; Protocolo = "${r.protocolo}"; Porta = ${r.porta} }`).join(", ");
  const comando = [
    "$ErrorActionPreference = 'Stop'",
    `foreach ($Definicao in @(${definicoes})) {`,
    "  $Regra = Get-NetFirewallRule -DisplayName $Definicao.Nome -ErrorAction SilentlyContinue | Select-Object -First 1",
    "  $Filtro = if ($Regra) { $Regra | Get-NetFirewallPortFilter } else { $null }",
    "  $Certa = $Regra -and $Regra.Enabled -eq 'True' -and $Regra.Direction -eq 'Inbound' -and $Regra.Action -eq 'Allow' -and [string]$Regra.Profile -match 'Private' -and [string]$Regra.Profile -match 'Public' -and $Filtro -and [string]$Filtro.Protocol -eq $Definicao.Protocolo -and [string]$Filtro.LocalPort -eq [string]$Definicao.Porta",
    "  if (-not $Regra) {",
    "    New-NetFirewallRule -DisplayName $Definicao.Nome -Direction Inbound -Action Allow -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta -Profile Private,Public | Out-Null",
    "  } elseif (-not $Certa) {",
    "    Set-NetFirewallRule -DisplayName $Definicao.Nome -Enabled True -Direction Inbound -Action Allow -Profile Private,Public | Out-Null",
    "    $Regra | Get-NetFirewallPortFilter | Set-NetFirewallPortFilter -Protocol $Definicao.Protocolo -LocalPort $Definicao.Porta | Out-Null",
    "  }",
    "}",
    "Write-Output 'FIREWALL_OK'",
  ].join("\n");
  const resultado = spawnSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-Command", comando], { encoding: "utf8", windowsHide: true, timeout: 60000 });
  if (String(resultado.stdout || "").includes("FIREWALL_OK")) {
    registrar("Firewall conferido: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa) liberadas nos perfis Private e Public.");
    return { ok: true };
  }
  const detalhe = String(resultado.stderr || resultado.error?.message || "sem detalhe").trim().slice(0, 300);
  registrar(`Firewall NAO liberado: nao consegui criar/corrigir as regras TCP 3100 e UDP 3101 (${detalhe}). Sem isso o celular nao alcanca o caixa, principalmente em rede Publica. Rode o atalho/instalador como administrador uma vez ou libere as portas no PowerShell como administrador.`);
  return { ok: false, detalhe };
}

function garantirLinux(registrar) {
  const ufw = spawnSync("sh", ["-c", "command -v ufw >/dev/null 2>&1 && sudo -n ufw status 2>/dev/null | grep -qi 'Status: active'"], { encoding: "utf8", timeout: 15000 });
  if (ufw.status === 0) {
    const r = spawnSync("sh", ["-c", "sudo -n ufw allow 3100/tcp >/dev/null 2>&1 && sudo -n ufw allow 3101/udp >/dev/null 2>&1"], { encoding: "utf8", timeout: 30000 });
    if (r.status === 0) {
      registrar("Firewall (ufw) conferido: TCP 3100 e UDP 3101 liberadas.");
      return { ok: true };
    }
    registrar("Firewall (ufw) ativo, mas nao consegui liberar TCP 3100/UDP 3101 sem senha. Rode: sudo ufw allow 3100/tcp && sudo ufw allow 3101/udp");
    return { ok: false, detalhe: "ufw sem permissao" };
  }
  const firewalld = spawnSync("sh", ["-c", "command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1"], { encoding: "utf8", timeout: 15000 });
  if (firewalld.status === 0) {
    const r = spawnSync("sh", ["-c", "sudo -n firewall-cmd --permanent --add-port=3100/tcp >/dev/null 2>&1 && sudo -n firewall-cmd --permanent --add-port=3101/udp >/dev/null 2>&1 && sudo -n firewall-cmd --reload >/dev/null 2>&1"], { encoding: "utf8", timeout: 30000 });
    if (r.status === 0) {
      registrar("Firewall (firewalld) conferido: TCP 3100 e UDP 3101 liberadas.");
      return { ok: true };
    }
    registrar("Firewall (firewalld) ativo, mas nao consegui liberar TCP 3100/UDP 3101 sem senha. Libere essas portas na zona da rede local.");
    return { ok: false, detalhe: "firewalld sem permissao" };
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
