#!/usr/bin/env bash
set -euo pipefail

echo "Removendo o inicio automatico e os atalhos do CodariaFood."
echo "Seus dados e a pasta do sistema NAO serao apagados."
if command -v systemctl >/dev/null 2>&1; then
  systemctl --user disable --now codariafood.service >/dev/null 2>&1 || true
  systemctl --user daemon-reload >/dev/null 2>&1 || true
fi
rm -f "$HOME/.config/systemd/user/codariafood.service"
rm -f "$HOME/.config/autostart/codariafood.desktop"
rm -f "$HOME/.local/share/applications/codariafood.desktop"
rm -f "$HOME/Desktop/CodariaFood.desktop"
echo "Pronto. Para apagar tudo de vez, exclua a pasta do CodariaFood manualmente."
