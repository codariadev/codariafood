#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ATUAL="$(pwd)"

localizar_instalacao() {
  local candidato=""
  if command -v systemctl >/dev/null 2>&1; then
    candidato="$(systemctl --user show codariafood.service -p WorkingDirectory --value 2>/dev/null || true)"
    if [ -n "$candidato" ] && [ -d "$candidato" ]; then echo "$candidato"; return; fi
  fi
  for arquivo in "$HOME/.local/share/applications/codariafood.desktop" "$HOME/Desktop/CodariaFood.desktop" "$HOME/.config/autostart/codariafood.desktop"; do
    if [ -f "$arquivo" ]; then
      candidato="$(sed -n 's/^Path=//p' "$arquivo" | head -n 1)"
      if [ -n "$candidato" ] && [ -d "$candidato" ]; then echo "$candidato"; return; fi
    fi
  done
  echo ""
}

NOVO="${1:-}"
DESTINO_ARG="${2:-}"
if [ -n "$NOVO" ]; then
  FONTE="$(cd "$NOVO" && pwd)"
  DESTINO="${DESTINO_ARG:-$ATUAL}"
elif [ -f pacote-pronto.json ] && [ -f server.js ]; then
  FONTE="$ATUAL"
  EXISTENTE="$(localizar_instalacao)"
  DESTINO="${DESTINO_ARG:-${EXISTENTE:-$FONTE}}"
else
  FONTE="$ATUAL"
  DESTINO="${DESTINO_ARG:-$ATUAL}"
fi
DESTINO="$(mkdir -p "$DESTINO" && cd "$DESTINO" && pwd)"
mkdir -p "$DESTINO/data"
LOG="$DESTINO/data/codariafood.log"

registrar() {
  echo "$1"
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$LOG" 2>/dev/null || true
}

encerrar_servidor_antigo() {
  registrar "Encerramento forcado de servidor antigo do CodariaFood iniciado (atualizacao)."
  if command -v systemctl >/dev/null 2>&1; then
    systemctl --user stop codariafood.service >/dev/null 2>&1 || true
  fi
  local script="$FONTE/scripts/encerrar-servidor-antigo.mjs"
  [ -f "$script" ] || script="$DESTINO/scripts/encerrar-servidor-antigo.mjs"
  if command -v node >/dev/null 2>&1 && [ -f "$script" ]; then
    node "$script" --raiz "$DESTINO" --motivo "atualizacao Linux"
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

echo "Atualizando o CodariaFood sem apagar seus dados..."
echo "Pacote novo: $FONTE"
echo "Pasta instalada: $DESTINO"

# Regra permanente: toda atualizacao encerra forcadamente qualquer servidor
# antigo do Food antes de copiar, compilar ou subir o novo, sem excecao.
encerrar_servidor_antigo

if [ -f "$FONTE/pacote-pronto.json" ] && [ -f "$FONTE/server.js" ]; then
  if [ "$FONTE" != "$DESTINO" ]; then
    if [ ! -d "$DESTINO/.git" ]; then
      find "$DESTINO" -mindepth 1 -maxdepth 1 ! -name data ! -name .env.local -exec rm -rf {} +
    fi
    (cd "$FONTE" && tar --exclude=./data -cf - .) | tar -xf - -C "$DESTINO"
    registrar "Arquivos novos copiados para a pasta instalada. A pasta data foi mantida como estava."
  else
    registrar "Pacote novo ja esta na pasta instalada; seguindo para registrar e subir o build novo."
  fi
  cd "$DESTINO"
  ./instalar-linux.sh
  exit 0
fi

cd "$DESTINO"
if [ -d .git ]; then git pull --ff-only; fi
if [ -f package-lock.json ]; then npm ci; else npm install; fi
npm run build
./instalar-linux.sh
