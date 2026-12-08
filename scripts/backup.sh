#!/usr/bin/env bash
# Respaldo diario cifrado de la base MySQL del SITE (fase 12D).
#
# - Volcado consistente con `--single-transaction` (tablas InnoDB).
# - Cifrado en flujo con OpenSSL AES-256-CBC + PBKDF2: el volcado en claro
#   nunca se escribe en disco.
# - Checksum SHA-256 y metadatos junto al archivo; permisos 0600 y umask 077.
# - Retención desactivada por defecto (`BACKUP_RETENTION_DAYS=0`).
# - Ante error: registra el fallo, ejecuta `BACKUP_FAILURE_HOOK` (si existe) y
#   termina con código distinto de cero para que cron/systemd lo detecten.
#
# Uso típico:
#   BACKUP_ENCRYPTION_KEY_FILE=/etc/site/backup.key \
#   BACKUP_DIR=/var/backups/site \
#   DATABASE_URL=mysql://site:clave@10.0.0.10:3306/site \
#   ./scripts/backup.sh
#
# Variables: ver docs/respaldo-y-restauracion.md.
set -Eeuo pipefail
umask 077

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib/db-common.sh
source "$ROOT_DIR/scripts/lib/db-common.sh"

BACKUP_DIR=${BACKUP_DIR:-$ROOT_DIR/backups}
BACKUP_PREFIX=${BACKUP_PREFIX:-site}
BACKUP_RETENTION_DAYS=${BACKUP_RETENTION_DAYS:-0}
SITE_LOG_FILE=${SITE_LOG_FILE:-$BACKUP_DIR/backup.log}

[[ "$BACKUP_RETENTION_DAYS" =~ ^[0-9]+$ ]] ||
  site_die "BACKUP_RETENTION_DAYS debe ser un entero >= 0."
[[ "$BACKUP_PREFIX" =~ ^[A-Za-z0-9._-]+$ ]] ||
  site_die "BACKUP_PREFIX solo admite letras, números, punto, guion y guion bajo."

mkdir -p "$BACKUP_DIR"
chmod 700 "$BACKUP_DIR" 2>/dev/null || true
: >>"$SITE_LOG_FILE"
chmod 600 "$SITE_LOG_FILE" 2>/dev/null || true

site_load_db_env
site_build_clients
site_load_encryption_key

timestamp=$(date -u +%Y%m%dT%H%M%SZ)
base="${BACKUP_PREFIX}-${MYSQL_DATABASE}-${timestamp}"
target="$BACKUP_DIR/${base}.sql.enc"
partial="$BACKUP_DIR/.${base}.sql.enc.partial"

discard_partial() {
  rm -f -- "$partial" 2>/dev/null || true
}

on_error() {
  local code=$?
  trap - ERR
  discard_partial  site_log ERROR "Respaldo de ${MYSQL_DATABASE} fallido (código ${code})."
  site_log ERROR "Archivo parcial descartado: ${partial}"
  if [[ -n "${BACKUP_FAILURE_HOOK:-}" ]]; then
    # Se evalúa en un subshell: admite argumentos y redirecciones sin alterar
    # el estado del script ni su código de salida.
    if (eval "$BACKUP_FAILURE_HOOK"); then
      site_log INFO "Gancho de fallo ejecutado (BACKUP_FAILURE_HOOK)."
    else
      site_log ERROR "El gancho de fallo (BACKUP_FAILURE_HOOK) también falló."
    fi
  fi
  exit "$code"
}
trap on_error ERR

site_log INFO "Iniciando respaldo de '${MYSQL_DATABASE}' en ${MYSQL_HOST}:${MYSQL_PORT} (usuario ${MYSQL_USER})."
site_log INFO "Cifrado AES-256-CBC · PBKDF2-SHA256 · ${SITE_OPENSSL_ITER} iteraciones · clave desde ${SITE_KEY_SOURCE}."

start=$SECONDS
"${SITE_MYSQLDUMP[@]}" \
  --single-transaction \
  --quick \
  --triggers \
  --no-tablespaces \
  --hex-blob \
  --default-character-set=utf8mb4 \
  --set-gtid-purged=OFF \
  "$MYSQL_DATABASE" |
  openssl enc "${SITE_OPENSSL_CIPHER_ARGS[@]}" "${SITE_OPENSSL_KEY_ARGS[@]}" \
    >"$partial"
elapsed=$((SECONDS - start))

if [[ ! -s "$partial" ]]; then
  discard_partial
  site_die "El respaldo quedó vacío."
fi
header=$(head -c 8 "$partial")
if [[ "$header" != "Salted__" ]]; then
  discard_partial
  site_die "El archivo no tiene la cabecera OpenSSL esperada."
fi
if grep -aq "CREATE TABLE" "$partial"; then
  discard_partial
  site_die "El respaldo contiene texto plano; se descarta."
fi

mv -- "$partial" "$target"
chmod 600 "$target"

bytes=$(wc -c <"$target" | tr -d ' ')
checksum=$(site_sha256_of "$target")
printf '%s  %s\n' "$checksum" "$(basename "$target")" >"$target.sha256"
chmod 600 "$target.sha256"

{
  echo "created_at=$(site_now)"
  echo "database=${MYSQL_DATABASE}"
  echo "host=${MYSQL_HOST}"
  echo "port=${MYSQL_PORT}"
  echo "file=$(basename "$target")"
  echo "bytes=${bytes}"
  echo "sha256=${checksum}"
  echo "cipher=aes-256-cbc"
  echo "kdf=pbkdf2-sha256"
  echo "iterations=${SITE_OPENSSL_ITER}"
  echo "openssl=$(openssl version 2>/dev/null | head -n 1)"
  echo "mysqldump=$("${SITE_MYSQLDUMP[@]}" --version 2>/dev/null | head -n 1)"
  echo "dump_seconds=${elapsed}"
} >"$target.meta"
chmod 600 "$target.meta"

if ((BACKUP_RETENTION_DAYS > 0)); then
  site_log INFO "Aplicando retención de ${BACKUP_RETENTION_DAYS} día(s)."
  while IFS= read -r -d '' old; do
    site_log INFO "Eliminando respaldo vencido $(basename "$old")."
    rm -f -- "$old" "$old.sha256" "$old.meta"
  done < <(
    find "$BACKUP_DIR" -maxdepth 1 -type f -name '*.sql.enc' \
      -mtime +"$BACKUP_RETENTION_DAYS" -print0
  )
else
  site_log INFO "Retención automática desactivada (BACKUP_RETENTION_DAYS=0); no se borra ningún respaldo."
fi

trap - ERR
site_log INFO "Respaldo completado en ${elapsed}s: ${target} (${bytes} bytes)."
site_log INFO "SHA-256: ${checksum}"
