/**
 * Semilla de volumen para las pruebas de rendimiento (fase 12C, D-22).
 *
 * - Solo se ejecuta contra una base cuyo nombre sea `site_perf` (o el indicado
 *   explícitamente en `PERF_ALLOW_DB`). Nunca contra `site`, `site_test` ni
 *   `site_e2e`.
 * - Genera datos ficticios y deterministas: no representa inventario real ni
 *   fechas reglamentarias. Las fechas de vencimiento son sintéticas y solo
 *   sirven para dimensionar consultas.
 * - Requiere que la base esté recién migrada y sembrada (`db:migrate` +
 *   `db:seed`) y que la tabla de extintores esté vacía.
 * - No crea umbrales de alerta: se mantiene `days_before = NULL` para no
 *   inventar periodos.
 *
 * Uso:
 *   $env:DATABASE_URL='mysql://site:site@localhost:3307/site_perf'
 *   $env:PERF_ADMIN_PASSWORD='...'   # opcional; la contraseña la fija db:seed
 *   npm run perf:seed
 */
import {
  DueDateEventType,
  DueDateSourceType,
  EntrySource,
  LogisticsStatus,
  MovementEndpointKind,
  MovementType,
  PlacementType,
  PrismaClient,
  TechnicalCondition,
  type Prisma,
} from '@prisma/client';
import { randomUUID } from 'node:crypto';

const prisma = new PrismaClient();

const ADMIN_EMAIL = 'admin@site.local';
const BATCH_SIZE = 2_000;
const DAY_MS = 86_400_000;
const AREA_COUNT = 40;

function databaseName(url: string): string {
  try {
    return decodeURIComponent(new URL(url).pathname.replace(/^\//, ''));
  } catch {
    return '';
  }
}

function parseCount(
  value: string | undefined,
  fallback: number,
  name: string,
): number {
  const candidate = value?.trim() ?? '';
  if (candidate === '') {
    return fallback;
  }
  const parsed = Number(candidate);
  if (!Number.isInteger(parsed) || parsed <= 0) {
    throw new Error(
      `${name} debe ser un entero positivo (recibido "${value}")`,
    );
  }
  return parsed;
}

/** PRNG determinista (mulberry32) para reproducir el mismo volumen. */
function createRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function atUtcMidnight(date: Date): Date {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

/**
 * Día calendario local (D-15) como `DATE` a medianoche UTC. Evita generar
 * movimientos con hora posterior al instante actual en la zona configurada.
 */
function localCalendarToday(timeZone: string): Date {
  const value = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
  return new Date(`${value}T00:00:00.000Z`);
}

function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * DAY_MS);
}

function addYears(date: Date, years: number): Date {
  const result = new Date(date.getTime());
  const month = result.getUTCMonth();
  result.setUTCFullYear(result.getUTCFullYear() + years);
  if (result.getUTCMonth() !== month) {
    result.setUTCDate(0);
  }
  return result;
}

function earliestEquipmentExpiry(
  manufactureDate: Date | null,
  manufacturerExpiryDate: Date | null,
  usefulLifeYears: number | null,
): Date | null {
  const calculated =
    manufactureDate !== null && usefulLifeYears !== null
      ? addYears(manufactureDate, usefulLifeYears)
      : null;
  if (calculated === null) {
    return manufacturerExpiryDate;
  }
  if (manufacturerExpiryDate === null) {
    return calculated;
  }
  return calculated.getTime() <= manufacturerExpiryDate.getTime()
    ? calculated
    : manufacturerExpiryDate;
}

async function createManyInBatches<T>(
  label: string,
  rows: T[],
  create: (batch: T[]) => Promise<unknown>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += BATCH_SIZE) {
    const batch = rows.slice(index, index + BATCH_SIZE);
    await create(batch);
    if ((index / BATCH_SIZE) % 10 === 0) {
      console.log(
        `[perf] ${label}: ${Math.min(index + batch.length, rows.length)}/${rows.length}`,
      );
    }
  }
}

interface PerfAsset {
  id: string;
  assetCode: string;
  typeId: string;
  status: LogisticsStatus;
  locationId: string;
  locationName: string;
  manufactureDate: Date;
  acquiredAt: Date;
  commissionedAt: Date;
  manufacturerExpiryDate: Date;
  technicalCondition: TechnicalCondition;
  lastMovedAt: Date;
  movements: number;
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL ?? '';
  const name = databaseName(databaseUrl);
  const allowed = process.env.PERF_ALLOW_DB?.trim() ?? 'site_perf';
  if (name !== allowed) {
    throw new Error(
      `La semilla de rendimiento solo se ejecuta contra "${allowed}" (recibido "${name || 'sin DATABASE_URL'}"). ` +
        'Revisa DATABASE_URL o define PERF_ALLOW_DB explícitamente.',
    );
  }

  const assetsTarget = parseCount(
    process.env.PERF_ASSETS,
    10_000,
    'PERF_ASSETS',
  );
  const movementsTarget = parseCount(
    process.env.PERF_MOVEMENTS,
    100_000,
    'PERF_MOVEMENTS',
  );
  if (movementsTarget % assetsTarget !== 0) {
    throw new Error(
      'PERF_MOVEMENTS debe ser múltiplo de PERF_ASSETS para repartir el historial.',
    );
  }
  const movementsPerAsset = movementsTarget / assetsTarget;
  const seed = parseCount(process.env.PERF_SEED, 20_261_206, 'PERF_SEED');
  const random = createRandom(seed);
  const startedAt = Date.now();

  const existing = await prisma.extinguisher.count();
  if (existing > 50) {
    throw new Error(
      `La base "${name}" ya contiene ${existing} extintores. Recrea la base desechable antes de sembrar el volumen.`,
    );
  }
  if (existing > 0) {
    console.log(
      `[perf] Se conservan ${existing} extintores de demostración de la semilla base.`,
    );
  }

  const admin = await prisma.user.findUnique({ where: { email: ADMIN_EMAIL } });
  if (admin === null) {
    throw new Error(
      'No existe el administrador de desarrollo. Ejecuta `npm run db:seed` primero.',
    );
  }

  // La sesión de rendimiento se mide con el administrador ya sembrado.
  await prisma.user.update({
    where: { id: admin.id },
    data: { mustChangePassword: false },
  });

  const [sede, warehouse] = await Promise.all([
    prisma.location.findFirst({ where: { type: 'SEDE', active: true } }),
    prisma.location.findFirst({ where: { type: 'ALMACEN', active: true } }),
  ]);
  if (sede === null || warehouse === null) {
    throw new Error(
      'Faltan la sede o el almacén sembrados. Ejecuta `npm run db:seed` primero.',
    );
  }

  const types = await prisma.extinguisherType.findMany({
    where: { active: true },
    orderBy: { code: 'asc' },
    take: 2,
  });
  if (types.length === 0) {
    throw new Error(
      'No hay tipos de extintor activos. Ejecuta `npm run db:seed` primero.',
    );
  }

  const areas: Array<{ id: string; name: string }> = [];
  for (let index = 1; index <= AREA_COUNT; index += 1) {
    const code = `PERF-AREA-${String(index).padStart(2, '0')}`;
    const location = await prisma.location.upsert({
      where: { code },
      update: { active: true },
      create: {
        id: randomUUID(),
        code,
        name: `Área sintética ${String(index).padStart(2, '0')}`,
        type: 'AREA',
        parentId: sede.id,
        active: true,
        createdById: admin.id,
      },
      select: { id: true, name: true },
    });
    areas.push(location);
  }

  const today = localCalendarToday(process.env.TZ?.trim() || 'America/Lima');
  const assets: PerfAsset[] = [];
  const dueDates: Prisma.DueDateCreateManyInput[] = [];

  for (let index = 0; index < assetsTarget; index += 1) {
    const id = randomUUID();
    const assetCode = `EXT-${String(100_000 + index + 1)}`;
    const type = types[index % types.length];
    const inWarehouse = random() < 0.1;
    const location = inWarehouse
      ? { id: warehouse.id, name: warehouse.name }
      : areas[randomInt(random, 0, areas.length - 1)];

    const commissionedAt = atUtcMidnight(
      addDays(today, -randomInt(random, 30, 365 * 15)),
    );
    const manufactureDate = atUtcMidnight(
      addDays(commissionedAt, -randomInt(random, 30, 365 * 2)),
    );
    const acquiredAt = atUtcMidnight(
      addDays(commissionedAt, -randomInt(random, 0, 30)),
    );
    // El vencimiento del fabricante es posterior a la fabricación; el rango
    // cubre equipos ya vencidos y equipos vigentes sin inventar una norma.
    const manufacturerExpiryDate = addDays(
      manufactureDate,
      randomInt(random, 365 * 5, 365 * 20),
    );

    const conditionRoll = random();
    const technicalCondition =
      conditionRoll < 0.88
        ? TechnicalCondition.OPERATIVO
        : conditionRoll < 0.95
          ? TechnicalCondition.OBSERVADO
          : TechnicalCondition.PENDIENTE_INSPECCION;

    const status = inWarehouse
      ? LogisticsStatus.EN_ALMACEN
      : LogisticsStatus.ASIGNADO;

    const lastMovedCandidate = addDays(today, -randomInt(random, 0, 30));
    const lastMovedAt =
      lastMovedCandidate.getTime() <= commissionedAt.getTime()
        ? new Date(commissionedAt.getTime() + DAY_MS)
        : lastMovedCandidate;

    assets.push({
      id,
      assetCode,
      typeId: type.id,
      status,
      locationId: location.id,
      locationName: location.name,
      manufactureDate,
      acquiredAt,
      commissionedAt,
      manufacturerExpiryDate,
      technicalCondition,
      lastMovedAt,
      movements: movementsPerAsset,
    });

    const dueDate = earliestEquipmentExpiry(
      manufactureDate,
      manufacturerExpiryDate,
      type.usefulLifeYears,
    );
    if (dueDate !== null) {
      dueDates.push({
        id: randomUUID(),
        extinguisherId: id,
        eventType: DueDateEventType.EQUIPO,
        dueDate,
        sourceType: DueDateSourceType.EXTINGUISHER,
        sourceId: id,
      });
    }
  }

  const extinguisherRows: Prisma.ExtinguisherCreateManyInput[] = assets.map(
    (asset, index) => {
      const type = types[index % types.length];
      return {
        id: asset.id,
        assetCode: asset.assetCode,
        serialNumber: `PERF-SN-${String(index + 1).padStart(6, '0')}`,
        typeId: asset.typeId,
        brand: 'Marca sintética',
        model: 'Modelo sintético',
        capacityValue: type.nominalCapacity,
        capacityUnit: type.capacityUnit,
        manufactureDate: asset.manufactureDate,
        acquiredAt: asset.acquiredAt,
        commissionedAt: asset.commissionedAt,
        manufacturerExpiryDate: asset.manufacturerExpiryDate,
        logisticsStatus: asset.status,
        technicalCondition: asset.technicalCondition,
        placementType: PlacementType.INTERNAL,
        currentLocationId: asset.locationId,
        currentSince: asset.lastMovedAt,
        notes: 'Registro sintético para pruebas de rendimiento.',
        rowVersion: 1,
        createdById: admin.id,
        createdAt: asset.commissionedAt,
        updatedAt: asset.lastMovedAt,
      };
    },
  );

  console.log(
    `[perf] Sembrando ${assetsTarget} extintores y ${movementsTarget} movimientos (semilla ${seed})...`,
  );
  await createManyInBatches('extintores', extinguisherRows, (batch) =>
    prisma.extinguisher.createMany({ data: batch }),
  );
  await createManyInBatches('vencimientos', dueDates, (batch) =>
    prisma.dueDate.createMany({ data: batch }),
  );

  const batch: Prisma.MovementCreateManyInput[] = [];
  let totalMovements = 0;
  for (const asset of assets) {
    let currentLocationId = asset.locationId;
    let currentLocationName = asset.locationName;
    const base = asset.commissionedAt.getTime();
    const end = asset.lastMovedAt.getTime();
    const step = Math.max(1, (end - base) / Math.max(1, asset.movements));

    for (let sequence = 1; sequence <= asset.movements; sequence += 1) {
      const movedAt = new Date(base + step * sequence);
      const isFirst = sequence === 1;
      const isLast = sequence === asset.movements;
      const isReturnToWarehouse =
        isLast && asset.status === LogisticsStatus.EN_ALMACEN;

      let destinationId: string;
      let destinationName: string;
      if (isReturnToWarehouse) {
        destinationId = warehouse.id;
        destinationName = warehouse.name;
      } else if (isLast) {
        // La ubicación actual del activo debe coincidir con el último destino.
        destinationId = asset.locationId;
        destinationName = asset.locationName;
      } else {
        const area = areas[randomInt(random, 0, areas.length - 1)];
        destinationId = area.id;
        destinationName = area.name;
      }

      batch.push({
        id: randomUUID(),
        extinguisherId: asset.id,
        assetSequence: sequence,
        movementType: isFirst
          ? MovementType.INGRESO
          : isReturnToWarehouse
            ? MovementType.RETORNO_ALMACEN
            : MovementType.TRASLADO,
        entrySource: isFirst ? EntrySource.CARGA_INICIAL : null,
        originKind: isFirst
          ? MovementEndpointKind.NONE
          : MovementEndpointKind.LOCATION,
        originLocationId: isFirst ? null : currentLocationId,
        originLabel: isFirst ? 'Alta inicial' : currentLocationName,
        destinationKind: MovementEndpointKind.LOCATION,
        destinationLocationId: destinationId,
        destinationLabel: destinationName,
        movedAt,
        requestedBy: null,
        authorizedBy: null,
        deliveredBy: null,
        receivedBy: null,
        reason: isFirst
          ? 'Ingreso inicial sintético para pruebas de rendimiento.'
          : 'Traslado sintético para pruebas de rendimiento.',
        documentRef: null,
        notes: null,
        createdById: admin.id,
        createdAt: movedAt,
      });

      currentLocationId = destinationId;
      currentLocationName = destinationName;
      totalMovements += 1;
    }

    if (batch.length >= BATCH_SIZE) {
      await prisma.movement.createMany({ data: batch });
      batch.length = 0;
      if (totalMovements % (BATCH_SIZE * 10) === 0) {
        console.log(`[perf] movimientos: ${totalMovements}/${movementsTarget}`);
      }
    }
  }
  if (batch.length > 0) {
    await prisma.movement.createMany({ data: batch });
  }

  console.log(
    `[perf] Listo: ${assetsTarget} extintores, ${totalMovements} movimientos y ${dueDates.length} vencimientos en ${(
      (Date.now() - startedAt) /
      1000
    ).toFixed(1)} s.`,
  );
}

main()
  .catch((error: unknown) => {
    console.error(
      '[perf] Error:',
      error instanceof Error ? error.message : error,
    );
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
