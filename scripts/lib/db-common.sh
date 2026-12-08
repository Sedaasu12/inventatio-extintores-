#!/usr/bin/env bash
# Utilidades compartidas por `scripts/backup.sh` y `scripts/restore.sh`.
# Se carga con `source`; no se ejecuta directamente.
#
# Convenciones:
# - Credenciales: `DATABASE_URL` (se usan host, puerto y usuario; el nombre de
#   base lo decide cada script) o variables `MYSQL_*`.
# - `MYSQL_CONTAINER`: si se define, los clientes `mysql`/`mysqldump` se
#   ejecutan dentro de ese contenedor Docker (desarrollo y despliegues
#   Docker). En un servidor Linux conviene dejar el cliente nativo.
# - La contraseña viaja en `MYSQL_PWD`, nunca como argumento `-p`.

SITE_PROTECTED_DATABASES=(
  site
  site_test
  site_e2e
  site_perf
  mysql
  sys
  performance_schema
  information_schema
)

site_now() {
  date -u +%Y-%m-%dT%H:%M:%SZ
}

# site_log NIVEL MENSAJE...
site_log() {
  local level=$1
  shift
  local line
  line="$(site_now) ${level} $*"
  printf '%s\n' "$line"
  if [[ -n "${SITE_LOG_FILE:-}" ]]; then
    # Un directorio de log no escribible no debe ocultar el mensaje en consola.
    printf '%s\n' "$line" >>"$SITE_LOG_FILE" 2>/dev/null || true
  fi
}

site_die() {
  site_log ERROR "$*"
  exit 1
}

# Decodifica secuencias %XX de una URL (suficiente para usuario/base ASCII).
site_url_decode() {
  printf '%b' "${1//%/\\x}"
}

# Interpreta DATABASE_URL o las variables MYSQL_* y valida lo mínimo.
site_load_db_env() {
  local url=${DATABASE_URL:-}
  if [[ -n "$url" ]]; then
    [[ "$url" == mysql://* ]] ||
      site_die "DATABASE_URL debe comenzar por mysql://"
    local rest=${url#mysql://}
    rest=${rest%%\?*}
    local db_part=${rest##*/}
    local authority=${rest%/*}
    [[ "$db_part" != "$rest" && -n "$db_part" ]] ||
      site_die "DATABASE_URL debe incluir el nombre de la base después de '/'."
    local url_user=''
    local url_pass=''
    if [[ "$authority" == *@* ]]; then
      local userinfo=${authority%@*}
      authority=${authority##*@}
      if [[ "$userinfo" == *:* ]]; then
        url_user=${userinfo%%:*}
        url_pass=${userinfo#*:}
      else
        url_user=$userinfo
      fi
    fi
    local url_host=${authority}
    local url_port=3306
    if [[ "$authority" == *:* ]]; then
      url_host=${authority%:*}
      url_port=${authority##*:}
    fi
    MYSQL_HOST=${MYSQL_HOST:-${url_host:-127.0.0.1}}
    MYSQL_PORT=${MYSQL_PORT:-${url_port:-3306}}
    MYSQL_USER=${MYSQL_USER:-$(site_url_decode "${url_user:-site}")}
    MYSQL_DATABASE=${MYSQL_DATABASE:-$(site_url_decode "$db_part")}
    if [[ -z "${MYSQL_PASSWORD:-}" && -n "$url_pass" ]]; then
      MYSQL_PASSWORD=$(site_url_decode "$url_pass")
    fi
  fi

  MYSQL_HOST=${MYSQL_HOST:-127.0.0.1}
  MYSQL_PORT=${MYSQL_PORT:-3306}
  MYSQL_USER=${MYSQL_USER:-site}
  MYSQL_DATABASE=${MYSQL_DATABASE:-site}

  [[ "$MYSQL_PORT" =~ ^[0-9]+$ ]] ||
    site_die "Puerto MySQL inválido: $MYSQL_PORT"
  [[ "$MYSQL_DATABASE" =~ ^[A-Za-z0-9_]+$ ]] ||
    site_die "Nombre de base inválido: $MYSQL_DATABASE"
  [[ -n "${MYSQL_PASSWORD:-}" ]] ||
    site_die "Falta MYSQL_PASSWORD (o la contraseña dentro de DATABASE_URL)."

  # Los clientes de MySQL leen MYSQL_PWD; así la clave no aparece en `ps`.
  export MYSQL_PWD="$MYSQL_PASSWORD"
}

# Define SITE_MYSQL (cliente) y SITE_MYSQLDUMP (volcado).
site_build_clients() {
  if [[ -n "${MYSQL_CONTAINER:-}" ]]; then
    SITE_MYSQL=(
      docker exec -e "MYSQL_PWD=$MYSQL_PASSWORD" -i "$MYSQL_CONTAINER" mysql
    )
    SITE_MYSQLDUMP=(
      docker exec -e "MYSQL_PWD=$MYSQL_PASSWORD" -i "$MYSQL_CONTAINER" mysqldump
    )
    return
  fi
  command -v mysql >/dev/null 2>&1 ||
    site_die "No se encontró el cliente 'mysql' en PATH."
  command -v mysqldump >/dev/null 2>&1 ||
    site_die "No se encontró 'mysqldump' en PATH."
  SITE_MYSQL=(
    mysql
    "--host=$MYSQL_HOST"
    "--port=$MYSQL_PORT"
    "--user=$MYSQL_USER"
  )
  SITE_MYSQLDUMP=(
    mysqldump
    "--host=$MYSQL_HOST"
    "--port=$MYSQL_PORT"
    "--user=$MYSQL_USER"
  )
}

# Prepara el cifrado. Deja SITE_OPENSSL_CIPHER_ARGS (cifrador + KDF) y
# SITE_OPENSSL_KEY_ARGS (`-pass ...`). La clave nunca se imprime.
site_load_encryption_key() {
  command -v openssl >/dev/null 2>&1 ||
    site_die "No se encontró 'openssl' en PATH."

  SITE_OPENSSL_ITER=${BACKUP_ENCRYPTION_ITER:-200000}
  [[ "$SITE_OPENSSL_ITER" =~ ^[0-9]+$ ]] ||
    site_die "BACKUP_ENCRYPTION_ITER debe ser numérico."
  ((SITE_OPENSSL_ITER >= 10000)) ||
    site_die "BACKUP_ENCRYPTION_ITER debe ser al menos 10000."

  local source=''
  if [[ -n "${BACKUP_ENCRYPTION_KEY_FILE:-}" ]]; then
    [[ -r "$BACKUP_ENCRYPTION_KEY_FILE" ]] ||
      site_die "No se puede leer BACKUP_ENCRYPTION_KEY_FILE."
    source='file'
    SITE_OPENSSL_KEY_ARGS=(-pass "file:$BACKUP_ENCRYPTION_KEY_FILE")
  elif [[ -n "${BACKUP_ENCRYPTION_KEY:-}" ]]; then
    ((${#BACKUP_ENCRYPTION_KEY} >= 32)) ||
      site_die "BACKUP_ENCRYPTION_KEY debe tener al menos 32 caracteres."
    source='env'
    SITE_OPENSSL_KEY_ARGS=(-pass 'env:BACKUP_ENCRYPTION_KEY')
  else
    site_die "Define BACKUP_ENCRYPTION_KEY_FILE (recomendado) o BACKUP_ENCRYPTION_KEY."
  fi

  SITE_OPENSSL_CIPHER_ARGS=(
    -aes-256-cbc
    -salt
    -pbkdf2
    -iter "$SITE_OPENSSL_ITER"
    -md sha256
  )
  SITE_KEY_SOURCE=$source
}

site_sha256_of() {
  local file=$1
  if command -v sha256sum >/dev/null 2>&1; then
    sha256sum "$file" | awk '{print $1}'
  elif command -v shasum >/dev/null 2>&1; then
    shasum -a 256 "$file" | awk '{print $1}'
  else
    site_die "No se encontró sha256sum ni shasum."
  fi
}

# Verifica <archivo>.sha256 (formato "hash  nombre") en su propio directorio.
site_verify_checksum() {
  local file=$1
  local checksum_file="$file.sha256"
  [[ -f "$checksum_file" ]] ||
    site_die "Falta el checksum $checksum_file; no se restaura un archivo sin verificar."
  local expected actual
  expected=$(awk 'NR==1 {print $1}' "$checksum_file")
  [[ "$expected" =~ ^[0-9a-f]{64}$ ]] ||
    site_die "El archivo de checksum no contiene un SHA-256 válido."
  actual=$(site_sha256_of "$file")
  [[ "$actual" == "$expected" ]] ||
    site_die "El SHA-256 no coincide (esperado $expected, obtenido $actual)."
  site_log INFO "Checksum SHA-256 verificado: $actual"
}
