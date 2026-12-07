import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';

describe('Health (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    app = await createTestApp();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /api/v1/health returns ok', async () => {
    const response = await request(app.getHttpServer() as Server)
      .get('/api/v1/health')
      .expect(200);
    const body = response.body as {
      status: string;
      service: string;
      timestamp: string;
    };

    expect(body).toMatchObject({
      status: 'ok',
      service: 'site-backend',
    });
    expect(typeof body.timestamp).toBe('string');
  });

  it('GET /api/v1/health rejects unsupported methods', async () => {
    await request(app.getHttpServer() as Server)
      .post('/api/v1/health')
      .expect(404);
  });
});
