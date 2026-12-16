import { INestApplication } from '@nestjs/common';
import { EmailDigestStatus, EmailOutboxStatus } from '@prisma/client';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';
import { AuthFixtures, TEST_PASSWORD, seedAuthFixtures } from './e2e-fixtures';
import { prisma, resetDatabase } from './integration/test-db';
import { EmailDigestService } from '../src/modules/notifications/email-digest.service';
import { EmailTransportService } from '../src/modules/notifications/email-transport.service';

interface ErrorBody {
  error: { code: string; message: string };
}

interface EmailSettingsBody {
  data: {
    id: string | null;
    enabled: boolean;
    sendHour: number;
    sendMinute: number;
    includeExpired: boolean;
    includeDueSoon: boolean;
    lastRunDate: string | null;
    lastRunStatus: EmailDigestStatus | null;
  };
}

interface RunBody {
  data: {
    digestDate: string;
    status: EmailDigestStatus | 'DISABLED' | 'NOT_DUE';
    totalItems: number;
    recipients: number;
    created: number;
    sent: number;
    failed: number;
    pending: number;
  };
}

interface OutboxBody {
  data: Array<{
    id: string;
    digestDate: string;
    recipientEmail: string;
    status: EmailOutboxStatus;
    attempts: number;
    lastError: string | null;
    itemCount: number;
  }>;
  meta: { page: number; pageSize: number; total: number; totalPages: number };
}

function limaToday(): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date());
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

describe('Notificaciones por correo (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let fixtures: AuthFixtures;
  let transport: EmailTransportService;
  let digest: EmailDigestService;
  let adminToken: string;
  let consultaToken: string;
  let almacenToken: string;
  let seguridadToken: string;

  const authenticate = async (email: string): Promise<string> => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  };

  const createAlertFixture = async (options: {
    dueDate: string;
    dueSoonThreshold?: number;
  }): Promise<{ extinguisherId: string; assetCode: string }> => {
    const typeId = randomUUID();
    await prisma.extinguisherType.create({
      data: {
        id: typeId,
        code: `TIPO-${typeId.slice(0, 8)}`,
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
        code: `UBI-${sedeId.slice(0, 6)}`,
        name: 'Sede Central',
        type: 'SEDE',
        createdById: fixtures.admin.id,
      },
    });

    const warehouseId = randomUUID();
    await prisma.location.create({
      data: {
        id: warehouseId,
        code: `UBI-${warehouseId.slice(0, 6)}`,
        name: 'Almacén Central',
        type: 'ALMACEN',
        parentId: sedeId,
        createdById: fixtures.admin.id,
      },
    });

    const extinguisherId = randomUUID();
    const assetCode = `EXT-${extinguisherId.slice(0, 8).toUpperCase()}`;
    await prisma.extinguisher.create({
      data: {
        id: extinguisherId,
        assetCode,
        typeId,
        capacityValue: '6.00',
        capacityUnit: 'KG',
        logisticsStatus: 'EN_ALMACEN',
        technicalCondition: 'OPERATIVO',
        placementType: 'INTERNAL',
        currentLocationId: warehouseId,
        createdById: fixtures.admin.id,
      },
    });

    await prisma.dueDate.create({
      data: {
        id: randomUUID(),
        extinguisherId,
        eventType: 'RECARGA',
        dueDate: new Date(`${options.dueDate}T00:00:00.000Z`),
        sourceType: 'EXTINGUISHER',
        sourceId: extinguisherId,
      },
    });

    if (options.dueSoonThreshold !== undefined) {
      await prisma.alertSetting.create({
        data: {
          id: randomUUID(),
          eventType: 'RECARGA',
          daysBefore: options.dueSoonThreshold,
          enabled: true,
          updatedById: fixtures.admin.id,
        },
      });
    }

    return { extinguisherId, assetCode };
  };

  const enableSettings = (): request.Test =>
    request(server)
      .put('/api/v1/notifications/email/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: true });

  const runDigest = (token = adminToken): request.Test =>
    request(server)
      .post('/api/v1/notifications/email/run')
      .set('Authorization', `Bearer ${token}`);

  const getSettings = (token = adminToken): request.Test =>
    request(server)
      .get('/api/v1/notifications/email/settings')
      .set('Authorization', `Bearer ${token}`);

  const listOutbox = (
    query: Record<string, string> = {},
    token = adminToken,
  ): request.Test =>
    request(server)
      .get('/api/v1/notifications/email/outbox')
      .query(query)
      .set('Authorization', `Bearer ${token}`);

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    transport = app.get(EmailTransportService);
    digest = app.get(EmailDigestService);
  });

  beforeEach(async () => {
    await resetDatabase();
    transport.clearSentEmails();
    fixtures = await seedAuthFixtures();
    adminToken = await authenticate(fixtures.admin.email);
    consultaToken = await authenticate(fixtures.consulta.email);
    almacenToken = await authenticate(fixtures.almacen.email);
    seguridadToken = await authenticate(fixtures.seguridad.email);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
  });

  it('T-MAIL-01: sin configuración devuelve 07:00, ambas categorías y desactivado', async () => {
    const response = await getSettings().expect(200);
    const settings = (response.body as EmailSettingsBody).data;

    expect(settings.enabled).toBe(false);
    expect(settings.sendHour).toBe(7);
    expect(settings.sendMinute).toBe(0);
    expect(settings.includeExpired).toBe(true);
    expect(settings.includeDueSoon).toBe(true);
    expect(settings.lastRunDate).toBeNull();
  });

  it('T-MAIL-05: solo reciben el resumen usuarios activos con alerts.read', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });

    const roleId = randomUUID();
    await prisma.role.create({
      data: {
        id: roleId,
        code: 'SIN_ALERTAS',
        name: 'SIN_ALERTAS',
        isSystem: true,
      },
    });
    const dashboard = await prisma.permission.findUniqueOrThrow({
      where: { code: 'dashboard.read' },
    });
    await prisma.rolePermission.create({
      data: { roleId, permissionId: dashboard.id },
    });
    const userId = randomUUID();
    await prisma.user.create({
      data: {
        id: userId,
        email: 'sin-alertas@test.local',
        passwordHash: 'hash-de-pruebas',
        fullName: 'Sin alertas',
        active: true,
      },
    });
    await prisma.userRole.create({ data: { userId, roleId } });

    await enableSettings().expect(200);
    const response = await runDigest().expect(200);
    const result = (response.body as RunBody).data;

    expect(result.status).toBe('SENT');
    expect(result.recipients).toBe(4);

    const outbox = await prisma.emailOutbox.findMany({
      select: { recipientEmail: true },
      orderBy: { recipientEmail: 'asc' },
    });
    const recipients = outbox.map((row) => row.recipientEmail);
    expect(recipients).toEqual([
      fixtures.admin.email,
      fixtures.almacen.email,
      fixtures.consulta.email,
      fixtures.seguridad.email,
    ]);
    expect(recipients).not.toContain('sin-alertas@test.local');
    expect(recipients).not.toContain(fixtures.inactive.email);
  });

  it('T-MAIL-06: ejecutar dos veces el mismo día no duplica filas ni correos', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });
    await enableSettings().expect(200);

    const first = await runDigest().expect(200);
    expect((first.body as RunBody).data.sent).toBe(4);
    expect(transport.getSentEmails()).toHaveLength(4);

    const second = await runDigest().expect(200);
    const secondResult = (second.body as RunBody).data;
    expect(secondResult.created).toBe(0);
    expect(secondResult.sent).toBe(0);
    expect(secondResult.status).toBe('SENT');
    expect(transport.getSentEmails()).toHaveLength(4);
    expect(await prisma.emailOutbox.count()).toBe(4);
  });

  it('T-MAIL-07: la configuración desactivada no genera cola y run responde 409', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });

    const response = await runDigest().expect(409);
    expect((response.body as ErrorBody).error.code).toBe(
      'EMAIL_DIGEST_DISABLED',
    );
    expect(await prisma.emailOutbox.count()).toBe(0);
    expect(transport.getSentEmails()).toHaveLength(0);
  });

  it('T-MAIL-08: sin destinatarios termina NO_RECIPIENTS sin error 500', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });
    const alertsRead = await prisma.permission.findUniqueOrThrow({
      where: { code: 'alerts.read' },
    });
    const adminRole = await prisma.role.findUniqueOrThrow({
      where: { code: 'ADMIN' },
    });
    await prisma.rolePermission.deleteMany({
      where: { roleId: adminRole.id, permissionId: alertsRead.id },
    });
    await prisma.user.updateMany({
      where: { id: { not: fixtures.admin.id } },
      data: { active: false },
    });

    await enableSettings().expect(200);
    const response = await runDigest().expect(200);
    const result = (response.body as RunBody).data;

    expect(result.status).toBe('NO_RECIPIENTS');
    expect(result.recipients).toBe(0);
    expect(await prisma.emailOutbox.count()).toBe(0);
    expect(transport.getSentEmails()).toHaveLength(0);
  });

  it('T-MAIL-09: sin alertas termina NO_ALERTS y no envía correo vacío', async () => {
    await enableSettings().expect(200);

    const response = await runDigest().expect(200);
    const result = (response.body as RunBody).data;

    expect(result.status).toBe('NO_ALERTS');
    expect(result.totalItems).toBe(0);
    expect(await prisma.emailOutbox.count()).toBe(0);
    expect(transport.getSentEmails()).toHaveLength(0);
  });

  it('T-MAIL-10: el correo de prueba solo llega al actor y exige alerts.settings', async () => {
    const fixture = await createAlertFixture({
      dueDate: addDays(limaToday(), 5),
      dueSoonThreshold: 30,
    });

    const response = await request(server)
      .post('/api/v1/notifications/email/test')
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(200);
    const body = response.body as {
      data: { sent: boolean; recipient: string; itemCount: number };
    };

    expect(body.data.sent).toBe(true);
    expect(body.data.recipient).toBe(fixtures.admin.email);
    expect(body.data.itemCount).toBe(1);
    const sent = transport.getSentEmails();
    expect(sent).toHaveLength(1);
    expect(sent[0].to).toBe(fixtures.admin.email);
    expect(sent[0].subject).toContain('[Prueba]');
    expect(sent[0].text).toContain(fixture.assetCode);
    expect(sent[0].text).not.toMatch(/serie|documento|ubicaci[oó]n|proveedor/i);

    await request(server)
      .post('/api/v1/notifications/email/test')
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(403);
    await request(server)
      .post('/api/v1/notifications/email/test')
      .set('Authorization', `Bearer ${almacenToken}`)
      .expect(403);
    await request(server)
      .post('/api/v1/notifications/email/test')
      .set('Authorization', `Bearer ${seguridadToken}`)
      .expect(403);
  });

  it('T-MAIL-11: un fallo de transporte conserva la fila, cuenta intentos y no audita el cuerpo', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });
    await enableSettings().expect(200);

    const send = jest
      .spyOn(transport, 'send')
      .mockRejectedValue(new Error('SMTP caído'));

    const first = await runDigest().expect(200);
    expect((first.body as RunBody).data.pending).toBe(4);
    expect((first.body as RunBody).data.failed).toBe(0);

    let rows = await prisma.emailOutbox.findMany({
      orderBy: { recipientEmail: 'asc' },
    });
    expect(rows).toHaveLength(4);
    expect(rows[0].status).toBe(EmailOutboxStatus.PENDING);
    expect(rows[0].attempts).toBe(1);
    expect(rows[0].lastError).toContain('SMTP caído');

    await runDigest().expect(200);
    await runDigest().expect(200);

    rows = await prisma.emailOutbox.findMany({
      orderBy: { recipientEmail: 'asc' },
    });
    expect(rows.every((row) => row.attempts === 3)).toBe(true);
    expect(rows.every((row) => row.status === EmailOutboxStatus.FAILED)).toBe(
      true,
    );
    expect(await prisma.emailOutbox.count()).toBe(4);
    expect(transport.getSentEmails()).toHaveLength(0);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'EMAIL_DIGEST_RUN' },
      orderBy: { createdAt: 'desc' },
    });
    const serialized = JSON.stringify(audit?.afterData ?? {});
    expect(serialized).not.toContain('SMTP caído');
    expect(serialized).not.toContain('EXT-');
    expect(serialized).not.toContain('@test.local');
    expect(send).toHaveBeenCalled();
  });

  it('T-MAIL-12: la configuración se audita y la cola se pagina y filtra', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });
    const updated = await request(server)
      .put('/api/v1/notifications/email/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ enabled: true, sendHour: 8, includeDueSoon: false })
      .expect(200);
    const settings = (updated.body as EmailSettingsBody).data;
    expect(settings.sendHour).toBe(8);
    expect(settings.includeDueSoon).toBe(false);

    await runDigest().expect(200);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'EMAIL_SETTINGS_UPDATED' },
      orderBy: { createdAt: 'desc' },
    });
    expect(audit?.actorUserId).toBe(fixtures.admin.id);
    const serialized = JSON.stringify(audit?.afterData ?? {});
    expect(serialized).toContain('sendHour');
    expect(serialized).not.toContain('@test.local');

    const page = await listOutbox({
      page: '1',
      pageSize: '2',
      status: 'SENT',
      digestDate: limaToday(),
    }).expect(200);
    const body = page.body as OutboxBody;
    expect(body.meta).toEqual({
      page: 1,
      pageSize: 2,
      total: 4,
      totalPages: 2,
    });
    expect(body.data).toHaveLength(2);
    expect(body.data.every((row) => row.status === 'SENT')).toBe(true);

    await listOutbox({ pageSize: '500' }).expect(422);
    await listOutbox({ status: 'INVALIDO' }).expect(422);
    await getSettings(consultaToken).expect(403);
    await listOutbox({}, seguridadToken).expect(403);
  });

  it('T-MAIL-13: el programador usa la hora local y no ejecuta antes de la hora', async () => {
    await createAlertFixture({ dueDate: addDays(limaToday(), -3) });
    await enableSettings().expect(200);

    const beforeHour = await digest.runScheduled(
      new Date('2026-12-14T11:00:00.000Z'),
    );
    expect(beforeHour).toBeNull();
    expect(await prisma.emailOutbox.count()).toBe(0);

    const atHour = await digest.runScheduled(
      new Date('2026-12-14T12:00:00.000Z'),
    );
    expect(atHour?.status).toBe('SENT');
    expect(atHour?.digestDate).toBe('2026-12-14');
    expect(await prisma.emailOutbox.count()).toBe(4);

    const again = await digest.runScheduled(
      new Date('2026-12-14T12:01:00.000Z'),
    );
    expect(again?.created).toBe(0);
    expect(transport.getSentEmails()).toHaveLength(4);
  });

  it('T-MAIL-15: valida la hora y las categorías de la configuración', async () => {
    await request(server)
      .put('/api/v1/notifications/email/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sendHour: 24 })
      .expect(422);
    await request(server)
      .put('/api/v1/notifications/email/settings')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ sendMinute: 60 })
      .expect(422);
  });
});
