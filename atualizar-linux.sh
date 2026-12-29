#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
ATUAL="$(pwd)"
PORTA="${CODARIAFOOD_PORTA:-3100}"

localizar_instalacao() {
  local candidato=""
  if command -v systemctl >/dev/null 2>&1; then
    candidato="$(systemctl --user show codariafood.service -p WorkingDirectory --value 2>/dev/null || true)"
    if [ -n "$candidato" ] && [ -d "$candidato" ]; then echo "$candidato"; return; fi
  fi
  local area=""
  if command -v xdg-user-dir >/dev/null 2>&1; then
    area="$(xdg-user-dir DESKTOP 2>/dev/null || true)"
  fi
  for arquivo in "$HOME/.local/share/applications/codariafood.desktop" ${area:+"$area/CodariaFood.desktop"} "$HOME/Desktop/CodariaFood.desktop" "$HOME/.config/autostart/codariafood.desktop"; do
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
mkdir -p "$DESTINO/data" "$DESTINO/.atualizacao"
LOG="$DESTINO/data/codariafood.log"

registrar() {
  echo "$1"
  printf '[%s] %s\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$1" >> "$LOG" 2>/dev/null || true
}

validar_pacote() {
  local pasta="$1"
  local faltando=""
  [ -f "$pasta/server.js" ] || faltando="$faltando server.js"
  [ -f "$pasta/pacote-pronto.json" ] || faltando="$faltando pacote-pronto.json"
  [ -f "$pasta/node_modules/next/package.json" ] || faltando="$faltando node_modules/next"
  [ -f "$pasta/node_modules/react/package.json" ] || faltando="$faltando node_modules/react"
  [ -f "$pasta/scripts/iniciar.mjs" ] || faltando="$faltando scripts/iniciar.mjs"
  [ -f "$pasta/instalar-linux.sh" ] || faltando="$faltando instalar-linux.sh"
  if [ -n "$faltando" ]; then
    echo "ERRO: pacote novo incompleto, sem:$faltando. Nada foi encerrado nem alterado; o caixa segue na versao atual." >&2
    exit 1
  fi
  if command -v node >/dev/null 2>&1; then
    local build=""
    build="$(node -p "try{JSON.parse(require('fs').readFileSync(process.argv[1],'utf8')).build_id||''}catch{''}" "$pasta/pacote-pronto.json")"
    if [ -z "$build" ]; then
      echo "ERRO: pacote-pronto.json do pacote novo sem build_id. Nada foi encerrado nem alterado." >&2
      exit 1
    fi
    registrar "Pacote novo validado antes de encerrar o servidor (build $build, completo)."
  fi
}

validar_destino() {
  case "$FONTE/" in
    "$DESTINO/"*) if [ "$FONTE" != "$DESTINO" ]; then echo "ERRO: pacote novo dentro da pasta instalada; descompacte em outra pasta. Nada foi alterado." >&2; exit 1; fi ;;
  esac
  case "$DESTINO/" in
    "$FONTE/"*) if [ "$FONTE" != "$DESTINO" ]; then echo "ERRO: pasta instalada dentro do pacote novo; confira os caminhos. Nada foi alterado." >&2; exit 1; fi ;;
  esac
  if [ -d "$DESTINO/.git" ]; then return; fi
  local itens=""
  itens="$(find "$DESTINO" -mindepth 1 -maxdepth 1 ! -name data ! -name .env.local ! -name .atualizacao | head -n 1)"
  if [ -z "$itens" ]; then return; fi
  if [ -f "$DESTINO/pacote-pronto.json" ] || { [ -f "$DESTINO/server.js" ] && [ -f "$DESTINO/scripts/iniciar.mjs" ]; }; then
    return
  fi
  echo "ERRO: a pasta de destino ($DESTINO) nao parece uma instalacao do CodariaFood. Nada foi encerrado, apagado ou alterado." >&2
  exit 1
}

encerrar_servidor() {
  local pasta_script="$1"
  registrar "Encerramento forcado de servidor antigo do CodariaFood iniciado (atualizacao)."
  if command -v systemctl >/dev/null 2>&1; then
    local pasta_servico=""
    pasta_servico="$(systemctl --user show codariafood.service -p WorkingDirectory --value 2>/dev/null || true)"
    if [ "$pasta_servico" = "$DESTINO" ]; then
      systemctl --user stop codariafood.service >/dev/null 2>&1 || true
    fi
  fi
  local script="$pasta_script/scripts/encerrar-servidor-antigo.mjs"
  [ -f "$script" ] || script="$DESTINO/scripts/encerrar-servidor-antigo.mjs"
  if command -v node >/dev/null 2>&1 && [ -f "$script" ]; then
    CODARIAFOOD_PORTA="$PORTA" node "$script" --raiz "$DESTINO" --motivo "atualizacao Linux"
    return
  fi
  local padrao=""
  padrao="$(printf '%s' "$DESTINO" | sed 's/[.[\*^$()+?{|]/\\&/g')"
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
    echo "A porta $PORTA continua ocupada. Encerre o servidor antigo e rode de novo; a atualizacao nao continua com codigo velho no ar." >&2
    exit 1
  fi
  registrar "Servidor antigo encerrado forcadamente ou nenhum estava de pe; porta $PORTA livre."
}

mover_entradas() {
  local origem="$1"
  local destino="$2"
  mkdir -p "$destino"
  local caminho=""
  local nome=""
  for caminho in "$origem"/* "$origem"/.[!.]*; do
    [ -e "$caminho" ] || continue
    nome="$(basename "$caminho")"
    case "$nome" in
      data|.env.local|.atualizacao) continue ;;
    esac
    if [ -e "$destino/$nome" ]; then
      mv "$destino/$nome" "$destino/$nome.conflito-$(date -u +%Y%m%d%H%M%S)-$$"
    fi
    mv "$caminho" "$destino/$nome"
  done
}

gravar_journal_manual() {
  local fase="$1"
  local anterior="$2"
  local staging="$3"
  printf '{\n  "fase": "%s",\n  "anterior": "%s",\n  "staging": "%s",\n  "fonte": "%s",\n  "destino": "%s",\n  "em": "%s"\n}\n' \
    "$fase" "$anterior" "$staging" "$FONTE" "$DESTINO" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" \
    > "$DESTINO/.atualizacao/journal-manual.json.tmp-$$"
  mv "$DESTINO/.atualizacao/journal-manual.json.tmp-$$" "$DESTINO/.atualizacao/journal-manual.json"
}

echo "Atualizando o CodariaFood sem apagar seus dados..."
echo "Pacote novo: $FONTE"
echo "Pasta instalada: $DESTINO"

if [ -f "$FONTE/pacote-pronto.json" ] && [ -f "$FONTE/server.js" ]; then
  validar_pacote "$FONTE"
  validar_destino
  if [ "$FONTE" = "$DESTINO" ]; then
    registrar "Pacote novo ja esta na pasta instalada; sem copia anterior para rollback automatico. Validando e instalando."
    cd "$DESTINO"
    chmod +x instalar-linux.sh atualizar-linux.sh desinstalar-linux.sh 2>/dev/null || true
    CODARIAFOOD_PORTA="$PORTA" bash ./instalar-linux.sh
    exit 0
  fi
  CARIMBO="$(date -u +%Y%m%d%H%M%S)-$$"
  STAGING="$DESTINO/.atualizacao/nova-manual-$CARIMBO"
  ANTERIOR="$DESTINO/.atualizacao/anterior-manual-$CARIMBO"
  mkdir -p "$STAGING" "$ANTERIOR"
  gravar_journal_manual "preparando" "$ANTERIOR" "$STAGING"
  (cd "$FONTE" && tar --exclude=./data --exclude=./.env.local --exclude=./.atualizacao -cf - .) | tar -xf - -C "$STAGING"
  validar_pacote "$STAGING"
  chmod +x "$STAGING/instalar-linux.sh" "$STAGING/atualizar-linux.sh" "$STAGING/desinstalar-linux.sh" 2>/dev/null || true
  registrar "Copia do pacote novo preparada e validada em $STAGING; so agora o servidor antigo e encerrado."
  gravar_journal_manual "validada" "$ANTERIOR" "$STAGING"
  encerrar_servidor "$STAGING"
  gravar_journal_manual "movendo-anterior" "$ANTERIOR" "$STAGING"
  mover_entradas "$DESTINO" "$ANTERIOR"
  gravar_journal_manual "movendo-nova" "$ANTERIOR" "$STAGING"
  mover_entradas "$STAGING" "$DESTINO"
  chmod +x "$DESTINO/instalar-linux.sh" "$DESTINO/atualizar-linux.sh" "$DESTINO/desinstalar-linux.sh" 2>/dev/null || true
  gravar_journal_manual "aguardando-health" "$ANTERIOR" "$STAGING"
  registrar "Arquivos novos no lugar. Versao anterior guardada em $ANTERIOR; pasta data mantida como estava."
  cd "$DESTINO"
  if CODARIAFOOD_PORTA="$PORTA" bash ./instalar-linux.sh; then
    gravar_journal_manual "concluida" "$ANTERIOR" "$STAGING"
    registrar "Atualizacao manual concluida e confirmada pelo health. Anterior guardado em $ANTERIOR."
    exit 0
  fi
  registrar "Versao nova nao confirmou o health; voltando para a anterior guardada em $ANTERIOR, sem apagar dados."
  encerrar_servidor "$ANTERIOR" || true
  FALHOU="$DESTINO/.atualizacao/falhou-manual-$CARIMBO"
  mkdir -p "$FALHOU"
  mover_entradas "$DESTINO" "$FALHOU"
  mover_entradas "$ANTERIOR" "$DESTINO"
  chmod +x "$DESTINO/instalar-linux.sh" "$DESTINO/atualizar-linux.sh" "$DESTINO/desinstalar-linux.sh" 2>/dev/null || true
  gravar_journal_manual "revertida" "$ANTERIOR" "$STAGING"
  cd "$DESTINO"
  if CODARIAFOOD_PORTA="$PORTA" bash ./instalar-linux.sh; then
    registrar "Rollback concluido: versao anterior respondendo de novo. Codigo que falhou guardado em $FALHOU."
  else
    registrar "ERRO: rollback restaurou os arquivos anteriores, mas o servidor anterior nao confirmou health. Veja $LOG."
  fi
  exit 1
fi

validar_destino
cd "$DESTINO"
HEAD_ANTERIOR=""
if [ -d .git ]; then
  HEAD_ANTERIOR="$(git rev-parse HEAD 2>/dev/null || true)"
  git pull --ff-only
fi
if [ -f package-lock.json ]; then npm ci; else npm install; fi
if ! npm run build; then
  registrar "Build novo falhou antes de encerrar o servidor; nada foi trocado."
  if [ -n "$HEAD_ANTERIOR" ]; then
    git reset --hard "$HEAD_ANTERIOR" || true
    npm run build || true
  fi
  exit 1
fi
if CODARIAFOOD_PORTA="$PORTA" bash ./instalar-linux.sh; then
  exit 0
fi
registrar "Instalacao da versao nova nao confirmou health; tentando voltar o codigo anterior."
if [ -n "$HEAD_ANTERIOR" ]; then
  encerrar_servidor "$DESTINO" || true
  git reset --hard "$HEAD_ANTERIOR" || true
  if [ -f package-lock.json ]; then npm ci || true; else npm install || true; fi
  npm run build || true
  CODARIAFOOD_PORTA="$PORTA" bash ./instalar-linux.sh || true
fi
exit 1
