#!/usr/bin/env node
/**
 * Exporta el contrato OpenAPI generado por NestJS a `docs/api/openapi.yaml`.
 *
 * Uso (desde `backend/`):
 *   npm run openapi:export
 *
 * Requiere que `dist/` esté compilado (el script npm encadena `nest build`) y
 * que `DATABASE_URL` apunte a una base accesible, porque inicializar `AppModule`
 * conecta Prisma. No escribe en la base: solo lee metadatos de los controladores.
 */
const { writeFileSync } = require('node:fs');
const { resolve } = require('node:path');
const yaml = require('js-yaml');
const { NestFactory } = require('@nestjs/core');
const { DocumentBuilder, SwaggerModule } = require('@nestjs/swagger');
const { AppModule } = require('../dist/src/app.module.js');
const { configureApp } = require('../dist/src/app-setup.js');
const { APP_ENV } = require('../dist/src/config/config.module.js');

const HEADER = [
  '# Especificación OpenAPI de SITE.',
  '#',
  '# Generada desde la aplicación con `npm run openapi:export` (backend).',
  '# No editar a mano: se regenera tras cambios en controladores, DTO o rutas.',
  '# La API expone además el documento en tiempo de ejecución en `/api/docs-json`.',
  '',
  '',
].join('\n');

async function buildDocument() {
  const app = await NestFactory.create(AppModule, { logger: false });
  try {
    const env = app.get(APP_ENV);
    configureApp(app, env);

    const config = new DocumentBuilder()
      .setTitle('SITE API')
      .setDescription('Inventario y trazabilidad de extintores')
      .setVersion('0.1.0')
      .addBearerAuth()
      .build();

    return SwaggerModule.createDocument(app, config);
  } finally {
    await app.close();
  }
}

buildDocument()
  .then((document) => {
    const body = yaml.dump(document, {
      noRefs: true,
      lineWidth: 120,
      sortKeys: false,
    });
    const out = resolve(__dirname, '../../docs/api/openapi.yaml');
    writeFileSync(out, HEADER + body, 'utf8');
    const routes = Object.keys(document.paths || {}).length;
    console.log(`OpenAPI generado en ${out} (${routes} rutas)`);
  })
  .catch((error) => {
    console.error('No se pudo generar el OpenAPI:', error);
    process.exit(1);
  });
