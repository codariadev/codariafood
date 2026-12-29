#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
RAIZ="$(pwd)"
PORTA="${CODARIAFOOD_PORTA:-3100}"
mkdir -p "$RAIZ/data"
LOG="$RAIZ/data/codariafood.log"

registrar() {
  echo "$1"
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$LOG" 2>/dev/null || true
}

pasta_area_trabalho() {
  local pasta=""
  if command -v xdg-user-dir >/dev/null 2>&1; then
    pasta="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  fi
  if [ -z "$pasta" ] && [ -f "$HOME/.config/user-dirs.dirs" ]; then
    pasta="$(sed -n 's/^XDG_DESKTOP_DIR="\(.*\)"$/\1/p' "$HOME/.config/user-dirs.dirs" | head -n 1 | sed "s|^\$HOME|$HOME|")"
  fi
  if [ -z "$pasta" ] && [ -d "$HOME/Desktop" ]; then
    pasta="$HOME/Desktop"
  fi
  printf '%s' "$pasta"
}

escapar_systemd() {
  printf '%s' "$1" | sed 's/%/%%/g; s/\\/\\\\/g; s/"/\\"/g'
}

escapar_desktop_exec() {
  printf '%s' "$1" | sed 's/\\/\\\\/g; s/"/\\"/g; s/\$/\\$/g; s/`/\\`/g'
}

servico_e_desta_pasta() {
  command -v systemctl >/dev/null 2>&1 || return 1
  local pasta_servico=""
  pasta_servico="$(systemctl --user show codariafood.service -p WorkingDirectory --value 2>/dev/null || true)"
  [ "$pasta_servico" = "$RAIZ" ]
}

encerrar_servidor_antigo() {
  registrar "Encerramento forcado de servidor antigo do CodariaFood iniciado (instalacao/atualizacao)."
  if servico_e_desta_pasta; then
    systemctl --user stop codariafood.service >/dev/null 2>&1 || true
  fi
  if command -v node >/dev/null 2>&1 && [ -f "$RAIZ/scripts/encerrar-servidor-antigo.mjs" ]; then
    CODARIAFOOD_PORTA="$PORTA" node "$RAIZ/scripts/encerrar-servidor-antigo.mjs" --raiz "$RAIZ" --motivo "instalacao/atualizacao Linux"
    return
  fi
  local padrao=""
  padrao="$(printf '%s' "$RAIZ" | sed 's/[.[\*^$()+?{|]/\\&/g')"
  local pids=""
  if command -v pgrep >/dev/null 2>&1; then
    pids="$(pgrep -f "$padrao/scripts/iniciar\\.mjs|$padrao/server\\.js" || true)"
  fi
  if [ -n "$pids" ]; then
    registrar "Encerrando forcadamente processos antigos do CodariaFood desta pasta: $pids"
    kill -TERM $pids >/dev/null 2>&1 || true
    sleep 1
    kill -KILL $pids >/dev/null 2>&1 || true
  fi
  if command -v ss >/dev/null 2>&1 && ss -ltn "sport = :$PORTA" 2>/dev/null | grep -q LISTEN; then
    echo "A porta $PORTA continua ocupada. Encerre o servidor antigo e rode de novo; a instalacao nao continua com codigo velho no ar." >&2
    exit 1
  fi
  registrar "Servidor antigo encerrado forcadamente ou nenhum estava de pe; porta $PORTA livre."
}

precisa_node() {
  if ! command -v node >/dev/null 2>&1; then return 0; fi
  local versao
  versao="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$versao" -lt 22 ]
}

validar_pacote() {
  if [ -f pacote-pronto.json ]; then
    local faltando=""
    [ -f server.js ] || faltando="$faltando server.js"
    [ -f node_modules/next/package.json ] || faltando="$faltando node_modules/next"
    [ -f node_modules/react/package.json ] || faltando="$faltando node_modules/react"
    [ -f scripts/iniciar.mjs ] || faltando="$faltando scripts/iniciar.mjs"
    if [ -n "$faltando" ]; then
      echo "ERRO: este pacote veio incompleto, sem:$faltando. Baixe o pacote completo mais novo e instale de novo; o servidor que estava no ar nao foi encerrado e seus dados na pasta data nao sao apagados." >&2
      exit 1
    fi
    if command -v node >/dev/null 2>&1; then
      local build=""
      build="$(node -p "try{JSON.parse(require('fs').readFileSync('pacote-pronto.json','utf8')).build_id||''}catch{''}")"
      if [ -z "$build" ]; then
        echo "ERRO: pacote-pronto.json sem build_id. Baixe o pacote completo mais novo; o servidor que estava no ar nao foi encerrado." >&2
        exit 1
      fi
    fi
    echo "Pacote validado antes de encerrar qualquer servidor: completo, com dependencias dentro do pacote."
  fi
}

echo "CodariaFood - instalacao no Linux"
echo "Pasta: $RAIZ"
echo

validar_pacote

if precisa_node; then
  echo "O CodariaFood precisa do Node.js 22 ou mais novo, e ele nao foi encontrado."
  if command -v apt-get >/dev/null 2>&1; then
    echo "Tentando instalar pelo apt. Pode pedir sua senha."
    sudo apt-get update
    sudo apt-get install -y nodejs npm || true
  elif command -v dnf >/dev/null 2>&1; then
    echo "Tentando instalar pelo dnf. Pode pedir sua senha."
    sudo dnf install -y nodejs npm || true
  elif command -v pacman >/dev/null 2>&1; then
    echo "Tentando instalar pelo pacman. Pode pedir sua senha."
    sudo pacman -Sy --noconfirm nodejs npm || true
  fi
fi

if precisa_node; then
  echo
  echo "Nao foi possivel instalar o Node.js automaticamente."
  echo "Instale a versao 22 ou mais nova em https://nodejs.org e rode este instalador de novo."
  echo "O servidor que estava no ar nao foi encerrado."
  exit 1
fi

validar_pacote
echo "Node.js $(node --version) encontrado."
if [ -f pacote-pronto.json ] && [ -f server.js ]; then
  echo "Pacote ja compilado e completo: nao precisa baixar nada nem preparar o sistema."
else
  echo "Instalando as dependencias..."
  if [ -f package-lock.json ]; then npm ci; else npm install; fi
  echo "Preparando o sistema..."
  npm run build
fi

BACKUP_INSTALADOR="$RAIZ/.atualizacao/backup-instalador-$(date -u +%Y%m%d%H%M%S)-$$"
mkdir -p "$BACKUP_INSTALADOR"
for arquivo in \
  "$HOME/.config/systemd/user/codariafood.service" \
  "$HOME/.config/autostart/codariafood.desktop" \
  "$HOME/.local/share/applications/codariafood.desktop"; do
  if [ -f "$arquivo" ]; then
    cp "$arquivo" "$BACKUP_INSTALADOR/$(basename "$arquivo").$(basename "$(dirname "$arquivo")")" 2>/dev/null || true
  fi
done
SERVICO_ESTAVA_ATIVO=""
if servico_e_desta_pasta && systemctl --user is-active codariafood.service >/dev/null 2>&1; then
  SERVICO_ESTAVA_ATIVO="sim"
fi

restaurar_backup_instalador() {
  registrar "Instalacao nao confirmou o servidor novo; restaurando os arquivos de servico/atalho anteriores de $BACKUP_INSTALADOR."
  local origem=""
  origem="$BACKUP_INSTALADOR/codariafood.service.user"
  if [ -f "$origem" ]; then
    mkdir -p "$HOME/.config/systemd/user"
    cp "$origem" "$HOME/.config/systemd/user/codariafood.service" || true
  fi
  origem="$BACKUP_INSTALADOR/codariafood.desktop.autostart"
  if [ -f "$origem" ]; then
    mkdir -p "$HOME/.config/autostart"
    cp "$origem" "$HOME/.config/autostart/codariafood.desktop" || true
  fi
  origem="$BACKUP_INSTALADOR/codariafood.desktop.applications"
  if [ -f "$origem" ]; then
    mkdir -p "$HOME/.local/share/applications"
    cp "$origem" "$HOME/.local/share/applications/codariafood.desktop" || true
  fi
  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    if [ -n "$SERVICO_ESTAVA_ATIVO" ] && servico_e_desta_pasta; then
      systemctl --user restart codariafood.service >/dev/null 2>&1 || true
    fi
  fi
}

encerrar_servidor_antigo

liberar_firewall() {
  if [ "${CODARIAFOOD_SEM_FIREWALL:-}" = "1" ]; then
    registrar "Firewall nao conferido nesta instalacao (CODARIAFOOD_SEM_FIREWALL=1)."
    return
  fi
  local faixas="10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16"
  if command -v ufw >/dev/null 2>&1; then
    local status_ufw=""
    if ! status_ufw="$(sudo -n ufw status 2>/dev/null)"; then
      echo "Firewall (ufw) presente, mas nao consegui conferir nem liberar sem senha: 3100/TCP e 3101/UDP podem estar bloqueadas para o celular."
      echo "Rode uma vez, liberando so a rede local:"
      for faixa in $faixas; do
        echo "  sudo ufw allow from $faixa to any port 3100 proto tcp"
        echo "  sudo ufw allow from $faixa to any port 3101 proto udp"
      done
      registrar "Firewall (ufw) NAO liberado: sem permissao para conferir. Instrucao de escopo local mostrada na tela."
      return
    fi
    if printf '%s' "$status_ufw" | grep -qi "Status: active"; then
      local ok="sim"
      for faixa in $faixas; do
        sudo -n ufw allow from "$faixa" to any port 3100 proto tcp comment 'CodariaFood caixa rede local' >/dev/null 2>&1 || ok=""
        sudo -n ufw allow from "$faixa" to any port 3101 proto udp comment 'CodariaFood descoberta rede local' >/dev/null 2>&1 || ok=""
      done
      if [ -n "$ok" ]; then
        registrar "Firewall (ufw) liberado so para a rede local: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa) das faixas privadas/link-local."
      else
        echo "Nao consegui liberar 3100/TCP e 3101/UDP no ufw so para a rede local. Se o celular nao alcancar o caixa, rode os comandos ufw allow from <faixa local> mostrados no manual."
        registrar "Firewall (ufw) NAO liberado: comando falhou."
      fi
    fi
  elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    local ok="sim"
    for faixa in $faixas; do
      sudo -n firewall-cmd --permanent --add-rich-rule="rule family=\"ipv4\" source address=\"$faixa\" port port=\"3100\" protocol=\"tcp\" accept" >/dev/null 2>&1 || ok=""
      sudo -n firewall-cmd --permanent --add-rich-rule="rule family=\"ipv4\" source address=\"$faixa\" port port=\"3101\" protocol=\"udp\" accept" >/dev/null 2>&1 || ok=""
    done
    sudo -n firewall-cmd --reload >/dev/null 2>&1 || ok=""
    if [ -n "$ok" ]; then
      registrar "Firewall (firewalld) liberado so para a rede local: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa) das faixas privadas/link-local."
    else
      echo "Nao consegui liberar 3100/TCP e 3101/UDP no firewalld so para a rede local. Se o celular nao alcancar o caixa, libere essas portas so para as faixas da rede local."
      registrar "Firewall (firewalld) NAO liberado: comando falhou ou pediu senha."
    fi
  fi
}
liberar_firewall

NODE_BIN="$(command -v node)"
AREA_TRABALHO="$(pasta_area_trabalho)"
mkdir -p "$HOME/.config/systemd/user" "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/512x512/apps" 2>/dev/null || true
cp "$RAIZ/public/icon.png" "$HOME/.local/share/icons/hicolor/512x512/apps/codariafood.png" 2>/dev/null || true

NODE_SYSTEMD="$(escapar_systemd "$NODE_BIN")"
INICIAR_SYSTEMD="$(escapar_systemd "$RAIZ/scripts/iniciar.mjs")"
RAIZ_SYSTEMD="$(printf '%s' "$RAIZ" | sed 's/%/%%/g')"
cat > "$HOME/.config/systemd/user/codariafood.service" <<UNIT
[Unit]
Description=CodariaFood - sistema do restaurante
After=network.target

[Service]
Type=simple
WorkingDirectory=$RAIZ_SYSTEMD
ExecStart="$NODE_SYSTEMD" "$INICIAR_SYSTEMD"
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
UNIT
if [ "$PORTA" != "3100" ]; then
  printf 'Environment=CODARIAFOOD_PORTA=%s\n' "$PORTA" >> "$HOME/.config/systemd/user/codariafood.service"
fi

NODE_DESKTOP="$(escapar_desktop_exec "$NODE_BIN")"
INICIAR_DESKTOP="$(escapar_desktop_exec "$RAIZ/scripts/iniciar.mjs")"
ABRIR_DESKTOP="$(escapar_desktop_exec "$RAIZ/scripts/abrir.mjs")"

if [ "${CODARIAFOOD_SEM_SERVICO:-}" != "1" ] && command -v systemctl >/dev/null 2>&1 && systemctl --user daemon-reload 2>/dev/null; then
  systemctl --user enable codariafood.service >/dev/null 2>&1 || true
  systemctl --user restart codariafood.service
  LINGER_ANTES="$(loginctl show-user "$USER" -p Linger --value 2>/dev/null || echo "")"
  if loginctl enable-linger "$USER" >/dev/null 2>&1 && [ "$LINGER_ANTES" != "yes" ]; then
    printf '%s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" > "$RAIZ/data/.linger-ligado-pelo-instalador" 2>/dev/null || true
  fi
  echo "Servico ativado: o CodariaFood sobe sozinho quando o computador liga."
else
  mkdir -p "$HOME/.config/autostart"
  cat > "$HOME/.config/autostart/codariafood.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodariaFood
Comment=Sistema do restaurante
Exec="$NODE_DESKTOP" "$INICIAR_DESKTOP"
Path=$RAIZ
Terminal=false
X-GNOME-Autostart-enabled=true
DESKTOP
  CODARIAFOOD_PORTA="$PORTA" nohup "$NODE_BIN" "$RAIZ/scripts/iniciar.mjs" >>"$LOG" 2>&1 &
  echo "Inicio automatico ativado pela sessao do usuario."
fi

cat > "$HOME/.local/share/applications/codariafood.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodariaFood
Comment=Abrir direto em http://localhost:$PORTA em tela cheia. Esc sai da tela cheia.
Exec="$NODE_DESKTOP" "$ABRIR_DESKTOP" --tela-cheia
Path=$RAIZ
Icon=$RAIZ/public/icon.png
Terminal=false
Categories=Office;
DESKTOP
if [ -n "$AREA_TRABALHO" ] && [ -d "$AREA_TRABALHO" ]; then
  cp "$HOME/.local/share/applications/codariafood.desktop" "$AREA_TRABALHO/CodariaFood.desktop" 2>/dev/null || true
  chmod +x "$AREA_TRABALHO/CodariaFood.desktop" 2>/dev/null || true
fi

BUILD_ESPERADO=""
if [ -f pacote-pronto.json ]; then
  BUILD_ESPERADO="$(node -p "try{JSON.parse(require('fs').readFileSync('pacote-pronto.json','utf8')).build_id||''}catch{''}")"
fi
RESPONDENDO=""
for _ in $(seq 1 "${CODARIAFOOD_HEALTH_TENTATIVAS:-45}"); do
  BUILD_NO_AR="$(CODARIAFOOD_PORTA="$PORTA" node -e "fetch('http://127.0.0.1:'+(process.env.CODARIAFOOD_PORTA||3100)+'/api/login').then(async r=>{const d=await r.json().catch(()=>({})); if(r.ok && d.sistema==='codariafood') console.log(d.build_id||'')}).catch(()=>{})" 2>/dev/null || true)"
  if [ -n "$BUILD_NO_AR" ] && { [ -z "$BUILD_ESPERADO" ] || [ "$BUILD_NO_AR" = "$BUILD_ESPERADO" ]; }; then
    RESPONDENDO="sim"
    registrar "Servidor novo respondendo em http://localhost:$PORTA (build no ar: $BUILD_NO_AR)."
    break
  fi
  sleep 1
done
if [ -z "$RESPONDENDO" ]; then
  registrar "ERRO: o servidor novo nao respondeu com o build esperado. Veja $LOG."
  restaurar_backup_instalador
  echo "O servidor novo nao respondeu com o build esperado. Veja $LOG." >&2
  exit 1
fi

if [ -n "${DISPLAY:-}" ] && [ "${CODARIAFOOD_NAO_ABRIR_NAVEGADOR:-}" != "1" ]; then
  registrar "Abrindo o navegador direto em http://localhost:$PORTA em tela cheia. Para sair da tela cheia, aperte Esc."
  "$NODE_BIN" "$RAIZ/scripts/abrir.mjs" --tela-cheia || true
fi

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "Pronto. O computador continua livre para uso normal."
echo "Neste computador: http://localhost:$PORTA"
echo "Tela cheia: aperte Esc para sair."
if [ -n "${IP:-}" ]; then echo "Nos outros aparelhos da rede: http://$IP:$PORTA"; fi
echo "Log do servidor: $LOG"
echo "Primeiro acesso do dono: e-mail e senha inicial criados no CRM (Admin Food). No primeiro login a senha e trocada e o caixa se vincula sozinho."
