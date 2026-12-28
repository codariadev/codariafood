#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
RAIZ="$(pwd)"

echo "CodariaFood - instalacao no Linux"
echo "Pasta: $RAIZ"
echo

precisa_node() {
  if ! command -v node >/dev/null 2>&1; then return 0; fi
  local versao
  versao="$(node -p 'process.versions.node.split(".")[0]')"
  [ "$versao" -lt 22 ]
}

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

echo "Node.js $(node --version) encontrado."
if [ -f pacote-pronto.json ] && [ -f server.js ]; then
  echo "Pacote ja compilado: nao precisa baixar dependencias nem preparar o sistema."
else
  echo "Instalando as dependencias..."
  if [ -f package-lock.json ]; then npm ci; else npm install; fi
  echo "Preparando o sistema..."
  npm run build
fi

NODE_BIN="$(command -v node)"
mkdir -p "$HOME/.config/systemd/user" "$HOME/.local/share/applications" "$HOME/Desktop" 2>/dev/null || true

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
  systemctl --user enable --now codariafood.service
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
  nohup "$NODE_BIN" "$RAIZ/scripts/iniciar.mjs" >/tmp/codariafood.log 2>&1 &
  echo "Inicio automatico ativado pela sessao do usuario."
fi

cat > "$HOME/.local/share/applications/codariafood.desktop" <<DESKTOP
[Desktop Entry]
Type=Application
Name=CodariaFood
Comment=Abrir o sistema do restaurante em tela cheia
Exec=$NODE_BIN $RAIZ/scripts/abrir.mjs --tela-cheia
Path=$RAIZ
Icon=$RAIZ/public/icon.svg
Terminal=false
Categories=Office;
DESKTOP
cp "$HOME/.local/share/applications/codariafood.desktop" "$HOME/Desktop/CodariaFood.desktop" 2>/dev/null || true
chmod +x "$HOME/Desktop/CodariaFood.desktop" 2>/dev/null || true

IP="$(hostname -I 2>/dev/null | awk '{print $1}')"
echo
echo "Pronto. O computador continua livre para uso normal."
echo "Neste computador: http://localhost:3100"
if [ -n "${IP:-}" ]; then echo "Nos outros aparelhos da rede: http://$IP:3100"; fi
echo "Primeiro acesso do dono: e-mail e senha inicial criados no CRM (Admin Food). No primeiro login a senha e trocada e o caixa se vincula sozinho."
