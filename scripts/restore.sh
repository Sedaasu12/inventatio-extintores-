#!/usr/bin/env bash
# Restauración de un respaldo cifrado del SITE (fase 12D).
#
# - Verifica el checksum SHA-256 antes de descifrar.
# - Descifra en flujo hacia `mysql`: nunca escribe texto plano en disco.
# - Solo restaura en la base autorizada por `RESTORE_ALLOW_DB`
#   (por defecto `site_restore`) y exige `--yes`.
# - Restaurar sobre una base protegida (`site`, `site_test`, `site_e2e`,
#   `site_perf`, `mysql`, `sys`, ...) exige además `RESTORE_ALLOW_PROTECTED=1`.
#
# Uso:
#   BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
#   DATABASE_URL=mysql://site:clave@10.0.0.10:3306/site \
#   ./scripts/restore.sh --file /var/backups/site/site-site-....sql.enc \
#                         --target site_restore --yes
#
# Variables: ver docs/respaldo-y-restauracion.md.
set -Eeuo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib/db-common.sh
source "$ROOT_DIR/scripts/lib/db-common.sh"

usage() {
  cat <<'TXT'
Uso: scripts/restore.sh --file <respaldo.sql.enc> --target <base> --yes

  --file    Archivo cifrado; debe existir también <archivo>.sha256.
  --target  Base de datos destino. Por defecto solo se autoriza
            RESTORE_ALLOW_DB (valor inicial: site_restore).
  --yes     Confirma una operación destructiva.

Variables relevantes:
  DATABASE_URL o MYSQL_*          conexión al servidor MySQL
  BACKUP_ENCRYPTION_KEY_FILE      archivo 0600 con la clave (recomendado)
  BACKUP_ENCRYPTION_KEY           alternativa por variable de entorno
  RESTORE_ALLOW_DB                base destino autorizada (def. site_restore)
  RESTORE_ALLOW_PROTECTED=1       permite una base protegida (p. ej. site)
  RESTORE_DROP_EXISTING=1         elimina la base destino antes de restaurar
  RESTORE_GRANT_USER              usuario de la aplicación al que se otorgan
                                  permisos sobre la base restaurada
  RESTORE_GRANT_HOST              host de ese usuario (def. %)
  RESTORE_FAILURE_HOOK            comando a ejecutar si la restauración falla
TXT
}

FILE=''
TARGET=''
CONFIRM=0
while (($# > 0)); do
  case "$1" in
    --file)
      [[ $# -ge 2 && -n "${2:-}" ]] || site_die "Falta el valor de --file."
      FILE=$2
      shift 2
      ;;
    --target)
      [[ $# -ge 2 && -n "${2:-}" ]] || site_die "Falta el valor de --target."
      TARGET=$2
      shift 2
      ;;
    --yes)
      CONFIRM=1
      shift
      ;;
    -h | --help)
      usage
      exit 0
      ;;
    *)
      site_die "Argumento desconocido: $1 (usa --help)."
      ;;
  esac
done

SITE_LOG_FILE=${SITE_LOG_FILE:-$(dirname "${FILE:-.}")/restore.log}

on_error() {
  local code=$?
  trap - ERR
  site_log ERROR "Restauración fallida (código ${code})."
  if [[ -n "${RESTORE_FAILURE_HOOK:-}" ]]; then
    # Igual que en el respaldo: subshell aislado, sin invocar otro bash.
    if (eval "$RESTORE_FAILURE_HOOK"); then
      site_log INFO "Gancho de fallo ejecutado (RESTORE_FAILURE_HOOK)."
    else
      site_log ERROR "El gancho de fallo (RESTORE_FAILURE_HOOK) también falló."
    fi
  fi
  exit "$code"
}
trap on_error ERR

[[ -n "$FILE" ]] || site_die "Falta --file."
[[ -n "$TARGET" ]] || site_die "Falta --target."
[[ -f "$FILE" ]] || site_die "No existe el archivo $FILE."
[[ "$TARGET" =~ ^[A-Za-z0-9_]+$ ]] ||
  site_die "Nombre de base destino inválido: $TARGET"

allowed_target=${RESTORE_ALLOW_DB:-site_restore}
[[ "$TARGET" == "$allowed_target" ]] ||
  site_die "La base destino '$TARGET' no está autorizada. Define RESTORE_ALLOW_DB='$TARGET' explícitamente."

for protected in "${SITE_PROTECTED_DATABASES[@]}"; do
  if [[ "$TARGET" == "$protected" ]]; then
    [[ "${RESTORE_ALLOW_PROTECTED:-0}" == "1" ]] ||
      site_die "'$TARGET' es una base protegida. Define RESTORE_ALLOW_PROTECTED=1 si la restauración es intencional."
  fi
done

((CONFIRM == 1)) ||
  site_die "Operación destructiva: repite con --yes cuando estés seguro."

site_load_db_env
site_build_clients
site_load_encryption_key

site_log INFO "Verificando el respaldo antes de descifrar."
site_verify_checksum "$FILE"

site_log INFO "Conexión ${MYSQL_USER}@${MYSQL_HOST}:${MYSQL_PORT}. La base de DATABASE_URL se ignora; destino: '${TARGET}'."
site_log INFO "Clave desde ${SITE_KEY_SOURCE}; AES-256-CBC con PBKDF2-SHA256."

if [[ "${RESTORE_DROP_EXISTING:-0}" == "1" ]]; then
  site_log WARN "RESTORE_DROP_EXISTING=1: se eliminará la base '${TARGET}' si existe."
  "${SITE_MYSQL[@]}" -e "DROP DATABASE IF EXISTS \`${TARGET}\`;"
fi
"${SITE_MYSQL[@]}" -e \
  "CREATE DATABASE IF NOT EXISTS \`${TARGET}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;"

start=$SECONDS
openssl enc -d "${SITE_OPENSSL_CIPHER_ARGS[@]}" "${SITE_OPENSSL_KEY_ARGS[@]}" \
  -in "$FILE" |
  "${SITE_MYSQL[@]}" --default-character-set=utf8mb4 --database="$TARGET"
elapsed=$((SECONDS - start))

tables=$("${SITE_MYSQL[@]}" -N -B --database="$TARGET" -e \
  "SELECT COUNT(*) FROM information_schema.tables WHERE table_schema = DATABASE();")
migrations=$("${SITE_MYSQL[@]}" -N -B --database="$TARGET" -e \
  "SELECT COUNT(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;")

if [[ -n "${RESTORE_GRANT_USER:-}" ]]; then
  [[ "$RESTORE_GRANT_USER" =~ ^[A-Za-z0-9_.-]+$ ]] ||
    site_die "RESTORE_GRANT_USER contiene caracteres no permitidos."
  grant_host=${RESTORE_GRANT_HOST:-%}
  [[ "$grant_host" =~ ^[A-Za-z0-9_.:%-]+$ ]] ||
    site_die "RESTORE_GRANT_HOST contiene caracteres no permitidos."
  site_log INFO "Otorgando permisos a '${RESTORE_GRANT_USER}'@'${grant_host}' sobre '${TARGET}'."
  "${SITE_MYSQL[@]}" -e \
    "GRANT ALL PRIVILEGES ON \`${TARGET}\`.* TO '${RESTORE_GRANT_USER}'@'${grant_host}'; FLUSH PRIVILEGES;"
fi

trap - ERR
site_log INFO "Restauración completada en ${elapsed}s en '${TARGET}': ${tables} tablas, ${migrations} migración(es) aplicada(s)."
site_log INFO "Siguiente paso: ejecutar 'npx prisma migrate status' contra la base restaurada y probar la aplicación."
