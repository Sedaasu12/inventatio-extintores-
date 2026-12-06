import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { createTestApp } from './e2e-app';
import { AuthFixtures, TEST_PASSWORD, seedAuthFixtures } from './e2e-fixtures';
import {
  BaseFixtures,
  createBaseFixtures,
  prisma,
  resetDatabase,
} from './integration/test-db';

interface ErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown;
    requestId: string | null;
  };
}

interface DeviceBody {
  id: string;
  code: string;
  label: string;
  active: boolean;
  lastSyncAt: string | null;
}

interface DraftResultBody {
  clientUuid: string;
  status: 'CONFIRMED' | 'REJECTED' | 'DUPLICATE';
  code?: string;
  message?: string;
  resourceType?: 'MOVEMENT' | 'INSPECTION';
  resourceId?: string;
}

interface SubmitDraftsBody {
  serverTime: string;
  device: DeviceBody;
  syncWindow: {
    withinWindow: boolean;
    expiresAt: string;
  };
  results: DraftResultBody[];
  summary: {
    confirmed: number;
    rejected: number;
    duplicate: number;
  };
}

const instant = (offsetSeconds = 0): string =>
  new Date(Date.now() + offsetSeconds * 1000).toISOString();

describe('Borradores offline (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let fixtures: AuthFixtures;
  let base: BaseFixtures;
  let adminToken: string;
  let almacenToken: string;
  let consultaToken: string;

  const authenticate = async (email: string): Promise<string> => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  };

  const createDevice = async (
    assignedUserId: string,
    label = 'Tablet de pruebas',
  ): Promise<DeviceBody> => {
    const response = await request(server)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ label, assignedUserId })
      .expect(201);
    return response.body as DeviceBody;
  };

  const postDrafts = (
    token: string,
    deviceId: string,
    drafts: Array<Record<string, unknown>>,
  ): request.Test =>
    request(server)
      .post('/api/v1/sync/drafts')
      .set('Authorization', `Bearer ${token}`)
      .send({ deviceId, drafts });

  const currentRowVersion = async (): Promise<number> => {
    const asset = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
      select: { rowVersion: true },
    });
    return asset.rowVersion;
  };

  const movementDraft = async (
    overrides: {
      clientUuid?: string;
      extinguisherId?: string;
      clientClockAt?: string;
      payload?: Record<string, unknown>;
    } = {},
  ): Promise<Record<string, unknown>> => ({
    clientUuid: overrides.clientUuid ?? randomUUID(),
    kind: 'MOVEMENT',
    extinguisherId: overrides.extinguisherId ?? base.extinguisherId,
    clientClockAt: overrides.clientClockAt ?? instant(0),
    payload: {
      type: 'SALIDA',
      originLocationId: base.warehouseId,
      destinationLocationId: base.areaId,
      movedAt: instant(0),
      requestedBy: 'Juan Pérez',
      deliveredBy: 'Juan Pérez',
      receivedBy: 'Carlos Ruiz',
      reason: 'Instalación en el área de pruebas',
      documentRef: 'ACTA-2026-001',
      rowVersion: await currentRowVersion(),
      ...overrides.payload,
    },
  });

  const inspectionDraft = (
    overrides: {
      clientUuid?: string;
      extinguisherId?: string;
      payload?: Record<string, unknown>;
    } = {},
  ): Record<string, unknown> => ({
    clientUuid: overrides.clientUuid ?? randomUUID(),
    kind: 'INSPECTION',
    extinguisherId: overrides.extinguisherId ?? base.extinguisherId,
    clientClockAt: instant(0),
    payload: {
      inspectedAt: instant(0),
      inspectorName: 'Ana Torres',
      result: 'APROBADO',
      checklist: {
        presion: 'OK',
        precinto: 'OK',
        senalizacion: 'OK',
        acceso: 'OK',
      },
      nextDueDate: '2027-05-10',
      notes: 'Inspección visual conforme.',
      documentRef: 'INS-2026-0456',
      ...overrides.payload,
    },
  });

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedAuthFixtures();
    base = await createBaseFixtures();
    adminToken = await authenticate(fixtures.admin.email);
    almacenToken = await authenticate(fixtures.almacen.email);
    consultaToken = await authenticate(fixtures.consulta.email);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('T-OFF-03: confirma un movimiento y lo audita como OFFLINE', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const draft = await movementDraft();

    const response = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 1,
      rejected: 0,
      duplicate: 0,
    });
    expect(body.results[0]).toMatchObject({
      clientUuid: draft.clientUuid,
      status: 'CONFIRMED',
      resourceType: 'MOVEMENT',
    });
    expect(body.results[0]?.resourceId).toBeDefined();

    const movement = await prisma.movement.findUniqueOrThrow({
      where: { clientUuid: draft.clientUuid as string },
    });
    expect(movement.captureMode).toBe('OFFLINE');
    expect(movement.deviceId).toBe(device.id);
    expect(movement.clientUuid).toBe(draft.clientUuid);
    expect(movement.syncedAt).not.toBeNull();

    const asset = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
    });
    expect(asset.logisticsStatus).toBe('ASIGNADO');
    expect(asset.currentLocationId).toBe(base.areaId);
    expect(asset.rowVersion).toBe(2);

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'MOVEMENT_CREATED', entityId: movement.id },
    });
    const afterData = audit.afterData as Record<string, unknown>;
    expect(afterData.captureMode).toBe('OFFLINE');
    expect(afterData.deviceId).toBe(device.id);
    expect(afterData.clientUuid).toBe(draft.clientUuid);

    expect(body.device.lastSyncAt).not.toBeNull();
  });

  it('T-OFF-03b: confirma una inspección offline y actualiza el equipo', async () => {
    const device = await createDevice(fixtures.seguridad.id);
    const seguridadToken = await authenticate(fixtures.seguridad.email);
    const draft = inspectionDraft();

    const response = await postDrafts(seguridadToken, device.id, [
      draft,
    ]).expect(200);
    const body = response.body as SubmitDraftsBody;

    expect(body.summary.confirmed).toBe(1);
    const inspection = await prisma.inspection.findUniqueOrThrow({
      where: { clientUuid: draft.clientUuid as string },
    });
    expect(inspection.captureMode).toBe('OFFLINE');
    expect(inspection.deviceId).toBe(device.id);
    expect(inspection.syncedAt).not.toBeNull();

    const stored = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
    });
    expect(stored.rowVersion).toBe(1);
  });

  it('T-OFF-04: un origen ya modificado se rechaza sin cambios parciales', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const draft = await movementDraft({
      payload: { originLocationId: base.workshopId },
    });

    const response = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 0,
      rejected: 1,
      duplicate: 0,
    });
    expect(body.results[0]).toMatchObject({
      status: 'REJECTED',
      code: 'ORIGIN_MISMATCH',
    });

    expect(
      await prisma.movement.count({
        where: { extinguisherId: base.extinguisherId },
      }),
    ).toBe(0);
    const asset = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
    });
    expect(asset.logisticsStatus).toBe('EN_ALMACEN');
    expect(asset.currentLocationId).toBe(base.warehouseId);
    expect(asset.rowVersion).toBe(1);
  });

  it('T-OFF-05: reenviar el mismo clientUuid devuelve DUPLICATE sin duplicar', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const draft = await movementDraft();

    const first = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const firstBody = first.body as SubmitDraftsBody;
    expect(firstBody.results[0]?.status).toBe('CONFIRMED');

    const second = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const secondBody = second.body as SubmitDraftsBody;

    expect(secondBody.summary).toEqual({
      confirmed: 0,
      rejected: 0,
      duplicate: 1,
    });
    expect(secondBody.results[0]).toMatchObject({
      status: 'DUPLICATE',
      code: 'DUPLICATE',
      resourceId: firstBody.results[0]?.resourceId,
    });

    expect(
      await prisma.movement.count({
        where: { extinguisherId: base.extinguisherId },
      }),
    ).toBe(1);
    expect(
      await prisma.movement.count({
        where: { clientUuid: draft.clientUuid as string },
      }),
    ).toBe(1);
  });

  it('T-OFF-06: rechaza el lote completo si incluye una operación sensible', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const valid = await movementDraft();
    const sensitive = {
      clientUuid: randomUUID(),
      kind: 'ADJUSTMENT',
      extinguisherId: base.extinguisherId,
      payload: { reason: 'Corrección de ubicación' },
    };

    const response = await postDrafts(almacenToken, device.id, [
      valid,
      sensitive,
    ]).expect(422);
    expect((response.body as ErrorBody).error.code).toBe('OFFLINE_NOT_ALLOWED');

    const sensitiveMovement = await movementDraft({
      payload: { type: 'AJUSTE' },
    });
    const second = await postDrafts(almacenToken, device.id, [
      sensitiveMovement,
    ]).expect(422);
    expect((second.body as ErrorBody).error.code).toBe('OFFLINE_NOT_ALLOWED');

    expect(
      await prisma.movement.count({
        where: { extinguisherId: base.extinguisherId },
      }),
    ).toBe(0);
  });

  it('T-OFF-07: rechaza los borradores cuando la ventana de 7 días venció', async () => {
    const device = await createDevice(fixtures.almacen.id);
    await prisma.device.update({
      where: { id: device.id },
      data: { lastSyncAt: new Date(Date.now() - 8 * 24 * 60 * 60 * 1000) },
    });
    const draft = await movementDraft();

    const response = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const body = response.body as SubmitDraftsBody;

    expect(body.syncWindow.withinWindow).toBe(false);
    expect(body.summary.rejected).toBe(1);
    expect(body.results[0]).toMatchObject({
      status: 'REJECTED',
      code: 'SYNC_WINDOW_EXPIRED',
    });
    expect(
      await prisma.movement.count({
        where: { extinguisherId: base.extinguisherId },
      }),
    ).toBe(0);
  });

  it('T-OFF-08: rechaza el borrador si el permiso fue revocado', async () => {
    const device = await createDevice(fixtures.consulta.id);
    const draft = await movementDraft();

    const response = await postDrafts(consultaToken, device.id, [draft]).expect(
      200,
    );
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 0,
      rejected: 1,
      duplicate: 0,
    });
    expect(body.results[0]).toMatchObject({
      status: 'REJECTED',
      code: 'PERMISSION_REVOKED',
    });
    expect(
      await prisma.movement.count({
        where: { extinguisherId: base.extinguisherId },
      }),
    ).toBe(0);
  });

  it('T-OFF-09: un dispositivo inactivo no confirma ningún borrador', async () => {
    const device = await createDevice(fixtures.almacen.id);
    await request(server)
      .patch(`/api/v1/devices/${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false })
      .expect(200);

    const first = await movementDraft();
    const second = inspectionDraft();

    const response = await postDrafts(almacenToken, device.id, [
      first,
      second,
    ]).expect(200);
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 0,
      rejected: 2,
      duplicate: 0,
    });
    for (const result of body.results) {
      expect(result).toMatchObject({
        status: 'REJECTED',
        code: 'DEVICE_INACTIVE',
      });
    }
    expect(await prisma.movement.count()).toBe(0);
    expect(await prisma.inspection.count()).toBe(0);
  });

  it('T-OFF-12: registra el desfase de reloj sin alterar syncedAt', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const clientClockAt = instant(-15 * 60);
    const draft = await movementDraft({ clientClockAt });
    const beforeRequest = Date.now();

    const response = await postDrafts(almacenToken, device.id, [draft]).expect(
      200,
    );
    const body = response.body as SubmitDraftsBody;
    expect(body.results[0]?.status).toBe('CONFIRMED');

    const movement = await prisma.movement.findUniqueOrThrow({
      where: { clientUuid: draft.clientUuid as string },
    });
    expect(movement.syncedAt).not.toBeNull();
    const syncedAt = movement.syncedAt as Date;
    expect(syncedAt.getTime()).toBeGreaterThanOrEqual(beforeRequest - 1000);
    expect(movement.captureMode).toBe('OFFLINE');

    const audit = await prisma.auditLog.findFirstOrThrow({
      where: { action: 'MOVEMENT_CREATED', entityId: movement.id },
    });
    const afterData = audit.afterData as Record<string, unknown>;
    expect(afterData.clientClockAt).toBe(clientClockAt);
    expect(typeof afterData.clockSkewSeconds).toBe('number');
    expect(afterData.clockSkewSeconds).toBeLessThanOrEqual(-890);
    expect(afterData.clockSkewWarning).toBe(true);
    expect(afterData.syncedAt).toBe(syncedAt.toISOString());
  });

  it('procesa cada ítem de forma independiente dentro del lote', async () => {
    const device = await createDevice(fixtures.seguridad.id);
    const seguridadToken = await authenticate(fixtures.seguridad.email);
    const invalidMovement = await movementDraft({
      payload: { originLocationId: base.workshopId },
    });
    const validMovement = await movementDraft();
    const validInspection = inspectionDraft();

    const response = await postDrafts(seguridadToken, device.id, [
      invalidMovement,
      validMovement,
      validInspection,
    ]).expect(200);
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 2,
      rejected: 1,
      duplicate: 0,
    });
    expect(body.results.map((result) => result.status)).toEqual([
      'REJECTED',
      'CONFIRMED',
      'CONFIRMED',
    ]);
    expect(body.results[0]?.code).toBe('ORIGIN_MISMATCH');

    expect(await prisma.movement.count()).toBe(1);
    expect(await prisma.inspection.count()).toBe(1);
    const asset = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
    });
    expect(asset.logisticsStatus).toBe('ASIGNADO');
    expect(asset.currentLocationId).toBe(base.areaId);
  });

  it('T-OFF-03c: confirma el envío y el retorno de mantenimiento offline', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const sendDraft = {
      clientUuid: randomUUID(),
      kind: 'MAINTENANCE_SEND',
      extinguisherId: base.extinguisherId,
      clientClockAt: instant(0),
      payload: {
        providerId: base.providerId,
        expectedReturnDate: '2027-06-30',
        movedAt: instant(0),
        authorizedBy: 'María López',
        deliveredBy: 'Juan Pérez',
        reason: 'Mantenimiento anual y recarga',
        documentRef: 'GUIA-2026-0042',
        notes: 'Se entrega en taller.',
        rowVersion: 1,
      },
    };

    const sendResponse = await postDrafts(almacenToken, device.id, [
      sendDraft,
    ]).expect(200);
    const sendBody = sendResponse.body as SubmitDraftsBody;
    expect(sendBody.summary.confirmed).toBe(1);
    expect(sendBody.results[0]).toMatchObject({
      status: 'CONFIRMED',
      resourceType: 'MAINTENANCE_ORDER',
    });
    const orderId = sendBody.results[0]?.resourceId as string;

    const order = await prisma.maintenanceOrder.findUniqueOrThrow({
      where: { id: orderId },
    });
    expect(order.status).toBe('EN_PROVEEDOR');
    const sendMovement = await prisma.movement.findUniqueOrThrow({
      where: { clientUuid: sendDraft.clientUuid },
    });
    expect(sendMovement.movementType).toBe('ENVIO_MANTENIMIENTO');
    expect(sendMovement.captureMode).toBe('OFFLINE');
    expect(sendMovement.deviceId).toBe(device.id);

    await request(server)
      .post(`/api/v1/maintenance-orders/${orderId}/services`)
      .set('Authorization', `Bearer ${almacenToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        serviceType: 'MANTENIMIENTO',
        performedAt: instant(30),
        providerId: base.providerId,
        result: 'APROBADO',
        certificateNo: 'CERT-2026-778',
        certificateDate: '2026-12-04',
        nextDueDate: '2027-11-19',
        notes: 'Servicio conforme.',
        documentRef: 'CERT-2026-778',
      })
      .expect(201);

    const returnDraft = {
      clientUuid: randomUUID(),
      kind: 'MAINTENANCE_RETURN',
      orderId,
      clientClockAt: instant(0),
      payload: {
        destinationLocationId: base.warehouseId,
        movedAt: instant(40),
        deliveredBy: 'Proveedor de mantenimiento',
        receivedBy: 'Juan Pérez',
        authorizedBy: 'María López',
        reason: 'Retorno de mantenimiento',
        documentRef: 'ACTA-RET-2026-011',
        notes: 'Equipo recibido conforme.',
        rowVersion: 2,
      },
    };

    const returnResponse = await postDrafts(almacenToken, device.id, [
      returnDraft,
    ]).expect(200);
    const returnBody = returnResponse.body as SubmitDraftsBody;
    expect(returnBody.summary.confirmed).toBe(1);
    expect(returnBody.results[0]).toMatchObject({
      status: 'CONFIRMED',
      resourceType: 'MAINTENANCE_ORDER',
      resourceId: orderId,
    });

    const closed = await prisma.maintenanceOrder.findUniqueOrThrow({
      where: { id: orderId },
    });
    expect(closed.status).toBe('CERRADA');
    expect(closed.returnMovementId).not.toBeNull();

    const returnMovement = await prisma.movement.findUniqueOrThrow({
      where: { clientUuid: returnDraft.clientUuid },
    });
    expect(returnMovement.movementType).toBe('RETORNO_MANTENIMIENTO');
    expect(returnMovement.captureMode).toBe('OFFLINE');
    expect(returnMovement.deviceId).toBe(device.id);

    const asset = await prisma.extinguisher.findUniqueOrThrow({
      where: { id: base.extinguisherId },
    });
    expect(asset.logisticsStatus).toBe('EN_ALMACEN');
    expect(asset.currentLocationId).toBe(base.warehouseId);
    expect(asset.rowVersion).toBe(3);
  });

  it('S-11-6: el mismo clientUuid con datos distintos se rechaza', async () => {
    const device = await createDevice(fixtures.almacen.id);
    const draft = await movementDraft();
    await postDrafts(almacenToken, device.id, [draft]).expect(200);

    const changed = {
      ...draft,
      payload: {
        ...(draft.payload as Record<string, unknown>),
        reason: 'Motivo distinto al original',
      },
    };

    const response = await postDrafts(almacenToken, device.id, [
      changed,
    ]).expect(200);
    const body = response.body as SubmitDraftsBody;

    expect(body.summary).toEqual({
      confirmed: 0,
      rejected: 1,
      duplicate: 0,
    });
    expect(body.results[0]).toMatchObject({
      status: 'REJECTED',
      code: 'RULE_VIOLATION',
    });
    expect(
      await prisma.movement.count({
        where: { clientUuid: draft.clientUuid as string },
      }),
    ).toBe(1);
  });
});
