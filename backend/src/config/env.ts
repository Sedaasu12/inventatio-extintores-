import { resolve } from 'node:path';

export type NodeEnv = 'development' | 'test' | 'production';
export type MailTransportKind = 'memory' | 'smtp';

export interface AppEnv {
  nodeEnv: NodeEnv;
  port: number;
  databaseUrl: string;
  timezone: string;
  uploadsDir: string;
  jwtAccessSecret: string;
  accessTokenTtlSeconds: number;
  refreshTokenTtlSeconds: number;
  cookieSecure: boolean;
  corsOrigins: string[];
  trustProxyHops: number;
  forceHttps: boolean;
  publicOrigin: string | null;
  loginRateLimit: number;
  loginRateWindowSeconds: number;
  qrRateLimitUser: number;
  qrRateLimitIp: number;
  qrRateLimitWindowSeconds: number;
  mailTransport: MailTransportKind;
  mailHost: string | null;
  mailPort: number;
  mailSecure: boolean;
  mailUser: string | null;
  mailPassword: string | null;
  mailFrom: string;
  mailMaxAttempts: number;
  mailSchedulerEnabled: boolean;
}

const DEFAULT_PORT = 3000;
const DEFAULT_TIMEZONE = 'America/Lima';
const DEFAULT_UPLOADS_DIR = 'uploads';
const DEVELOPMENT_DATABASE_URL = 'mysql://site:site@localhost:3306/site';
const DEVELOPMENT_JWT_SECRET = 'development-only-secret-change-me-please';
const DEFAULT_ACCESS_TOKEN_TTL_SECONDS = 15 * 60;
const DEFAULT_REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
const DEFAULT_CORS_ORIGINS = ['http://localhost:4200'];
const DEFAULT_LOGIN_RATE_LIMIT = 5;
const DEFAULT_LOGIN_RATE_WINDOW_SECONDS = 60;
const DEFAULT_QR_RATE_LIMIT_USER = 60;
const DEFAULT_QR_RATE_LIMIT_IP = 300;
const DEFAULT_QR_RATE_WINDOW_SECONDS = 60;
const DEFAULT_MAIL_PORT = 587;
const DEFAULT_MAIL_FROM = 'SITE <no-reply@site.local>';
const DEFAULT_MAIL_MAX_ATTEMPTS = 3;
const MIN_PRODUCTION_SECRET_LENGTH = 32;

function fail(message: string): never {
  throw new Error(`Invalid environment configuration: ${message}`);
}

function parseNodeEnv(value: string | undefined): NodeEnv {
  if (value === undefined || value.trim() === '') {
    return 'development';
  }
  if (value === 'development' || value === 'test' || value === 'production') {
    return value;
  }
  return fail(
    `NODE_ENV must be development, test or production (received "${value}")`,
  );
}

function parsePort(value: string | undefined): number {
  if (value === undefined || value.trim() === '') {
    return DEFAULT_PORT;
  }
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fail(
      `PORT must be an integer between 1 and 65535 (received "${value}")`,
    );
  }
  return port;
}

function parseDatabaseUrl(value: string | undefined, nodeEnv: NodeEnv): string {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    if (nodeEnv === 'production') {
      return fail('DATABASE_URL is required in production');
    }
    return DEVELOPMENT_DATABASE_URL;
  }
  if (!candidate.startsWith('mysql://')) {
    return fail('DATABASE_URL must use the mysql:// scheme');
  }
  return candidate;
}

function parseTimezone(value: string | undefined): string {
  const timezone = value?.trim() ?? '';
  return timezone === '' ? DEFAULT_TIMEZONE : timezone;
}

/**
 * Directorio raíz de adjuntos. Se resuelve a ruta absoluta para que la ruta de
 * almacenamiento no dependa del directorio de trabajo del proceso.
 */
function parseUploadsDir(value: string | undefined): string {
  const candidate = value?.trim() ?? '';
  return resolve(candidate === '' ? DEFAULT_UPLOADS_DIR : candidate);
}

/**
 * Acepta segundos o un sufijo s/m/h/d, por ejemplo `900`, `15m` o `7d`.
 */
export function parseDurationSeconds(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return fallback;
  }

  const match = /^(\d+)([smhd])?$/.exec(candidate);
  if (match === null) {
    return fail(
      `${name} must be a positive integer with optional s/m/h/d suffix (received "${value}")`,
    );
  }

  const amount = Number(match[1]);
  if (!Number.isInteger(amount) || amount <= 0) {
    return fail(`${name} must be greater than zero`);
  }

  const unit = match[2] ?? 's';
  const factor =
    unit === 's' ? 1 : unit === 'm' ? 60 : unit === 'h' ? 3600 : 86400;
  return amount * factor;
}

function parseBoolean(
  value: string | undefined,
  fallback: boolean,
  name: string,
): boolean {
  const candidate = value?.trim().toLowerCase() ?? '';
  if (candidate === '') {
    return fallback;
  }
  if (candidate === 'true' || candidate === '1') {
    return true;
  }
  if (candidate === 'false' || candidate === '0') {
    return false;
  }
  return fail(`${name} must be true or false (received "${value}")`);
}

function parseCorsOrigins(value: string | undefined): string[] {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return DEFAULT_CORS_ORIGINS;
  }
  const origins = candidate
    .split(',')
    .map((origin) => origin.trim())
    .filter((origin) => origin.length > 0);
  if (origins.length === 0) {
    return fail('CORS_ORIGINS must contain at least one origin');
  }

  return origins.map((origin) => {
    let url: URL;
    try {
      url = new URL(origin);
    } catch {
      return fail(
        `CORS_ORIGINS contains an invalid origin (received "${origin}")`,
      );
    }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') {
      return fail(
        `CORS_ORIGINS must use http:// or https:// (received "${origin}")`,
      );
    }
    if (url.origin !== origin) {
      return fail(
        `CORS_ORIGINS entries must be origins without path (received "${origin}")`,
      );
    }
    return url.origin;
  });
}

function parsePositiveInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return fallback;
  }
  const parsed = Number(candidate);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    return fail(`${name} must be a positive integer (received "${value}")`);
  }
  return parsed;
}

function parseNonNegativeInteger(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return fallback;
  }
  const parsed = Number(candidate);
  if (!Number.isInteger(parsed) || parsed < 0) {
    return fail(`${name} must be a non-negative integer (received "${value}")`);
  }
  return parsed;
}

function parseCookieSecure(
  value: string | undefined,
  nodeEnv: NodeEnv,
): boolean {
  const secure = parseBoolean(value, nodeEnv === 'production', 'COOKIE_SECURE');
  if (nodeEnv === 'production' && !secure) {
    return fail('COOKIE_SECURE must be true in production');
  }
  return secure;
}

/**
 * `PUBLIC_ORIGIN` es el origen canónico usado para redirigir HTTP a HTTPS.
 * Debe ser un origen, sin ruta, para no construir redirecciones abiertas.
 */
function parsePublicOrigin(value: string | undefined): string | null {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return null;
  }

  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return fail(`PUBLIC_ORIGIN must be a valid URL (received "${value}")`);
  }

  if (url.protocol !== 'https:') {
    return fail('PUBLIC_ORIGIN must use the https:// scheme');
  }
  if (url.pathname !== '/' || url.search !== '' || url.hash !== '') {
    return fail('PUBLIC_ORIGIN must contain only the scheme and host');
  }
  return url.origin;
}

function parseJwtSecret(value: string | undefined, nodeEnv: NodeEnv): string {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    if (nodeEnv === 'production') {
      return fail('JWT_ACCESS_SECRET is required in production');
    }
    return DEVELOPMENT_JWT_SECRET;
  }
  if (
    nodeEnv === 'production' &&
    candidate.length < MIN_PRODUCTION_SECRET_LENGTH
  ) {
    return fail(
      `JWT_ACCESS_SECRET must have at least ${MIN_PRODUCTION_SECRET_LENGTH} characters in production`,
    );
  }
  return candidate;
}

/**
 * En producción el correo real es obligatorio; desarrollo y pruebas usan un
 * transporte en memoria para no depender de un servidor SMTP.
 */
function parseMailTransport(
  value: string | undefined,
  nodeEnv: NodeEnv,
): MailTransportKind {
  const candidate = value?.trim().toLowerCase() ?? '';
  if (candidate === '') {
    return nodeEnv === 'production' ? 'smtp' : 'memory';
  }
  if (candidate === 'memory') {
    if (nodeEnv === 'production') {
      return fail('MAIL_TRANSPORT must be smtp in production');
    }
    return 'memory';
  }
  if (candidate === 'smtp') {
    return 'smtp';
  }
  return fail(`MAIL_TRANSPORT must be memory or smtp (received "${value}")`);
}

function parseMailHost(
  value: string | undefined,
  transport: MailTransportKind,
): string | null {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    if (transport === 'smtp') {
      return fail('MAIL_HOST is required when MAIL_TRANSPORT is smtp');
    }
    return null;
  }
  return candidate;
}

function parseMailPort(value: string | undefined): number {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return DEFAULT_MAIL_PORT;
  }
  const port = Number(candidate);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    return fail(
      `MAIL_PORT must be an integer between 1 and 65535 (received "${value}")`,
    );
  }
  return port;
}

function parseMailFrom(
  value: string | undefined,
  nodeEnv: NodeEnv,
  transport: MailTransportKind,
): string {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    if (transport === 'smtp' && nodeEnv === 'production') {
      return fail('MAIL_FROM is required in production');
    }
    return DEFAULT_MAIL_FROM;
  }
  if (!/^[^@\s]+@[^@\s]+$/.test(candidate) && !candidate.includes('<')) {
    return fail(
      'MAIL_FROM must be an email address or "Name <address>" (received invalid value)',
    );
  }
  return candidate;
}

function parseMailCredential(
  user: string | undefined,
  password: string | undefined,
): { user: string | null; password: string | null } {
  const userValue = user?.trim() ?? '';
  const passwordValue = password?.trim() ?? '';
  if (userValue === '' && passwordValue === '') {
    return { user: null, password: null };
  }
  if (userValue === '' || passwordValue === '') {
    return fail('MAIL_USER and MAIL_PASSWORD must be provided together');
  }
  return { user: userValue, password: passwordValue };
}

/**
 * Reads and validates the process environment.
 * Never logs or returns secrets; only validates their shape.
 */
export function loadEnv(source: NodeJS.ProcessEnv = process.env): AppEnv {
  const nodeEnv = parseNodeEnv(source.NODE_ENV);
  const databaseUrl = parseDatabaseUrl(source.DATABASE_URL, nodeEnv);
  const jwtAccessSecret = parseJwtSecret(source.JWT_ACCESS_SECRET, nodeEnv);
  const forceHttps = parseBoolean(
    source.HTTPS_REDIRECT,
    nodeEnv === 'production',
    'HTTPS_REDIRECT',
  );
  const publicOrigin = parsePublicOrigin(source.PUBLIC_ORIGIN);
  if (nodeEnv === 'production' && forceHttps && publicOrigin === null) {
    return fail(
      'PUBLIC_ORIGIN is required in production when HTTPS_REDIRECT is enabled',
    );
  }

  const mailTransport = parseMailTransport(source.MAIL_TRANSPORT, nodeEnv);
  const mailHost = parseMailHost(source.MAIL_HOST, mailTransport);
  const mailCredentials = parseMailCredential(
    source.MAIL_USER,
    source.MAIL_PASSWORD,
  );

  return {
    nodeEnv,
    port: parsePort(source.PORT),
    databaseUrl,
    timezone: parseTimezone(source.TZ),
    uploadsDir: parseUploadsDir(source.UPLOADS_DIR),
    jwtAccessSecret,
    accessTokenTtlSeconds: parseDurationSeconds(
      source.ACCESS_TOKEN_TTL,
      DEFAULT_ACCESS_TOKEN_TTL_SECONDS,
      'ACCESS_TOKEN_TTL',
    ),
    refreshTokenTtlSeconds: parseDurationSeconds(
      source.REFRESH_TOKEN_TTL,
      DEFAULT_REFRESH_TOKEN_TTL_SECONDS,
      'REFRESH_TOKEN_TTL',
    ),
    cookieSecure: parseCookieSecure(source.COOKIE_SECURE, nodeEnv),
    corsOrigins: parseCorsOrigins(source.CORS_ORIGINS),
    trustProxyHops: parseNonNegativeInteger(
      source.TRUST_PROXY_HOPS,
      nodeEnv === 'production' ? 1 : 0,
      'TRUST_PROXY_HOPS',
    ),
    forceHttps,
    publicOrigin,
    loginRateLimit: parsePositiveInteger(
      source.RATE_LIMIT_LOGIN,
      DEFAULT_LOGIN_RATE_LIMIT,
      'RATE_LIMIT_LOGIN',
    ),
    loginRateWindowSeconds: parsePositiveInteger(
      source.RATE_LIMIT_LOGIN_WINDOW_SECONDS,
      DEFAULT_LOGIN_RATE_WINDOW_SECONDS,
      'RATE_LIMIT_LOGIN_WINDOW_SECONDS',
    ),
    qrRateLimitUser: parsePositiveInteger(
      source.RATE_LIMIT_QR_USER,
      DEFAULT_QR_RATE_LIMIT_USER,
      'RATE_LIMIT_QR_USER',
    ),
    qrRateLimitIp: parsePositiveInteger(
      source.RATE_LIMIT_QR_IP,
      DEFAULT_QR_RATE_LIMIT_IP,
      'RATE_LIMIT_QR_IP',
    ),
    qrRateLimitWindowSeconds: parsePositiveInteger(
      source.RATE_LIMIT_QR_WINDOW_SECONDS,
      DEFAULT_QR_RATE_WINDOW_SECONDS,
      'RATE_LIMIT_QR_WINDOW_SECONDS',
    ),
    mailTransport,
    mailHost,
    mailPort: parseMailPort(source.MAIL_PORT),
    mailSecure: parseBoolean(source.MAIL_SECURE, false, 'MAIL_SECURE'),
    mailUser: mailCredentials.user,
    mailPassword: mailCredentials.password,
    mailFrom: parseMailFrom(source.MAIL_FROM, nodeEnv, mailTransport),
    mailMaxAttempts: parsePositiveInteger(
      source.MAIL_MAX_ATTEMPTS,
      DEFAULT_MAIL_MAX_ATTEMPTS,
      'MAIL_MAX_ATTEMPTS',
    ),
    mailSchedulerEnabled: parseBoolean(
      source.MAIL_SCHEDULER_ENABLED,
      nodeEnv !== 'test',
      'MAIL_SCHEDULER_ENABLED',
    ),
  };
}
