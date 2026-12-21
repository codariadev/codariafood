#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "Atualizando o CodariaFood sem apagar seus dados..."
if [ -d .git ]; then git pull --ff-only; fi
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build
if command -v systemctl >/dev/null 2>&1 && systemctl --user is-enabled codariafood.service >/dev/null 2>&1; then
  systemctl --user restart codariafood.service
  echo "Sistema atualizado e reiniciado."
else
  echo "Sistema atualizado. Feche e abra de novo para usar a versao nova."
fi
