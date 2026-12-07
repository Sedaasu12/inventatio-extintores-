import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { configureApp } from '../src/app-setup';
import { AppModule } from '../src/app.module';
import { APP_ENV } from '../src/config/config.module';
import type { AppEnv } from '../src/config/env';

/**
 * Crea una aplicación equivalente a `main.ts` para las pruebas e2e:
 * mismo prefijo, cookies, cabeceras de seguridad, CORS y validación.
 */
export async function createTestApp(): Promise<INestApplication> {
  const moduleFixture = await Test.createTestingModule({
    imports: [AppModule],
  }).compile();

  const app = moduleFixture.createNestApplication();
  configureApp(app, app.get<AppEnv>(APP_ENV));
  await app.init();
  return app;
}
