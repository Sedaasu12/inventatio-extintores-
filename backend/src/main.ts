import { NestFactory } from '@nestjs/core';
import { SwaggerModule } from '@nestjs/swagger';
import { AppModule } from './app.module';
import { configureApp } from './app-setup';
import { APP_ENV } from './config/config.module';
import type { AppEnv } from './config/env';
import { buildOpenApiDocument } from './swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const env = app.get<AppEnv>(APP_ENV);

  configureApp(app, env);

  SwaggerModule.setup('api/docs', app, buildOpenApiDocument(app));

  app.enableShutdownHooks();
  await app.listen(env.port);
}

bootstrap().catch((error: unknown) => {
  console.error('SITE backend failed to start', error);
  process.exit(1);
});
