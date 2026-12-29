#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
RAIZ="$(pwd)"
mkdir -p "$RAIZ/data"
LOG="$RAIZ/data/codariafood.log"

registrar() {
  echo "$1"
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$LOG" 2>/dev/null || true
}

encerrar_servidor_antigo() {
  registrar "Encerramento forcado de servidor antigo do CodariaFood iniciado (instalacao/atualizacao)."
  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user stop codariafood.service >/dev/null 2>&1 || true
  fi
  if command -v node >/dev/null 2>&1 && [ -f "$RAIZ/scripts/encerrar-servidor-antigo.mjs" ]; then
    node "$RAIZ/scripts/encerrar-servidor-antigo.mjs" --raiz "$RAIZ" --motivo "instalacao/atualizacao Linux"
    return
  fi
  local pids=""
  if command -v pgrep >/dev/null 2>&1; then
    pids="$(pgrep -f 'scripts/iniciar\.mjs|codariafood.*server\.js|next.*(-p|--port)[ =]?3100' || true)"
  fi
  if [ -n "$pids" ]; then
    registrar "Encerrando forcadamente processos antigos do CodariaFood: $pids"
    kill -TERM $pids >/dev/null 2>&1 || true
    sleep 1
    kill -KILL $pids >/dev/null 2>&1 || true
  fi
  if command -v ss >/dev/null 2>&1 && ss -ltn 'sport = :3100' 2>/dev/null | grep -q LISTEN; then
    echo "A porta 3100 continua ocupada. Encerre o servidor antigo e rode de novo; a atualizacao nao continua com codigo velho no ar." >&2
    exit 1
  fi
  registrar "Servidor antigo encerrado forcadamente ou nenhum estava de pe; porta 3100 livre."
}

precisa_node() {
  if ! command -v node >/dev/null 2>&1; then return 0; fi
  local versao
  versao="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$versao" -lt 22 ]
}

echo "CodariaFood - instalacao no Linux"
echo "Pasta: $RAIZ"
echo

# Regra permanente: toda instalacao/atualizacao encerra forcadamente qualquer
# servidor antigo do Food antes de preparar ou subir o novo.
encerrar_servidor_antigo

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
  exit 1
fi

# Se o Node acabou de ser instalado, repete a garantia com o encerrador completo.
encerrar_servidor_antigo

echo "Node.js $(node --version) encontrado."
if [ -f pacote-pronto.json ] && [ -f server.js ] && [ -f node_modules/next/package.json ]; then
  echo "Pacote ja compilado e completo (dependencias dentro do pacote): nao precisa baixar nada nem preparar o sistema."
elif [ -f pacote-pronto.json ] && [ -f server.js ]; then
  echo "ERRO: este pacote veio incompleto, sem node_modules/next (defeito da 0.3.15). Baixe o pacote completo mais novo e instale de novo; seus dados na pasta data nao sao apagados." >&2
  exit 1
else
  echo "Instalando as dependencias..."
  if [ -f package-lock.json ]; then npm ci; else npm install; fi
  echo "Preparando o sistema..."
  npm run build
fi

liberar_firewall() {
  if command -v ufw >/dev/null 2>&1 && sudo -n ufw status 2>/dev/null | grep -qi "Status: active"; then
    if sudo -n ufw allow 3100/tcp >/dev/null 2>&1 && sudo -n ufw allow 3101/udp >/dev/null 2>&1; then
      registrar "Firewall (ufw) liberado: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa)."
    else
      echo "Nao consegui liberar 3100/TCP e 3101/UDP no ufw. Se o celular nao alcancar o caixa, rode: sudo ufw allow 3100/tcp && sudo ufw allow 3101/udp"
    fi
  elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    if sudo -n firewall-cmd --permanent --add-port=3100/tcp >/dev/null 2>&1 && sudo -n firewall-cmd --permanent --add-port=3101/udp >/dev/null 2>&1 && sudo -n firewall-cmd --reload >/dev/null 2>&1; then
      registrar "Firewall (firewalld) liberado: TCP 3100 (sistema) e UDP 3101 (descoberta do caixa)."
    else
      echo "Nao consegui liberar 3100/TCP e 3101/UDP no firewalld. Se o celular nao alcancar o caixa, libere essas portas na zona da rede local."
    fi
  fi
}
liberar_firewall

NODE_BIN="$(command -v node)"
mkdir -p "$HOME/.config/systemd/user" "$HOME/.local/share/applications" "$HOME/.local/share/icons/hicolor/512x512/apps" "$HOME/Desktop" 2>/dev/null || true
cp "$RAIZ/public/icon.png" "$HOME/.local/share/icons/hicolor/512x512/apps/codariafood.png" 2>/dev/null || true

cat > "$HOME/.config/systemd/user/codariafood.service" <<UNIT
[Unit]
Description=CodariaFood - sistema do restaurante
After=network.target

[Service]
Type=simple
WorkingDirectory=$RAIZ
ExecStart=$NODE_BIN $RAIZ/scripts/iniciar.mjs
Restart=on-failure
RestartSec=3

[Install]
WantedBy=default.target
UNIT

if command -v systemctl >/dev/null 2>&1 && systemctl --user daemon-reload 2>/dev/null; then
  systemctl --user enable codariafood.service >/dev/null 2>&1 || true
  systemctl --user restart codariafood.service
  loginctl enable-linger "$USER" >/dev/null 2>&1 || true
  echo "Servico ativado: o CodariaFood sobe sozinho quando o computador liga."
else
  mkdir -p "$HOME/.config/autostart"
  cat > "$HOME/.config/autostart/codariafood.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodariaFood
Comment=Sistema do restaurante
Exec=$NODE_BIN $RAIZ/scripts/iniciar.mjs
Path=$RAIZ
Terminal=false
X-GNOME-Autostart-enabled=true
DESKTOP
  nohup "$NODE_BIN" "$RAIZ/scripts/iniciar.mjs" >>"$LOG" 2>&1 &
  echo "Inicio automatico ativado pela sessao do usuario."
fi

cat > "$HOME/.local/share/applications/codariafood.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodariaFood
Comment=Abrir direto em http://localhost:3100 em tela cheia. Esc sai da tela cheia.
Exec=$NODE_BIN $RAIZ/scripts/abrir.mjs --tela-cheia
Path=$RAIZ
Icon=$RAIZ/public/icon.png
Terminal=false
Categories=Office;
DESKTOP
cp "$HOME/.local/share/applications/codariafood.desktop" "$HOME/Desktop/CodariaFood.desktop" 2>/dev/null || true
chmod +x "$HOME/Desktop/CodariaFood.desktop" 2>/dev/null || true

BUILD_ESPERADO=""
if [ -f pacote-pronto.json ]; then
  BUILD_ESPERADO="$(node -p "try{JSON.parse(require('fs').readFileSync('pacote-pronto.json','utf8')).build_id||''}catch{''}")"
fi
RESPONDENDO=""
for _ in $(seq 1 45); do
  BUILD_NO_AR="$(node -e "fetch('http://127.0.0.1:3100/api/login').then(async r=>{const d=await r.json().catch(()=>({})); if(r.ok && d.sistema==='codariafood') console.log(d.build_id||'')}).catch(()=>{})" 2>/dev/null || true)"
  if [ -n "$BUILD_NO_AR" ] && { [ -z "$BUILD_ESPERADO" ] || [ "$BUILD_NO_AR" = "$BUILD_ESPERADO" ]; }; then
    RESPONDENDO="sim"
    registrar "Servidor novo respondendo em http://localhost:3100 (build no ar: $BUILD_NO_AR)."
    break
  fi
  sleep 1
done
if [ -z "$RESPONDENDO" ]; then
  registrar "ERRO: o servidor novo nao respondeu com o build esperado. Veja $LOG."
  echo "O servidor novo nao respondeu com o build esperado. Veja $LOG." >&2
  exit 1
fi

if [ -n "${DISPLAY:-}" ] && [ "${CODARIAFOOD_NAO_ABRIR_NAVEGADOR:-}" != "1" ]; then
  registrar "Abrindo o navegador direto em http://localhost:3100 em tela cheia. Para sair da tela cheia, aperte Esc."
  "$NODE_BIN" "$RAIZ/scripts/abrir.mjs" --tela-cheia || true
fi

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "Pronto. O computador continua livre para uso normal."
echo "Neste computador: http://localhost:3100"
echo "Tela cheia: aperte Esc para sair."
if [ -n "${IP:-}" ]; then echo "Nos outros aparelhos da rede: http://$IP:3100"; fi
echo "Log do servidor: $LOG"
echo "Primeiro acesso do dono: e-mail e senha inicial criados no CRM (Admin Food). No primeiro login a senha e trocada e o caixa se vincula sozinho."
