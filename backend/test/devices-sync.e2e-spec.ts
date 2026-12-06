import { INestApplication } from '@nestjs/common';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';
import { AuthFixtures, TEST_PASSWORD, seedAuthFixtures } from './e2e-fixtures';
import {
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
  assignedUser: { id: string; fullName: string; email: string };
  lastSyncAt: string | null;
  syncWindow: {
    windowDays: number;
    anchorAt: string;
    expiresAt: string;
    remainingMs: number;
    withinWindow: boolean;
  };
}

interface DeviceListBody {
  data: DeviceBody[];
  meta: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
}

interface ScopeBody {
  serverTime: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    roles: string[];
    permissions: string[];
  };
  device: DeviceBody;
  syncWindow: DeviceBody['syncWindow'];
  locations: Array<{ id: string; code: string; name: string }>;
  extinguisherTypes: Array<{ id: string; code: string; name: string }>;
  externalParties: Array<{ id: string; code: string; name: string }>;
  extinguishers: Array<{
    id: string;
    assetCode: string;
    rowVersion: number;
    type: { id: string };
    currentLocation: { id: string } | null;
  }>;
}

interface StatusBody {
  serverTime: string;
  device: DeviceBody;
  syncWindow: DeviceBody['syncWindow'];
  canSync: boolean;
}

describe('Dispositivos y sincronización (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let fixtures: AuthFixtures;
  let adminToken: string;
  let consultaToken: string;

  const authenticate = async (email: string): Promise<string> => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  };

  const createDevice = (
    token: string,
    body: Record<string, unknown>,
  ): request.Test =>
    request(server)
      .post('/api/v1/devices')
      .set('Authorization', `Bearer ${token}`)
      .send(body);

  const adminDevice = async (
    label = 'Tablet de almacén',
  ): Promise<DeviceBody> => {
    const response = await createDevice(adminToken, {
      label,
      assignedUserId: fixtures.admin.id,
    }).expect(201);
    return response.body as DeviceBody;
  };

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
  });

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedAuthFixtures();
    adminToken = await authenticate(fixtures.admin.email);
    consultaToken = await authenticate(fixtures.consulta.email);
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('T-SYNC-01: registra un dispositivo con código generado y audita el alta', async () => {
    const device = await adminDevice();

    expect(device.code).toMatch(/^DIS-\d{6}$/);
    expect(device.active).toBe(true);
    expect(device.assignedUser.id).toBe(fixtures.admin.id);
    expect(device.lastSyncAt).toBeNull();
    expect(device.syncWindow.windowDays).toBe(7);
    expect(device.syncWindow.withinWindow).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'DEVICE_CREATED', entityId: device.id },
    });
    expect(audit).not.toBeNull();
  });

  it('T-SYNC-02: solo devices.manage crea o lista dispositivos', async () => {
    const deniedCreate = await createDevice(consultaToken, {
      label: 'Tablet no autorizada',
      assignedUserId: fixtures.consulta.id,
    }).expect(403);
    expect((deniedCreate.body as ErrorBody).error.code).toBe('FORBIDDEN');

    await request(server)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(403);

    await request(server)
      .get('/api/v1/devices')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('T-SYNC-03: rechaza asignar un dispositivo a un usuario inactivo', async () => {
    const response = await createDevice(adminToken, {
      label: 'Tablet inactiva',
      assignedUserId: fixtures.inactive.id,
    }).expect(422);

    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    expect(await prisma.device.count()).toBe(0);
  });

  it('T-SYNC-04: cada usuario ve sus dispositivos y no los ajenos', async () => {
    const device = await adminDevice();
    const consultaDeviceResponse = await createDevice(adminToken, {
      label: 'Tablet de consulta',
      assignedUserId: fixtures.consulta.id,
    }).expect(201);
    const consultaDevice = consultaDeviceResponse.body as DeviceBody;

    const mineAdmin = await request(server)
      .get('/api/v1/devices/mine')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    expect(
      (mineAdmin.body as { data: DeviceBody[] }).data.map((row) => row.id),
    ).toContain(device.id);
    expect(
      (mineAdmin.body as { data: DeviceBody[] }).data.map((row) => row.id),
    ).not.toContain(consultaDevice.id);

    const mineConsulta = await request(server)
      .get('/api/v1/devices/mine')
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    expect(
      (mineConsulta.body as { data: DeviceBody[] }).data.map((row) => row.id),
    ).toEqual([consultaDevice.id]);

    const denied = await request(server)
      .get(`/api/v1/sync/scope?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(404);
    expect((denied.body as ErrorBody).error.code).toBe('NOT_FOUND');
  });

  it('T-SYNC-05: descarga el alcance y actualiza lastSyncAt', async () => {
    const base = await createBaseFixtures();
    const device = await adminDevice();

    const response = await request(server)
      .get(`/api/v1/sync/scope?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const scope = response.body as ScopeBody;

    expect(scope.device.lastSyncAt).not.toBeNull();
    expect(scope.syncWindow.withinWindow).toBe(true);
    expect(scope.user.permissions).toContain('devices.manage');
    expect(scope.locations.map((row) => row.id)).toContain(base.warehouseId);
    expect(scope.extinguisherTypes.map((row) => row.id)).toContain(base.typeId);
    expect(scope.externalParties.map((row) => row.id)).toContain(
      base.providerId,
    );
    expect(scope.extinguishers.map((row) => row.id)).toContain(
      base.extinguisherId,
    );

    const stored = await prisma.device.findUnique({
      where: { id: device.id },
      select: { lastSyncAt: true },
    });
    expect(stored?.lastSyncAt).not.toBeNull();
  });

  it('T-SYNC-06: el estado no renueva la ventana y refleja canSync', async () => {
    const device = await adminDevice();
    const before = await prisma.device.findUnique({
      where: { id: device.id },
      select: { lastSyncAt: true },
    });

    const response = await request(server)
      .get(`/api/v1/sync/status?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const status = response.body as StatusBody;

    expect(status.canSync).toBe(true);
    expect(status.syncWindow.withinWindow).toBe(true);

    const after = await prisma.device.findUnique({
      where: { id: device.id },
      select: { lastSyncAt: true },
    });
    expect(after?.lastSyncAt).toEqual(before?.lastSyncAt);
  });

  it('T-SYNC-07: rechaza el alcance de un dispositivo inactivo', async () => {
    const device = await adminDevice();
    await request(server)
      .patch(`/api/v1/devices/${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false })
      .expect(200);

    const denied = await request(server)
      .get(`/api/v1/sync/scope?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect((denied.body as ErrorBody).error.code).toBe('DEVICE_INACTIVE');

    const statusResponse = await request(server)
      .get(`/api/v1/sync/status?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const status = statusResponse.body as StatusBody;
    expect(status.device.active).toBe(false);
    expect(status.canSync).toBe(false);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'DEVICE_UPDATED', entityId: device.id },
    });
    expect(audit).not.toBeNull();
  });

  it('T-SYNC-08: rechaza el alcance fuera de la ventana de 7 días', async () => {
    const device = await adminDevice();
    const expiredAt = new Date(Date.now() - 8 * 24 * 60 * 60 * 1000);
    await prisma.device.update({
      where: { id: device.id },
      data: { lastSyncAt: expiredAt },
    });

    const denied = await request(server)
      .get(`/api/v1/sync/scope?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(409);
    expect((denied.body as ErrorBody).error.code).toBe('SYNC_WINDOW_EXPIRED');

    const statusResponse = await request(server)
      .get(`/api/v1/sync/status?deviceId=${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const status = statusResponse.body as StatusBody;
    expect(status.canSync).toBe(false);
    expect(status.syncWindow.withinWindow).toBe(false);

    const stored = await prisma.device.findUnique({
      where: { id: device.id },
      select: { lastSyncAt: true },
    });
    expect(stored?.lastSyncAt?.getTime()).toBe(expiredAt.getTime());
  });

  it('T-SYNC-09: devices.manage puede consultar el alcance de otro usuario', async () => {
    const consultaDeviceResponse = await createDevice(adminToken, {
      label: 'Tablet de consulta',
      assignedUserId: fixtures.consulta.id,
    }).expect(201);
    const consultaDevice = consultaDeviceResponse.body as DeviceBody;

    await request(server)
      .get(`/api/v1/sync/scope?deviceId=${consultaDevice.id}`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);

    await request(server)
      .get(`/api/v1/sync/scope?deviceId=${consultaDevice.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
  });

  it('T-SYNC-10: el listado filtra por estado y texto', async () => {
    const device = await adminDevice('Tablet Norte');
    await createDevice(adminToken, {
      label: 'Tablet Sur',
      assignedUserId: fixtures.admin.id,
    }).expect(201);
    await request(server)
      .patch(`/api/v1/devices/${device.id}`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ active: false })
      .expect(200);

    const activeResponse = await request(server)
      .get('/api/v1/devices?active=true')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const active = activeResponse.body as DeviceListBody;
    expect(active.data).toHaveLength(1);
    expect(active.data[0]?.label).toBe('Tablet Sur');

    const searchResponse = await request(server)
      .get('/api/v1/devices?search=Norte')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const search = searchResponse.body as DeviceListBody;
    expect(search.data).toHaveLength(1);
    expect(search.data[0]?.id).toBe(device.id);
  });
});
