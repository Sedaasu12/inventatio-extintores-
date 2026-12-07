#!/usr/bin/env node
/**
 * Medición de rendimiento de la fase 12C (T-PER-01..06).
 *
 * Requiere una API real en marcha con el volumen sintético sembrado
 * (`npm run perf:seed`) y un administrador con `mustChangePassword = false`.
 * Mide extremo a extremo por HTTP, de forma secuencial, y calcula p95.
 *
 * Variables:
 *   PERF_BASE_URL          (def. http://localhost:3100/api/v1)
 *   PERF_ADMIN_EMAIL       (def. admin@site.local)
 *   PERF_ADMIN_PASSWORD    (obligatoria)
 *   PERF_ITERATIONS        (def. 20)
 *   PERF_CSV_ITERATIONS    (def. 5)
 */
import { performance } from 'node:perf_hooks';

const BASE_URL = (
  process.env.PERF_BASE_URL ?? 'http://localhost:3100/api/v1'
).replace(/\/$/, '');
const EMAIL = process.env.PERF_ADMIN_EMAIL ?? 'admin@site.local';
const PASSWORD = process.env.PERF_ADMIN_PASSWORD;
const ITERATIONS = positiveInt(process.env.PERF_ITERATIONS, 20);
const CSV_ITERATIONS = positiveInt(process.env.PERF_CSV_ITERATIONS, 5);
const WARMUP = 2;

function positiveInt(value, fallback) {
  const parsed = Number(value ?? '');
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function percentile(sorted, ratio) {
  const index = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * ratio) - 1,
  );
  return sorted[index];
}

async function call(path, token, options = {}) {
  const headers = {};
  if (token !== null) {
    headers.Authorization = `Bearer ${token}`;
  }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  const response = await fetch(`${BASE_URL}${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body,
  });
  const text = await response.text();
  return { response, text };
}

function parseJson(text, label) {
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`${label}: la respuesta no es JSON válido`);
  }
}

async function login() {
  if (PASSWORD === undefined || PASSWORD.trim() === '') {
    throw new Error('Define PERF_ADMIN_PASSWORD con la contraseña sembrada.');
  }
  const { response, text } = await call('/auth/login', null, {
    method: 'POST',
    body: JSON.stringify({ email: EMAIL, password: PASSWORD }),
  });
  if (!response.ok) {
    throw new Error(`Login falló (${response.status}): ${text.slice(0, 200)}`);
  }
  const body = parseJson(text, 'login');
  if (typeof body.accessToken !== 'string') {
    throw new Error('El login no devolvió accessToken.');
  }
  return body.accessToken;
}

async function main() {
  console.log(`[perf] API: ${BASE_URL}`);
  const token = await login();

  const firstPage = await call(
    '/extinguishers?page=1&pageSize=1&sort=-assetCode&includeRetired=false',
    token,
  );
  const sample = parseJson(firstPage.text, 'muestra');
  const asset = sample.data?.[0];
  if (!asset) {
    throw new Error('No hay extintores sembrados; ejecuta npm run perf:seed.');
  }

  const scenarios = [
    {
      id: 'T-PER-01',
      name: 'Listado paginado con filtro de estado',
      path: '/extinguishers?page=1&pageSize=25&logisticsStatus=ASIGNADO&includeRetired=false',
      targetMs: 500,
      iterations: ITERATIONS,
      validate: (text) => {
        const body = parseJson(text, 'T-PER-01');
        if (body.data?.length !== 25) {
          throw new Error(
            `T-PER-01: se esperaban 25 filas y llegaron ${body.data?.length}`,
          );
        }
        if ((body.meta?.total ?? 0) < 5_000) {
          throw new Error(`T-PER-01: total inesperado ${body.meta?.total}`);
        }
      },
    },
    {
      id: 'T-PER-02',
      name: 'Historial de movimientos por activo',
      path: `/extinguishers/${asset.id}/movements?page=1&pageSize=25`,
      targetMs: 300,
      iterations: ITERATIONS,
      validate: (text) => {
        const body = parseJson(text, 'T-PER-02');
        if (!Array.isArray(body.data) || body.data.length === 0) {
          throw new Error('T-PER-02: historial vacío');
        }
      },
    },
    {
      id: 'T-PER-03',
      name: 'Dashboard con el inventario completo',
      path: '/dashboard/summary',
      targetMs: 1_000,
      iterations: ITERATIONS,
      validate: (text) => {
        parseJson(text, 'T-PER-03');
      },
    },
    {
      id: 'T-PER-04',
      name: 'Alertas por categoría EQUIPO',
      path: '/alerts?eventType=EQUIPO&page=1&pageSize=50&sort=dueDate',
      targetMs: 500,
      iterations: ITERATIONS,
      validate: (text) => {
        const body = parseJson(text, 'T-PER-04');
        if (!Array.isArray(body.data)) {
          throw new Error('T-PER-04: respuesta sin arreglo data');
        }
        if ((body.meta?.total ?? 0) < 1_000) {
          throw new Error(`T-PER-04: total inesperado ${body.meta?.total}`);
        }
      },
    },
    {
      id: 'T-PER-05',
      name: 'Resolución por código de activo',
      path: `/extinguishers/by-code/${encodeURIComponent(asset.assetCode)}`,
      targetMs: 200,
      iterations: ITERATIONS,
      validate: (text) => {
        const body = parseJson(text, 'T-PER-05');
        if (body.assetCode !== asset.assetCode) {
          throw new Error('T-PER-05: código distinto al solicitado');
        }
      },
    },
    {
      id: 'T-PER-06',
      name: 'Exportación CSV del inventario',
      path: '/reports/inventory/export?format=csv',
      targetMs: 10_000,
      iterations: CSV_ITERATIONS,
      validate: (text) => {
        if (!text.includes('\r\n')) {
          throw new Error('T-PER-06: CSV sin saltos CRLF');
        }
        const lines = text.split('\r\n').length - 1;
        if (lines < 5_000) {
          throw new Error(`T-PER-06: solo ${lines} filas`);
        }
      },
    },
  ];

  const results = [];
  let failed = false;

  for (const scenario of scenarios) {
    for (let index = 0; index < WARMUP; index += 1) {
      const warm = await call(scenario.path, token);
      if (!warm.response.ok) {
        throw new Error(
          `${scenario.id}: calentamiento falló (${warm.response.status})`,
        );
      }
    }

    const times = [];
    let bytes = 0;
    for (let index = 0; index < scenario.iterations; index += 1) {
      const started = performance.now();
      const { response, text } = await call(scenario.path, token);
      const elapsed = performance.now() - started;
      if (!response.ok) {
        throw new Error(`${scenario.id}: HTTP ${response.status}`);
      }
      scenario.validate(text);
      times.push(elapsed);
      bytes += text.length;
    }

    const sorted = [...times].sort((left, right) => left - right);
    const p50 = percentile(sorted, 0.5);
    const p95 = percentile(sorted, 0.95);
    const max = sorted[sorted.length - 1];
    const passed = p95 <= scenario.targetMs;
    failed ||= !passed;
    results.push({
      id: scenario.id,
      name: scenario.name,
      iterations: scenario.iterations,
      p50Ms: round(p50),
      p95Ms: round(p95),
      maxMs: round(max),
      targetMs: scenario.targetMs,
      averageBytes: Math.round(bytes / scenario.iterations),
      passed,
    });

    console.log(
      `${passed ? '[PASS]' : '[FAIL]'} ${scenario.id} ${scenario.name}: ` +
        `p50=${round(p50)} ms, p95=${round(p95)} ms, max=${round(max)} ms, ` +
        `objetivo=${scenario.targetMs} ms, bytes≈${Math.round(bytes / scenario.iterations)}`,
    );
  }

  console.log('\n[perf] Resultado JSON:');
  console.log(JSON.stringify({ baseUrl: BASE_URL, results }, null, 2));

  if (failed) {
    console.error('\n[perf] Hay escenarios por encima del objetivo.');
    process.exitCode = 1;
  } else {
    console.log('\n[perf] Todos los escenarios cumplen el objetivo.');
  }
}

function round(value) {
  return Math.round(value * 10) / 10;
}

main().catch((error) => {
  console.error(
    '[perf] Error:',
    error instanceof Error ? error.message : error,
  );
  process.exitCode = 1;
});
