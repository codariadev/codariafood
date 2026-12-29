#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
RAIZ="$(pwd)"
PORTA="${CODARIAFOOD_PORTA:-3100}"

echo "Removendo o inicio automatico, os atalhos e o servidor do CodariaFood desta pasta."
echo "Seus dados e a pasta do sistema NAO serao apagados."
echo "Pasta: $RAIZ"

pasta_area_trabalho() {
  local pasta=""
  if command -v xdg-user-dir >/dev/null 2>&1; then
    pasta="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  fi
  if [ -z "$pasta" ] && [ -f "$HOME/.config/user-dirs.dirs" ]; then
    pasta="$(sed -n 's/^XDG_DESKTOP_DIR="\(.*\)"$/\1/p' "$HOME/.config/user-dirs.dirs" | head -n 1 | sed "s|^\$HOME|$HOME|")"
  fi
  printf '%s' "$pasta"
}

if command -v systemctl >/dev/null 2>&1; then
  PASTA_SERVICO="$(systemctl --user show codariafood.service -p WorkingDirectory --value 2>/dev/null || true)"
  if [ "$PASTA_SERVICO" = "$RAIZ" ]; then
    systemctl --user disable --now codariafood.service >/dev/null 2>&1 || true
    rm -f "$HOME/.config/systemd/user/codariafood.service"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
    echo "Servico de inicio automatico parado e removido."
  elif [ -n "$PASTA_SERVICO" ]; then
    echo "Servico codariafood.service aponta para outra pasta ($PASTA_SERVICO); nao mexi nele."
  else
    rm -f "$HOME/.config/systemd/user/codariafood.service"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
fi

if command -v node >/dev/null 2>&1 && [ -f "$RAIZ/scripts/encerrar-servidor-antigo.mjs" ]; then
  CODARIAFOOD_PORTA="$PORTA" node "$RAIZ/scripts/encerrar-servidor-antigo.mjs" --raiz "$RAIZ" --motivo "desinstalacao Linux" || \
    echo "Aviso: nao consegui confirmar o encerramento do servidor desta pasta; confira se algo ainda responde em http://localhost:$PORTA."
else
  PADRAO="$(printf '%s' "$RAIZ" | sed 's/[.[\*^$()+?{|]/\\&/g')"
  PIDS=""
  if command -v pgrep >/dev/null 2>&1; then
    PIDS="$(pgrep -f "$PADRAO/scripts/iniciar\\.mjs|$PADRAO/server\\.js" || true)"
  fi
  if [ -n "$PIDS" ]; then
    kill -TERM $PIDS >/dev/null 2>&1 || true
    sleep 1
    kill -KILL $PIDS >/dev/null 2>&1 || true
    echo "Servidor desta pasta encerrado: $PIDS"
  fi
fi

AREA_TRABALHO="$(pasta_area_trabalho)"
rm -f "$HOME/.config/autostart/codariafood.desktop"
rm -f "$HOME/.local/share/applications/codariafood.desktop"
rm -f "$HOME/.local/share/icons/hicolor/512x512/apps/codariafood.png"
if [ -n "$AREA_TRABALHO" ]; then
  rm -f "$AREA_TRABALHO/CodariaFood.desktop"
fi
rm -f "$HOME/Desktop/CodariaFood.desktop"
rm -f "$HOME/Área de Trabalho/CodariaFood.desktop"

if [ -f "$RAIZ/data/.linger-ligado-pelo-instalador" ]; then
  if command -v loginctl >/dev/null 2>&1 && loginctl disable-linger "$USER" >/dev/null 2>&1; then
    rm -f "$RAIZ/data/.linger-ligado-pelo-instalador"
    echo "Linger desligado (tinha sido ligado pelo instalador do CodariaFood)."
  else
    echo "Aviso: nao consegui desligar o linger; rode: loginctl disable-linger $USER"
  fi
fi

if command -v ufw >/dev/null 2>&1; then
  if sudo -n ufw status >/dev/null 2>&1; then
    for faixa in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16; do
      sudo -n ufw delete allow from "$faixa" to any port 3100 proto tcp >/dev/null 2>&1 || true
      sudo -n ufw delete allow from "$faixa" to any port 3101 proto udp >/dev/null 2>&1 || true
    done
    sudo -n ufw delete allow 3100/tcp >/dev/null 2>&1 || true
    sudo -n ufw delete allow 3101/udp >/dev/null 2>&1 || true
    echo "Regras de firewall (ufw) do CodariaFood removidas."
  else
    echo "Aviso: regras do CodariaFood no ufw nao removidas (precisa de senha). Rode: sudo ufw delete allow 3100/tcp; sudo ufw delete allow 3101/udp; e as regras 'allow from <faixa local>' das portas 3100/3101."
  fi
elif command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
  OK_FIREWALL="sim"
  for faixa in 10.0.0.0/8 172.16.0.0/12 192.168.0.0/16 169.254.0.0/16; do
    sudo -n firewall-cmd --permanent --remove-rich-rule="rule family=\"ipv4\" source address=\"$faixa\" port port=\"3100\" protocol=\"tcp\" accept" >/dev/null 2>&1 || OK_FIREWALL=""
    sudo -n firewall-cmd --permanent --remove-rich-rule="rule family=\"ipv4\" source address=\"$faixa\" port port=\"3101\" protocol=\"udp\" accept" >/dev/null 2>&1 || OK_FIREWALL=""
  done
  sudo -n firewall-cmd --permanent --remove-port=3100/tcp >/dev/null 2>&1 || true
  sudo -n firewall-cmd --permanent --remove-port=3101/udp >/dev/null 2>&1 || true
  sudo -n firewall-cmd --reload >/dev/null 2>&1 || OK_FIREWALL=""
  if [ -n "$OK_FIREWALL" ]; then
    echo "Regras de firewall (firewalld) do CodariaFood removidas."
  else
    echo "Aviso: regras do CodariaFood no firewalld podem ter restado (precisa de senha). Remova as rich rules das portas 3100/3101 e rode: sudo firewall-cmd --reload"
  fi
fi

echo "Pronto. Dados e pasta do sistema intactos em $RAIZ."
echo "Para apagar tudo de vez, exclua a pasta do CodariaFood manualmente."
