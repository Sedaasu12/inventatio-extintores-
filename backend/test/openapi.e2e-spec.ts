import type { INestApplication } from '@nestjs/common';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { OpenAPIObject } from '@nestjs/swagger';
import { buildOpenApiDocument } from '../src/swagger';
import { createTestApp } from './e2e-app';

/**
 * Prueba de contrato (T-API-CONTRACT-01): el documento que sirve la aplicación
 * debe declarar las rutas críticas y coincidir con el YAML versionado en
 * `docs/api/openapi.yaml`. Si se añade o renombra una ruta sin regenerar el
 * contrato, esta prueba falla.
 */
const CRITICAL_PATHS = [
  '/api/v1/auth/login',
  '/api/v1/extinguishers',
  '/api/v1/extinguishers/{id}',
  '/api/v1/movements',
  '/api/v1/maintenance-orders',
  '/api/v1/inspections',
  '/api/v1/alerts',
  '/api/v1/reports/inventory',
  '/api/v1/sync/scope',
  '/api/v1/users',
  '/api/v1/locations',
  '/api/v1/audit-logs',
];

const OPERATION_KEYS = ['get', 'post', 'put', 'patch', 'delete'];

function committedPathKeys(): Set<string> {
  const file = resolve(__dirname, '../../docs/api/openapi.yaml');
  const content = readFileSync(file, 'utf8');
  const keys = content
    .split(/\r?\n/)
    .filter((line) => /^ {2}\/api\/v1\/\S+:$/.test(line))
    .map((line) => line.trim().slice(0, -1));
  return new Set(keys);
}

describe('Contrato OpenAPI (e2e)', () => {
  let app: INestApplication;
  let document: OpenAPIObject;

  beforeAll(async () => {
    app = await createTestApp();
    document = buildOpenApiDocument(app);
  });

  afterAll(async () => {
    await app.close();
  });

  it('publica un documento OpenAPI 3 con el título y la versión del servicio', () => {
    expect(document.openapi).toMatch(/^3\./);
    expect(document.info.title).toBe('SITE API');
    expect(document.info.version).toBe('0.1.0');
  });

  it('declara las rutas críticas del MVP', () => {
    const paths = Object.keys(document.paths);
    for (const critical of CRITICAL_PATHS) {
      expect(paths).toContain(critical);
    }
  });

  it('define al menos una operación con respuestas en cada ruta', () => {
    for (const [path, item] of Object.entries(document.paths)) {
      const operations = OPERATION_KEYS.map(
        (key) => (item as Record<string, unknown>)[key],
      ).filter(
        (operation) => typeof operation === 'object' && operation !== null,
      );

      expect(operations.length).toBeGreaterThan(0);
      for (const operation of operations) {
        const responses = (operation as { responses?: Record<string, unknown> })
          .responses;
        expect(responses && Object.keys(responses).length).toBeGreaterThan(0);
      }
      expect(path.startsWith('/api/v1/')).toBe(true);
    }
  });

  it('expone el esquema Bearer y los esquemas reutilizables', () => {
    expect(document.components?.securitySchemes?.['bearer']).toMatchObject({
      type: 'http',
      scheme: 'bearer',
      bearerFormat: 'JWT',
    });
    expect(
      Object.keys(document.components?.schemas ?? {}).length,
    ).toBeGreaterThanOrEqual(20);
  });

  it('coincide con el contrato versionado en docs/api/openapi.yaml', () => {
    const committed = committedPathKeys();
    const runtime = new Set(Object.keys(document.paths));

    expect(committed.size).toBeGreaterThan(0);
    expect(committed.size).toBe(runtime.size);

    for (const path of runtime) {
      expect(committed.has(path)).toBe(true);
    }
    for (const path of committed) {
      expect(runtime.has(path)).toBe(true);
    }
  });
});
