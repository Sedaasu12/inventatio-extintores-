#!/usr/bin/env node
/**
 * Revisión de planes de ejecución para la fase 12C.
 *
 * Ejecuta EXPLAIN sobre los patrones principales y muestra la tabla, el tipo de
 * acceso, la clave usada, las filas estimadas y el Extra de MySQL. No modifica
 * datos. Requiere la base de rendimiento ya sembrada.
 */
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function explain(label, sql) {
  // `EXPLAIN` devuelve columnas sin nombre a través de Prisma (`f0..f11`);
  // el orden es el documentado por MySQL 8: id, select_type, table, partitions,
  // type, possible_keys, key, key_len, ref, rows, filtered, Extra.
  const rows = await prisma.$queryRawUnsafe(sql);
  console.log(`\n${label}`);
  for (const row of rows) {
    console.log(
      JSON.stringify({
        table: row.f2,
        type: row.f4,
        possible_keys: row.f5,
        key: row.f6,
        rows: Number(row.f9),
        filtered: row.f10,
        extra: row.f11,
      }),
    );
  }
  return rows;
}

async function main() {
  const asset = await prisma.extinguisher.findFirst({
    select: { id: true, assetCode: true },
    orderBy: { assetCode: 'asc' },
  });
  if (asset === null) {
    throw new Error('No hay extintores; ejecuta npm run perf:seed.');
  }

  await explain(
    'Listado por estado ordenado por código (T-PER-01)',
    "EXPLAIN SELECT id, asset_code FROM extinguishers WHERE logistics_status = 'ASIGNADO' ORDER BY asset_code ASC LIMIT 25",
  );

  await explain(
    'Historial por activo ordenado por fecha (T-PER-02)',
    `EXPLAIN SELECT id, movement_type, moved_at FROM movements WHERE extinguisher_id = '${asset.id}' ORDER BY moved_at DESC, id DESC LIMIT 25`,
  );

  await explain(
    'Resolución por código de activo (T-PER-05)',
    `EXPLAIN SELECT id FROM extinguishers WHERE asset_code = '${asset.assetCode}'`,
  );

  await explain(
    'Alertas EQUIPO ordenadas por vencimiento (T-PER-04)',
    "EXPLAIN SELECT extinguisher_id, due_date FROM due_dates WHERE event_type = 'EQUIPO' ORDER BY due_date ASC LIMIT 50",
  );

  await explain(
    'Conteo del dashboard por estado logístico (T-PER-03)',
    "EXPLAIN SELECT logistics_status, COUNT(*) AS total FROM extinguishers WHERE logistics_status <> 'DADO_DE_BAJA' GROUP BY logistics_status",
  );
}

main()
  .catch((error) => {
    console.error(
      '[perf] Error:',
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
