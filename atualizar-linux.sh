#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
RAIZ="$(pwd)"
echo "Atualizando o CodariaFood sem apagar seus dados..."

reiniciar() {
  if command -v systemctl >/dev/null 2>&1 && systemctl --user is-enabled codariafood.service >/dev/null 2>&1; then
    systemctl --user restart codariafood.service
    echo "Sistema atualizado e reiniciado."
  else
    echo "Sistema atualizado. Feche e abra de novo para usar a versao nova."
  fi
}

NOVO="${1:-}"
if [ -n "$NOVO" ]; then
  if [ ! -f "$NOVO/pacote-pronto.json" ] || [ ! -f "$NOVO/server.js" ]; then
    echo "A pasta informada nao e um pacote pronto do CodariaFood: $NOVO"
    exit 1
  fi
  if command -v systemctl >/dev/null 2>&1 && systemctl --user is-active codariafood.service >/dev/null 2>&1; then
    systemctl --user stop codariafood.service
  fi
  (cd "$NOVO" && tar --exclude=./data -cf - .) | tar -xf - -C "$RAIZ"
  echo "Arquivos novos copiados. A pasta data foi mantida como estava."
  reiniciar
  exit 0
fi

if [ -f pacote-pronto.json ] && [ -f server.js ]; then
  echo "Este e o pacote ja compilado. Para atualizar, descompacte o pacote novo"
  echo "em outra pasta e rode: ./atualizar-linux.sh /caminho/da/pasta-nova"
  echo "Seus dados da pasta data nao sao tocados."
  exit 0
fi

if [ -d .git ]; then git pull --ff-only; fi
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build
reiniciar
