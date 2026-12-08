import type { INestApplication } from '@nestjs/common';
import {
  DocumentBuilder,
  SwaggerModule,
  type OpenAPIObject,
} from '@nestjs/swagger';

/**
 * Construye el documento OpenAPI de la API.
 *
 * Es la única fuente del contrato: la usan `main.ts` para servirlo en
 * `/api/docs`, `scripts/export-openapi.cjs` para versionarlo en
 * `docs/api/openapi.yaml` y la prueba de contrato. No dupliques la
 * configuración en otro lugar.
 */
export function buildOpenApiDocument(app: INestApplication): OpenAPIObject {
  const config = new DocumentBuilder()
    .setTitle('SITE API')
    .setDescription('Inventario y trazabilidad de extintores')
    .setVersion('0.1.0')
    .addBearerAuth()
    .build();

  return SwaggerModule.createDocument(app, config);
}
