import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';

describe('Seguridad HTTP (e2e)', () => {
  let app: INestApplication;
  let server: Server;

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
  });

  afterAll(async () => {
    await app.close();
  });

  it('T-SEC-08: solo devuelve CORS al origen permitido', async () => {
    const blocked = await request(server)
      .options('/api/v1/health')
      .set('Origin', 'https://sitio-malicioso.test')
      .set('Access-Control-Request-Method', 'GET');
    expect(blocked.headers['access-control-allow-origin']).toBeUndefined();

    const allowed = await request(server)
      .options('/api/v1/health')
      .set('Origin', 'http://localhost:4200')
      .set('Access-Control-Request-Method', 'GET')
      .expect(204);
    expect(allowed.headers['access-control-allow-origin']).toBe(
      'http://localhost:4200',
    );
    expect(allowed.headers['access-control-allow-credentials']).toBe('true');

    const blockedGet = await request(server)
      .get('/api/v1/health')
      .set('Origin', 'https://sitio-malicioso.test')
      .expect(200);
    expect(blockedGet.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('aplica cabeceras de endurecimiento y oculta la tecnología', async () => {
    const response = await request(server).get('/api/v1/health').expect(200);

    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['cross-origin-resource-policy']).toBe(
      'same-origin',
    );
    expect(response.headers['x-powered-by']).toBeUndefined();
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });
});
