import express from 'express';
import request from 'supertest';
import { applySecurity } from './app-setup';
import type { AppEnv } from './config/env';

function env(overrides: Partial<AppEnv> = {}): AppEnv {
  return {
    nodeEnv: 'test',
    port: 3000,
    databaseUrl: 'mysql://site:site@localhost:3307/site_test',
    timezone: 'America/Lima',
    uploadsDir: 'uploads',
    jwtAccessSecret: 'test-secret',
    accessTokenTtlSeconds: 900,
    refreshTokenTtlSeconds: 604800,
    cookieSecure: false,
    corsOrigins: ['http://localhost:4200'],
    trustProxyHops: 0,
    forceHttps: false,
    publicOrigin: null,
    loginRateLimit: 5,
    loginRateWindowSeconds: 60,
    qrRateLimitUser: 60,
    qrRateLimitIp: 300,
    qrRateLimitWindowSeconds: 60,
    mailTransport: 'memory',
    mailHost: null,
    mailPort: 587,
    mailSecure: false,
    mailUser: null,
    mailPassword: null,
    mailFrom: 'SITE <no-reply@site.local>',
    mailMaxAttempts: 3,
    mailSchedulerEnabled: false,
    ...overrides,
  };
}

describe('applySecurity (T-SEC-16)', () => {
  it('redirige a HTTPS y aplica HSTS en producción', async () => {
    const app = express();
    applySecurity(
      app,
      env({
        nodeEnv: 'production',
        forceHttps: true,
        trustProxyHops: 1,
        publicOrigin: 'https://site.example.test',
      }),
    );
    app.get('/api/v1/health', (_request, response) => {
      response.json({ status: 'ok' });
    });

    const redirect = await request(app)
      .get('/api/v1/health?desde=http')
      .expect(308);
    expect(redirect.headers.location).toBe(
      'https://site.example.test/api/v1/health?desde=http',
    );
    expect(redirect.headers['strict-transport-security']).toContain(
      'max-age=15552000',
    );

    const secure = await request(app)
      .get('/api/v1/health')
      .set('X-Forwarded-Proto', 'https')
      .expect(200);
    expect(secure.headers['strict-transport-security']).toContain(
      'includeSubDomains',
    );
    expect(secure.headers['x-content-type-options']).toBe('nosniff');
    expect(secure.headers['x-frame-options']).toBe('DENY');
    expect(secure.headers['referrer-policy']).toBe('no-referrer');
    expect(secure.headers['content-security-policy']).toContain(
      "default-src 'none'",
    );
    expect(secure.headers['x-powered-by']).toBeUndefined();
  });

  it('usa el Host de la petición si no hay origen público', async () => {
    const app = express();
    applySecurity(
      app,
      env({ nodeEnv: 'production', forceHttps: true, trustProxyHops: 1 }),
    );
    app.get('/salud', (_request, response) => {
      response.json({ status: 'ok' });
    });

    const redirect = await request(app)
      .get('/salud')
      .set('Host', 'site.example.test')
      .expect(308);
    expect(redirect.headers.location).toBe('https://site.example.test/salud');
  });

  it('no redirige ni envía HSTS fuera de producción', async () => {
    const app = express();
    applySecurity(app, env());
    app.get('/salud', (_request, response) => {
      response.json({ status: 'ok' });
    });

    const response = await request(app).get('/salud').expect(200);
    expect(response.headers['strict-transport-security']).toBeUndefined();
    expect(response.headers['content-security-policy']).toBeUndefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['x-powered-by']).toBeUndefined();
  });
});
