#!/usr/bin/env node
/**
 * Verificación reproducible de migraciones (fase 12D, T-MIG-01..04).
 *
 * - Crea una base DESECHABLE `site_mig_test` (o la indicada en
 *   `MIGRATION_ALLOW_DB`) y aborta si el nombre no coincide.
 * - Aplica las migraciones versionadas desde cero y valida el esquema.
 * - Ejecuta la semilla de desarrollo y comprueba que no inventa umbrales.
 * - Simula una versión anterior: copia el esquema a un directorio temporal,
 *   añade una migración de prueba y confirma que `migrate deploy` la aplica sin
 *   perder los datos existentes (T-MIG-02).
 * - Repite el deploy para comprobar idempotencia.
 *
 * Uso:
 *   npm run db:verify-migrations
 *   $env:MIGRATION_TEST_URL='mysql://site:site@localhost:3307/site_mig_test'
 *   $env:MIGRATION_KEEP_DB='1'   # conserva la base para inspección
 *
 * Nunca toca `site`, `site_test`, `site_e2e` ni `site_perf`.
 */
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PrismaClient } from '@prisma/client';

const require = createRequire(import.meta.url);
const here = dirname(fileURLToPath(import.meta.url));
const backendRoot = resolve(here, '..');
const prismaRoot = join(backendRoot, 'prisma');
const prismaCli = require.resolve('prisma/build/index.js');
const tsNodeCli = require.resolve('ts-node/dist/bin.js');

const DEFAULT_URL = 'mysql://site:site@localhost:3307/site_mig_test';
const PROTECTED_DATABASES = new Set([
  'site',
  'site_test',
  'site_e2e',
  'site_perf',
]);

const testUrl = process.env.MIGRATION_TEST_URL?.trim() || DEFAULT_URL;
const keepDatabase = process.env.MIGRATION_KEEP_DB === '1';
const databaseUrl = new URL(testUrl);
const databaseName = decodeURIComponent(
  databaseUrl.pathname.replace(/^\//, ''),
);
const allowedName = process.env.MIGRATION_ALLOW_DB?.trim() || 'site_mig_test';
const dbUser = decodeURIComponent(databaseUrl.username);
const seedPassword =
  process.env.MIGRATION_SEED_PASSWORD?.trim() || 'MigTest#2026-seed';

let prisma = null;
let tempRoot = null;
let dropped = false;

function fail(message) {
  throw new Error(message);
}

function assert(condition, message) {
  if (!condition) {
    fail(message);
  }
}

function runNode(label, script, args, env = {}) {
  const result = spawnSync(process.execPath, [script, ...args], {
    cwd: backendRoot,
    env: {
      ...process.env,
      ...env,
      PRISMA_HIDE_UPDATE_MESSAGE: '1',
    },
    encoding: 'utf8',
  });
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr]
      .filter((value) => Boolean(value && value.trim()))
      .join('\n')
      .trim();
    fail(`${label} falló (código ${result.status}):\n${output}`);
  }
  return result.stdout;
}

function runPrisma(label, args, env = {}) {
  return runNode(label, prismaCli, args, env);
}

function adminUrl() {
  if (process.env.MIGRATION_ADMIN_URL?.trim()) {
    return process.env.MIGRATION_ADMIN_URL.trim();
  }
  const url = new URL(testUrl);
  url.username = 'root';
  url.password = 'root';
  url.pathname = '/';
  return url.toString();
}

function executeSqlWithInput(url, sql) {
  const result = spawnSync(
    process.execPath,
    [prismaCli, 'db', 'execute', '--url', url, '--stdin'],
    {
      cwd: backendRoot,
      env: { ...process.env, PRISMA_HIDE_UPDATE_MESSAGE: '1' },
      input: sql,
      encoding: 'utf8',
    },
  );
  if (result.status !== 0) {
    const output = [result.stdout, result.stderr]
      .filter((value) => Boolean(value && value.trim()))
      .join('\n')
      .trim();
    fail(`No se pudo ejecutar SQL de preparación:\n${output}`);
  }
}

async function createDatabase() {
  const sql = [
    `DROP DATABASE IF EXISTS \`${databaseName}\`;`,
    `CREATE DATABASE \`${databaseName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;`,
    dbUser === 'root'
      ? ''
      : `GRANT ALL PRIVILEGES ON \`${databaseName}\`.* TO '${dbUser}'@'%';`,
    'FLUSH PRIVILEGES;',
  ]
    .filter(Boolean)
    .join('\n');
  console.log(`>> Creando base desechable ${databaseName}`);
  executeSqlWithInput(adminUrl(), sql);
}

async function dropDatabase() {
  if (dropped) {
    return;
  }
  dropped = true;
  if (keepDatabase) {
    console.log(`>> Se conserva ${databaseName} (MIGRATION_KEEP_DB=1)`);
    return;
  }
  executeSqlWithInput(
    adminUrl(),
    `DROP DATABASE IF EXISTS \`${databaseName}\`;`,
  );
  console.log(`>> Base ${databaseName} eliminada`);
}

async function counts() {
  const [extinguishers, locations, permissions, roles, alertSettings] =
    await Promise.all([
      prisma.extinguisher.count(),
      prisma.location.count(),
      prisma.permission.count(),
      prisma.role.count(),
      prisma.alertSetting.findMany({
        select: { eventType: true, daysBefore: true },
      }),
    ]);
  return { extinguishers, locations, permissions, roles, alertSettings };
}

async function migrationRows() {
  return prisma.$queryRaw`
    SELECT migration_name, finished_at, rolled_back_at
    FROM _prisma_migrations
    ORDER BY started_at
  `;
}

async function main() {
  if (/[^A-Za-z0-9_]/.test(databaseName)) {
    fail(
      `Nombre de base inválido: "${databaseName}". Usa solo letras, números y guion bajo.`,
    );
  }
  if (!/^[A-Za-z0-9_.-]+$/.test(dbUser)) {
    fail(
      `Usuario de base inválido: "${dbUser}". Usa solo letras, números, punto, guion y guion bajo.`,
    );
  }
  if (databaseName !== allowedName || PROTECTED_DATABASES.has(databaseName)) {
    fail(
      `La verificación solo se ejecuta contra "${allowedName}" (recibido "${databaseName}"). ` +
        'Define MIGRATION_TEST_URL o MIGRATION_ALLOW_DB explícitamente.',
    );
  }

  await createDatabase();

  console.log('>> Migrando desde cero (T-MIG-01)');
  runPrisma('migrate deploy', ['migrate', 'deploy'], {
    DATABASE_URL: testUrl,
  });

  console.log('>> Validando el esquema (T-MIG-03)');
  runPrisma(
    'prisma validate',
    ['validate', '--schema', join(prismaRoot, 'schema.prisma')],
    { DATABASE_URL: testUrl },
  );

  console.log('>> Sembrando datos de desarrollo (T-MIG-04)');
  runNode('seed de desarrollo', tsNodeCli, ['prisma/seed.ts'], {
    DATABASE_URL: testUrl,
    SEED_ADMIN_PASSWORD: seedPassword,
  });

  prisma = new PrismaClient({
    datasources: { db: { url: testUrl } },
  });

  const before = await counts();
  assert(before.extinguishers > 0, 'La semilla no creó extintores.');
  assert(before.locations > 0, 'La semilla no creó ubicaciones.');
  assert(before.roles > 0, 'La semilla no creó roles.');
  assert(before.permissions > 0, 'La semilla no creó permisos.');
  const configuredThresholds = before.alertSettings.filter(
    (row) => row.daysBefore !== null,
  );
  assert(
    configuredThresholds.length === 0,
    'La semilla creó umbrales de alerta sin aprobación.',
  );
  const initialMigrations = await migrationRows();
  assert(
    initialMigrations.length > 0,
    'No se registró ninguna migración aplicada.',
  );

  tempRoot = mkdtempSync(join(tmpdir(), 'site-mig-'));
  const tempPrisma = join(tempRoot, 'prisma');
  cpSync(prismaRoot, tempPrisma, { recursive: true });
  const probeMigration = join(tempPrisma, 'migrations', '20991231235959_probe');
  mkdirSync(probeMigration, { recursive: true });
  writeFileSync(
    join(probeMigration, 'migration.sql'),
    [
      'CREATE TABLE `migration_probe` (',
      '  `id` INT NOT NULL,',
      '  PRIMARY KEY (`id`)',
      ') ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_0900_ai_ci;',
      '',
    ].join('\n'),
    'utf8',
  );

  console.log(
    '>> Aplicando una migración incremental sobre datos existentes (T-MIG-02)',
  );
  runPrisma(
    'migrate deploy incremental',
    ['migrate', 'deploy', '--schema', join(tempPrisma, 'schema.prisma')],
    { DATABASE_URL: testUrl },
  );

  const after = await counts();
  assert(
    after.extinguishers === before.extinguishers &&
      after.locations === before.locations &&
      after.permissions === before.permissions &&
      after.roles === before.roles,
    'La migración incremental alteró los datos existentes.',
  );

  const probe = await prisma.$queryRaw`
    SELECT COUNT(*) AS total
    FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name = 'migration_probe'
  `;
  assert(
    Number(probe[0]?.total ?? 0) === 1,
    'La migración incremental no creó la tabla de prueba.',
  );

  const incrementalMigrations = await migrationRows();
  assert(
    incrementalMigrations.length === initialMigrations.length + 1,
    'El número de migraciones aplicadas no aumentó en una.',
  );
  const unfinished = incrementalMigrations.filter(
    (row) => row.finished_at === null || row.rolled_back_at !== null,
  );
  assert(
    unfinished.length === 0,
    'Hay migraciones sin finalizar o revertidas.',
  );

  console.log('>> Repitiendo el deploy para comprobar idempotencia');
  runPrisma(
    'migrate deploy idempotente',
    ['migrate', 'deploy', '--schema', join(tempPrisma, 'schema.prisma')],
    { DATABASE_URL: testUrl },
  );

  const repeated = await counts();
  const repeatedMigrations = await migrationRows();
  assert(
    repeated.extinguishers === before.extinguishers &&
      repeated.locations === before.locations,
    'El redeploy alteró los datos existentes.',
  );
  assert(
    repeatedMigrations.length === incrementalMigrations.length,
    'El redeploy volvió a aplicar migraciones.',
  );

  console.log(
    `>> OK: ${dbUser}@${databaseUrl.host}/${databaseName} · ` +
      `${initialMigrations.length} migración(es) base + 1 de prueba · ` +
      `${before.extinguishers} extintores y ${before.locations} ubicaciones conservados`,
  );
}

main()
  .catch((error) => {
    console.error(
      '[migraciones] Error:',
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    if (prisma !== null) {
      await prisma.$disconnect();
    }
    try {
      await dropDatabase();
    } catch (error) {
      console.error(
        '[migraciones] No se pudo eliminar la base de prueba:',
        error instanceof Error ? error.message : error,
      );
      process.exitCode = 1;
    }
    if (tempRoot !== null) {
      rmSync(tempRoot, { recursive: true, force: true });
    }
  });
