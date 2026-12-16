import { INestApplication } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';
import { AuthFixtures, TEST_PASSWORD, seedAuthFixtures } from './e2e-fixtures';
import { prisma, resetDatabase } from './integration/test-db';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string | null;
  };
}

interface CreatedExtinguisher {
  id: string;
  assetCode: string;
  rowVersion: number;
  movement: { id: string; movedAt: string };
}

interface BatchItemResult {
  extinguisherId: string;
  assetCode: string | null;
  ok: boolean;
  movementId?: string;
  assetSequence?: number;
  code?: string;
  message?: string;
}

interface BatchView {
  id: string;
  code: string;
  type: string;
  movedAt: string;
  documentRef: string;
  reason: string;
  requestedBy: string | null;
  itemCount: number;
  createdBy: { id: string; fullName: string };
}

interface BatchResponse {
  batch: BatchView;
  results: BatchItemResult[];
}

interface BatchDetailResponse {
  batch: BatchView;
  movements: Array<{
    id: string;
    extinguisher: { id: string; assetCode: string };
    documentRef: string | null;
    batch: { id: string; code: string } | null;
  }>;
}

interface BatchListResponse {
  data: BatchView[];
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

interface Catalog {
  typeId: string;
  warehouseA: string;
  warehouseB: string;
  areaA: string;
  areaB: string;
}

describe('Lotes de movimiento (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let fixtures: AuthFixtures;
  let adminToken: string;
  let consultaToken: string;
  let almacenToken: string;
  let catalog: Catalog;

  const authenticate = async (email: string): Promise<string> => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  };

  const altaPayload = (overrides: Record<string, unknown> = {}) => ({
    serialNumber: `SN-${randomUUID().slice(0, 8)}`,
    typeId: catalog.typeId,
    brand: 'ACME',
    model: 'PQS-6',
    capacityValue: 6,
    capacityUnit: 'KG',
    manufactureDate: '2020-01-01',
    acquiredAt: '2020-02-01',
    commissionedAt: '2020-02-10',
    manufacturerExpiryDate: '2035-01-01',
    initialLocationId: catalog.warehouseA,
    entrySource: 'COMPRA_CENTRAL',
    initialReason: 'Compra central para el almacén',
    receivedBy: 'Carlos Ruiz',
    documentRef: 'FACTURA-2020-001',
    technicalCondition: 'OPERATIVO',
    ...overrides,
  });

  const createExtinguisher = async (
    overrides: Record<string, unknown> = {},
  ): Promise<CreatedExtinguisher> => {
    const response = await request(server)
      .post('/api/v1/extinguishers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', randomUUID())
      .send(altaPayload(overrides))
      .expect(201);
    const body = response.body as {
      id: string;
      assetCode: string;
      extinguisher: { rowVersion: number };
      movement: { id: string; movedAt: string };
    };
    return {
      id: body.id,
      assetCode: body.assetCode,
      rowVersion: body.extinguisher.rowVersion,
      movement: body.movement,
    };
  };

  const at = (created: CreatedExtinguisher, seconds: number): string => {
    const base = new Date(created.movement.movedAt).getTime();
    return new Date(base + seconds * 1000).toISOString();
  };

  const batchPayload = (
    created: CreatedExtinguisher[],
    overrides: Record<string, unknown> = {},
  ) => ({
    type: 'SALIDA',
    destinationLocationId: catalog.areaA,
    movedAt: at(created[0], 1),
    requestedBy: 'Juan Pérez',
    deliveredBy: 'Juan Pérez',
    receivedBy: 'Carlos Ruiz',
    reason: 'Instalación en el área de producción',
    documentRef: 'ACTA-LOTE-2026-001',
    items: created.map((item) => ({
      extinguisherId: item.id,
      originLocationId: catalog.warehouseA,
      rowVersion: item.rowVersion,
    })),
    ...overrides,
  });

  const postBatch = (
    token: string,
    payload: Record<string, unknown>,
    key: string = randomUUID(),
  ): request.Test =>
    request(server)
      .post('/api/v1/movement-batches')
      .set('Authorization', `Bearer ${token}`)
      .set('Idempotency-Key', key)
      .send(payload);

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedAuthFixtures();
    adminToken = await authenticate(fixtures.admin.email);
    consultaToken = await authenticate(fixtures.consulta.email);
    almacenToken = await authenticate(fixtures.almacen.email);

    const typeId = randomUUID();
    await prisma.extinguisherType.create({
      data: {
        id: typeId,
        code: 'PQS-6KG',
        name: 'PQS 6 kg',
        agent: 'PQS',
        nominalCapacity: '6.00',
        capacityUnit: 'KG',
        usefulLifeYears: 10,
      },
    });

    const sedeId = randomUUID();
    await prisma.location.create({
      data: {
        id: sedeId,
        code: 'UBI-000001',
        name: 'Sede Central',
        type: 'SEDE',
        createdById: fixtures.admin.id,
      },
    });

    const createLocation = async (
      name: string,
      type: 'ALMACEN' | 'AREA',
    ): Promise<string> => {
      const id = randomUUID();
      await prisma.location.create({
        data: {
          id,
          code: `UBI-${id.slice(0, 8)}`,
          name,
          type,
          parentId: sedeId,
          createdById: fixtures.admin.id,
        },
      });
      return id;
    };

    catalog = {
      typeId,
      warehouseA: await createLocation('Almacén Central', 'ALMACEN'),
      warehouseB: await createLocation('Almacén Norte', 'ALMACEN'),
      areaA: await createLocation('Área de producción', 'AREA'),
      areaB: await createLocation('Área de despacho', 'AREA'),
    };
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('T-BATCH-01: confirma dos activos con una cabecera y documento único', async () => {
    const first = await createExtinguisher();
    const second = await createExtinguisher();
    const response = await postBatch(
      almacenToken,
      batchPayload([first, second]),
    ).expect(201);
    const body = response.body as BatchResponse;

    expect(body.batch.code).toMatch(/^LOTE-\d{6}$/);
    expect(body.batch.type).toBe('SALIDA');
    expect(body.batch.documentRef).toBe('ACTA-LOTE-2026-001');
    expect(body.batch.itemCount).toBe(2);
    expect(body.batch.createdBy.id).toBe(fixtures.almacen.id);
    expect(body.results).toHaveLength(2);
    expect(body.results.every((result) => result.ok)).toBe(true);

    const stored = await prisma.movementBatch.findUniqueOrThrow({
      where: { id: body.batch.id },
      include: { movements: true },
    });
    expect(stored.movements).toHaveLength(2);
    expect(stored.movements.every((row) => row.batchId === stored.id)).toBe(
      true,
    );

    for (const item of [first, second]) {
      const asset = await prisma.extinguisher.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(asset.logisticsStatus).toBe('ASIGNADO');
      expect(asset.currentLocationId).toBe(catalog.areaA);
      expect(asset.rowVersion).toBe(item.rowVersion + 1);
    }

    const auditBatch = await prisma.auditLog.findFirst({
      where: { action: 'MOVEMENT_BATCH_CREATED', entityId: stored.id },
    });
    expect(auditBatch).not.toBeNull();
    const audits = await prisma.auditLog.count({
      where: {
        action: 'MOVEMENT_CREATED',
        entityId: { in: stored.movements.map((row) => row.id) },
      },
    });
    expect(audits).toBe(2);
  });

  it('T-BATCH-02: un rechazo de origen no revierte los movimientos válidos', async () => {
    const valid = await createExtinguisher();
    const invalid = await createExtinguisher({
      initialLocationId: catalog.warehouseB,
    });
    const response = await postBatch(
      almacenToken,
      batchPayload([valid, invalid], {
        items: [
          {
            extinguisherId: valid.id,
            originLocationId: catalog.warehouseA,
            rowVersion: valid.rowVersion,
          },
          {
            extinguisherId: invalid.id,
            originLocationId: catalog.warehouseA,
            rowVersion: invalid.rowVersion,
          },
        ],
      }),
    ).expect(201);
    const body = response.body as BatchResponse;

    expect(body.batch.itemCount).toBe(1);
    expect(body.results).toHaveLength(2);
    const rejected = body.results.find(
      (result) => result.extinguisherId === invalid.id,
    );
    expect(rejected?.ok).toBe(false);
    expect(rejected?.code).toBe('ORIGIN_MISMATCH');

    const storedInvalid = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: invalid.id },
    });
    expect(storedInvalid.logisticsStatus).toBe('EN_ALMACEN');
    expect(storedInvalid.currentLocationId).toBe(catalog.warehouseB);
    expect(storedInvalid.rowVersion).toBe(invalid.rowVersion);

    const movements = await prisma.movement.findMany({
      where: { batchId: body.batch.id },
    });
    expect(movements).toHaveLength(1);
    expect(movements[0]?.extinguisherId).toBe(valid.id);
  });

  it('T-BATCH-03: si ningún activo se confirma, no se crea cabecera', async () => {
    const first = await createExtinguisher();
    const second = await createExtinguisher();
    const response = await postBatch(
      almacenToken,
      batchPayload([first, second], {
        items: [first, second].map((item) => ({
          extinguisherId: item.id,
          originLocationId: catalog.warehouseB,
          rowVersion: item.rowVersion,
        })),
      }),
    ).expect(422);
    const error = (response.body as ErrorBody).error;

    expect(error.code).toBe('VALIDATION_ERROR');
    const details = error.details as { items: BatchItemResult[] };
    expect(details.items).toHaveLength(2);
    expect(details.items.every((item) => item.ok === false)).toBe(true);
    expect(await prisma.movementBatch.count()).toBe(0);
    expect(
      await prisma.movement.count({
        where: { extinguisherId: { in: [first.id, second.id] } },
      }),
    ).toBe(2); // solo los INGRESO del alta

    for (const item of [first, second]) {
      const asset = await prisma.extinguisher.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(asset.rowVersion).toBe(item.rowVersion);
    }
  });

  it('T-BATCH-04: rechaza activos repetidos y documentos ausentes', async () => {
    const created = await createExtinguisher();
    const duplicated = batchPayload([created], {
      items: [
        {
          extinguisherId: created.id,
          originLocationId: catalog.warehouseA,
          rowVersion: created.rowVersion,
        },
        {
          extinguisherId: created.id,
          originLocationId: catalog.warehouseA,
          rowVersion: created.rowVersion,
        },
      ],
    });
    const duplicateResponse = await postBatch(almacenToken, duplicated).expect(
      422,
    );
    expect((duplicateResponse.body as ErrorBody).error.message).toContain(
      'repetidos',
    );

    const missingDocument = batchPayload([created]);
    delete (missingDocument as { documentRef?: string }).documentRef;
    await postBatch(almacenToken, missingDocument).expect(422);

    const tooMany = batchPayload([created], {
      items: Array.from({ length: 101 }, (_, index) => ({
        extinguisherId: index === 0 ? created.id : randomUUID(),
        originLocationId: catalog.warehouseA,
        rowVersion: created.rowVersion,
      })),
    });
    await postBatch(almacenToken, tooMany).expect(422);

    expect(await prisma.movementBatch.count()).toBe(0);
  });

  it('T-BATCH-05: exige movements.create y permite leer con movements.read', async () => {
    const created = await createExtinguisher();
    await postBatch(consultaToken, batchPayload([created])).expect(403);
    expect(await prisma.movementBatch.count()).toBe(0);

    await postBatch(almacenToken, batchPayload([created])).expect(201);

    await request(server)
      .get('/api/v1/movement-batches')
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    await request(server).get('/api/v1/movement-batches').expect(401);
  });

  it('T-BATCH-06: un reintento idéntico devuelve el mismo lote sin duplicar', async () => {
    const first = await createExtinguisher();
    const second = await createExtinguisher();
    const payload = batchPayload([first, second]);
    const key = randomUUID();

    const firstResponse = await postBatch(almacenToken, payload, key).expect(
      201,
    );
    const firstBody = firstResponse.body as BatchResponse;

    const replay = await postBatch(almacenToken, payload, key).expect(200);
    expect(replay.headers['idempotent-replay']).toBe('true');
    const replayBody = replay.body as BatchResponse;
    expect(replayBody.batch.id).toBe(firstBody.batch.id);
    expect(replayBody.batch.code).toBe(firstBody.batch.code);
    expect(replayBody.batch.itemCount).toBe(2);
    expect(replayBody.results.every((result) => result.ok)).toBe(true);

    expect(
      await prisma.movement.count({ where: { batchId: firstBody.batch.id } }),
    ).toBe(2);

    await postBatch(
      almacenToken,
      { ...payload, reason: 'Otro motivo distinto del original' },
      key,
    ).expect(409);
  });

  it('T-BATCH-07: expone el lote en el detalle y lo filtra en el listado', async () => {
    const first = await createExtinguisher();
    const second = await createExtinguisher();
    const created = await postBatch(
      almacenToken,
      batchPayload([first, second]),
    ).expect(201);
    const body = created.body as BatchResponse;

    const detail = await request(server)
      .get(`/api/v1/movement-batches/${body.batch.id}`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    const detailBody = detail.body as BatchDetailResponse;
    expect(detailBody.batch.id).toBe(body.batch.id);
    expect(detailBody.movements).toHaveLength(2);
    expect(
      detailBody.movements.every(
        (movement) => movement.batch?.code === body.batch.code,
      ),
    ).toBe(true);
    expect(
      detailBody.movements.every(
        (movement) => movement.documentRef === body.batch.documentRef,
      ),
    ).toBe(true);

    const movementDetail = await request(server)
      .get(`/api/v1/movements/${detailBody.movements[0]?.id ?? ''}`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    expect(
      (movementDetail.body as { batch: { code: string } | null }).batch?.code,
    ).toBe(body.batch.code);

    const original = await prisma.movement.findFirstOrThrow({
      where: { extinguisherId: first.id, movementType: 'INGRESO' },
      select: { id: true },
    });
    const originalDetail = await request(server)
      .get(`/api/v1/movements/${original.id}`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    expect((originalDetail.body as { batch: unknown }).batch).toBeNull();

    const list = await request(server)
      .get('/api/v1/movement-batches')
      .query({ batchCode: body.batch.code.slice(0, 5), type: 'SALIDA' })
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    const listBody = list.body as BatchListResponse;
    expect(listBody.meta.total).toBe(1);
    expect(listBody.data[0]?.id).toBe(body.batch.id);

    const empty = await request(server)
      .get('/api/v1/movement-batches')
      .query({ batchCode: 'LOTE-999999' })
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    expect((empty.body as BatchListResponse).meta.total).toBe(0);
  });

  it('T-BATCH-08: RETORNO_ALMACEN admite varios orígenes y omite requestedBy', async () => {
    const first = await createExtinguisher();
    const second = await createExtinguisher();
    const firstExit = await postBatch(
      almacenToken,
      batchPayload([first, second]),
    ).expect(201);
    const exitBody = firstExit.body as BatchResponse;
    const exitDetail = await request(server)
      .get(`/api/v1/movement-batches/${exitBody.batch.id}`)
      .set('Authorization', `Bearer ${almacenToken}`)
      .expect(200);
    const moved = (exitDetail.body as BatchDetailResponse).movements;
    const rowVersions = new Map(
      await Promise.all(
        [first, second].map(async (item) => {
          const asset = await prisma.extinguisher.findUniqueOrThrow({
            where: { id: item.id },
            select: { id: true, rowVersion: true },
          });
          return [item.id, asset.rowVersion] as const;
        }),
      ),
    );

    const returnPayload = {
      type: 'RETORNO_ALMACEN',
      destinationLocationId: catalog.warehouseA,
      movedAt: new Date(
        new Date(exitBody.batch.movedAt).getTime() + 60_000,
      ).toISOString(),
      deliveredBy: 'Juan Pérez',
      receivedBy: 'Carlos Ruiz',
      reason: 'Retorno del área al almacén central',
      documentRef: 'ACTA-RETORNO-2026-001',
      items: [first, second].map((item) => ({
        extinguisherId: item.id,
        originLocationId: catalog.areaA,
        rowVersion: rowVersions.get(item.id) ?? 0,
      })),
    };

    const response = await postBatch(almacenToken, returnPayload).expect(201);
    const body = response.body as BatchResponse;
    expect(body.batch.type).toBe('RETORNO_ALMACEN');
    expect(body.batch.requestedBy).toBeNull();
    expect(body.batch.itemCount).toBe(2);
    expect(moved).toHaveLength(2);

    for (const item of [first, second]) {
      const asset = await prisma.extinguisher.findUniqueOrThrow({
        where: { id: item.id },
      });
      expect(asset.logisticsStatus).toBe('EN_ALMACEN');
      expect(asset.currentLocationId).toBe(catalog.warehouseA);
    }
  });
});
