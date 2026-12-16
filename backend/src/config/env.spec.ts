import { resolve } from 'node:path';
import { loadEnv, parseDurationSeconds } from './env';

describe('loadEnv', () => {
  it('applies development defaults when variables are absent', () => {
    const env = loadEnv({});

    expect(env.nodeEnv).toBe('development');
    expect(env.port).toBe(3000);
    expect(env.timezone).toBe('America/Lima');
    expect(env.uploadsDir).toBe(resolve('uploads'));
    expect(env.databaseUrl).toMatch(/^mysql:\/\//);
    expect(env.accessTokenTtlSeconds).toBe(900);
    expect(env.refreshTokenTtlSeconds).toBe(604800);
    expect(env.cookieSecure).toBe(false);
    expect(env.corsOrigins).toEqual(['http://localhost:4200']);
    expect(env.trustProxyHops).toBe(0);
    expect(env.forceHttps).toBe(false);
    expect(env.publicOrigin).toBeNull();
    expect(env.loginRateLimit).toBe(5);
    expect(env.loginRateWindowSeconds).toBe(60);
    expect(env.qrRateLimitUser).toBe(60);
    expect(env.qrRateLimitIp).toBe(300);
    expect(env.qrRateLimitWindowSeconds).toBe(60);
  });

  it('reads explicit values', () => {
    const env = loadEnv({
      NODE_ENV: 'test',
      PORT: '4000',
      DATABASE_URL: 'mysql://user:pass@db:3306/site_test',
      TZ: 'America/Lima',
      UPLOADS_DIR: './var/uploads',
      JWT_ACCESS_SECRET: 'un-secreto-de-pruebas',
      ACCESS_TOKEN_TTL: '10m',
      REFRESH_TOKEN_TTL: '2d',
      COOKIE_SECURE: 'false',
      CORS_ORIGINS: 'http://localhost:4200, https://site.example.test',
      TRUST_PROXY_HOPS: '2',
      HTTPS_REDIRECT: 'true',
      PUBLIC_ORIGIN: 'https://site.example.test',
      RATE_LIMIT_LOGIN: '8',
      RATE_LIMIT_LOGIN_WINDOW_SECONDS: '120',
      RATE_LIMIT_QR_USER: '15',
      RATE_LIMIT_QR_IP: '90',
      RATE_LIMIT_QR_WINDOW_SECONDS: '30',
    });

    expect(env).toEqual({
      nodeEnv: 'test',
      port: 4000,
      databaseUrl: 'mysql://user:pass@db:3306/site_test',
      timezone: 'America/Lima',
      uploadsDir: resolve('./var/uploads'),
      jwtAccessSecret: 'un-secreto-de-pruebas',
      accessTokenTtlSeconds: 600,
      refreshTokenTtlSeconds: 172800,
      cookieSecure: false,
      corsOrigins: ['http://localhost:4200', 'https://site.example.test'],
      trustProxyHops: 2,
      forceHttps: true,
      publicOrigin: 'https://site.example.test',
      loginRateLimit: 8,
      loginRateWindowSeconds: 120,
      qrRateLimitUser: 15,
      qrRateLimitIp: 90,
      qrRateLimitWindowSeconds: 30,
      mailTransport: 'memory',
      mailHost: null,
      mailPort: 587,
      mailSecure: false,
      mailUser: null,
      mailPassword: null,
      mailFrom: 'SITE <no-reply@site.local>',
      mailMaxAttempts: 3,
      mailSchedulerEnabled: false,
    });
  });

  it('rejects an invalid port', () => {
    expect(() => loadEnv({ PORT: '70000' })).toThrow(/PORT/);
    expect(() => loadEnv({ PORT: 'abc' })).toThrow(/PORT/);
  });

  it('rejects an unsupported NODE_ENV', () => {
    expect(() => loadEnv({ NODE_ENV: 'staging' })).toThrow(/NODE_ENV/);
  });

  it('requires a mysql DATABASE_URL', () => {
    expect(() => loadEnv({ DATABASE_URL: 'postgres://db/site' })).toThrow(
      /DATABASE_URL/,
    );
  });

  it('requires DATABASE_URL in production', () => {
    expect(() => loadEnv({ NODE_ENV: 'production' })).toThrow(/DATABASE_URL/);
  });

  it('requires a strong JWT secret in production', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'corto',
      }),
    ).toThrow(/JWT_ACCESS_SECRET/);
  });

  it('activa HTTPS, proxy y cookies seguras por defecto en producción', () => {
    const env = loadEnv({
      NODE_ENV: 'production',
      DATABASE_URL: 'mysql://user:pass@db:3306/site',
      JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
      PUBLIC_ORIGIN: 'https://site.example.test',
      MAIL_HOST: 'smtp.example.test',
      MAIL_FROM: 'SITE <no-reply@site.example.test>',
    });

    expect(env.cookieSecure).toBe(true);
    expect(env.trustProxyHops).toBe(1);
    expect(env.forceHttps).toBe(true);
    expect(env.publicOrigin).toBe('https://site.example.test');
    expect(env.mailTransport).toBe('smtp');
  });

  it('exige PUBLIC_ORIGIN si la redirección HTTPS está activa', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
      }),
    ).toThrow(/PUBLIC_ORIGIN/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
        HTTPS_REDIRECT: 'false',
        MAIL_HOST: 'smtp.example.test',
        MAIL_FROM: 'SITE <no-reply@site.example.test>',
      }),
    ).not.toThrow();
  });

  it('rechaza cookies inseguras en producción', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
        PUBLIC_ORIGIN: 'https://site.example.test',
        COOKIE_SECURE: 'false',
        MAIL_HOST: 'smtp.example.test',
        MAIL_FROM: 'SITE <no-reply@site.example.test>',
      }),
    ).toThrow(/COOKIE_SECURE/);
  });

  it('exige SMTP en producción y valida sus variables', () => {
    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
        PUBLIC_ORIGIN: 'https://site.example.test',
        MAIL_TRANSPORT: 'memory',
      }),
    ).toThrow(/MAIL_TRANSPORT/);

    expect(() =>
      loadEnv({
        NODE_ENV: 'production',
        DATABASE_URL: 'mysql://user:pass@db:3306/site',
        JWT_ACCESS_SECRET: 'un-secreto-de-produccion-con-32-caracteres',
        PUBLIC_ORIGIN: 'https://site.example.test',
      }),
    ).toThrow(/MAIL_HOST/);

    expect(() => loadEnv({ MAIL_USER: 'usuario' })).toThrow(/MAIL_PASSWORD/);

    const local = loadEnv({ MAIL_TRANSPORT: 'smtp', MAIL_HOST: 'smtp.local' });
    expect(local.mailTransport).toBe('smtp');
    expect(local.mailMaxAttempts).toBe(3);
    expect(local.mailSchedulerEnabled).toBe(true);
  });

  it('rechaza orígenes CORS comodín o con ruta', () => {
    expect(() => loadEnv({ CORS_ORIGINS: '*' })).toThrow(/CORS_ORIGINS/);
    expect(() =>
      loadEnv({ CORS_ORIGINS: 'https://site.example.test/app' }),
    ).toThrow(/CORS_ORIGINS/);
    expect(() => loadEnv({ CORS_ORIGINS: 'ftp://site.example.test' })).toThrow(
      /CORS_ORIGINS/,
    );
  });

  it('valida el número de saltos del proxy', () => {
    expect(() => loadEnv({ TRUST_PROXY_HOPS: '-1' })).toThrow(
      /TRUST_PROXY_HOPS/,
    );
    expect(() => loadEnv({ TRUST_PROXY_HOPS: '1.5' })).toThrow(
      /TRUST_PROXY_HOPS/,
    );
  });

  it('exige un origen público HTTPS sin ruta', () => {
    expect(() =>
      loadEnv({ PUBLIC_ORIGIN: 'http://site.example.test' }),
    ).toThrow(/PUBLIC_ORIGIN/);
    expect(() =>
      loadEnv({ PUBLIC_ORIGIN: 'https://site.example.test/app' }),
    ).toThrow(/PUBLIC_ORIGIN/);
    expect(
      loadEnv({ PUBLIC_ORIGIN: 'https://site.example.test/' }).publicOrigin,
    ).toBe('https://site.example.test');
  });
});

describe('parseDurationSeconds', () => {
  it('parses seconds and suffixed durations', () => {
    expect(parseDurationSeconds('900', 1, 'X')).toBe(900);
    expect(parseDurationSeconds('15m', 1, 'X')).toBe(900);
    expect(parseDurationSeconds('7d', 1, 'X')).toBe(604800);
    expect(parseDurationSeconds('2h', 1, 'X')).toBe(7200);
  });

  it('uses the fallback when the value is empty', () => {
    expect(parseDurationSeconds(undefined, 42, 'X')).toBe(42);
  });

  it('rejects invalid durations', () => {
    expect(() => parseDurationSeconds('0', 1, 'X')).toThrow(/X/);
    expect(() => parseDurationSeconds('15 minutos', 1, 'X')).toThrow(/X/);
  });
});
