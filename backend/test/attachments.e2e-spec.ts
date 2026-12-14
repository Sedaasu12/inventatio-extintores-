import { INestApplication } from '@nestjs/common';
import { randomUUID, createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import type { Server } from 'node:http';
import request from 'supertest';
import { createTestApp } from './e2e-app';
import { AuthFixtures, TEST_PASSWORD, seedAuthFixtures } from './e2e-fixtures';
import { prisma, resetDatabase } from './integration/test-db';

interface ErrorBody {
  error: { code: string; message: string; details?: unknown };
}

interface AltaBody {
  id: string;
  assetCode: string;
  extinguisher: { id: string; rowVersion: number; createdAt: string };
  movement: { id: string; movedAt: string };
}

interface ServiceView {
  id: string;
  maintenanceOrderId: string | null;
  serviceType: string;
}

interface InspectionView {
  id: string;
  extinguisher: { id: string; assetCode: string };
}

interface AttachmentView {
  id: string;
  entityType: string;
  entityId: string;
  fileName: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  status: string;
  uploadedBy: { id: string; fullName: string };
  uploadedAt: string;
  voidedBy: { id: string; fullName: string } | null;
  voidedAt: string | null;
  voidReason: string | null;
}

interface Catalog {
  typeId: string;
  warehouseA: string;
}

const PDF = Buffer.concat([
  Buffer.from('%PDF-1.7\n', 'ascii'),
  Buffer.from([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]),
]);
const PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00,
]);
const GIF = Buffer.from('GIF89a-no-soy-pdf', 'ascii');

function pdfWith(comment: string): Buffer {
  return Buffer.concat([PDF, Buffer.from(`%${comment}\n`, 'ascii')]);
}

describe('Adjuntos de mantenimiento e inspecciones (e2e)', () => {
  let app: INestApplication;
  let server: Server;
  let fixtures: AuthFixtures;
  let adminToken: string;
  let almacenToken: string;
  let seguridadToken: string;
  let consultaToken: string;
  let catalog: Catalog;
  let uploadsDir: string;

  const authenticate = async (email: string): Promise<string> => {
    const response = await request(server)
      .post('/api/v1/auth/login')
      .send({ email, password: TEST_PASSWORD })
      .expect(200);
    return (response.body as { accessToken: string }).accessToken;
  };

  const altaPayload = (
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> => ({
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

  const createExtinguisher = async (): Promise<AltaBody> => {
    const response = await request(server)
      .post('/api/v1/extinguishers')
      .set('Authorization', `Bearer ${adminToken}`)
      .set('Idempotency-Key', randomUUID())
      .send(altaPayload())
      .expect(201);
    return response.body as AltaBody;
  };

  const at = (created: AltaBody, seconds: number): string => {
    const base = Math.max(
      new Date(created.movement.movedAt).getTime(),
      new Date(created.extinguisher.createdAt).getTime(),
    );
    return new Date(base + seconds * 1000).toISOString();
  };

  const createInspection = async (extinguisherId: string): Promise<string> => {
    const response = await request(server)
      .post(`/api/v1/extinguishers/${extinguisherId}/inspections`)
      .set('Authorization', `Bearer ${seguridadToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        inspectedAt: new Date().toISOString(),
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
      })
      .expect(201);
    return (response.body as { inspection: InspectionView }).inspection.id;
  };

  const createService = async (created: AltaBody): Promise<string> => {
    const response = await request(server)
      .post(`/api/v1/extinguishers/${created.id}/services`)
      .set('Authorization', `Bearer ${seguridadToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        serviceType: 'MANTENIMIENTO',
        performedAt: at(created, 10),
        performedByUserId: fixtures.admin.id,
        result: 'APROBADO',
        nextDueDate: '2027-11-19',
        notes: 'Servicio interno de taller.',
      })
      .expect(201);
    return (response.body as ServiceView).id;
  };

  const uploadInspection = (
    token: string,
    inspectionId: string,
    file: { content: Buffer; name: string; type: string },
  ): request.Test =>
    request(server)
      .post(`/api/v1/inspections/${inspectionId}/attachments`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file.content, {
        filename: file.name,
        contentType: file.type,
      });

  const uploadMaintenance = (
    token: string,
    serviceId: string,
    file: { content: Buffer; name: string; type: string },
  ): request.Test =>
    request(server)
      .post(`/api/v1/maintenance-services/${serviceId}/attachments`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file.content, {
        filename: file.name,
        contentType: file.type,
      });

  const uploadMovement = (
    token: string,
    movementId: string,
    file: { content: Buffer; name: string; type: string },
  ): request.Test =>
    request(server)
      .post(`/api/v1/movements/${movementId}/attachments`)
      .set('Authorization', `Bearer ${token}`)
      .attach('file', file.content, {
        filename: file.name,
        contentType: file.type,
      });

  const pdf = (
    name = 'acta.pdf',
  ): { content: Buffer; name: string; type: string } => ({
    content: PDF,
    name,
    type: 'application/pdf',
  });

  beforeAll(async () => {
    app = await createTestApp();
    server = app.getHttpServer() as Server;
    uploadsDir = process.env.UPLOADS_DIR ?? '';
    if (uploadsDir !== '') {
      await rm(uploadsDir, { recursive: true, force: true });
    }
  });

  beforeEach(async () => {
    await resetDatabase();
    fixtures = await seedAuthFixtures();
    adminToken = await authenticate(fixtures.admin.email);
    almacenToken = await authenticate(fixtures.almacen.email);
    seguridadToken = await authenticate(fixtures.seguridad.email);
    consultaToken = await authenticate(fixtures.consulta.email);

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

    const warehouseA = randomUUID();
    await prisma.location.create({
      data: {
        id: warehouseA,
        code: 'UBI-000101',
        name: 'Almacén Central',
        type: 'ALMACEN',
        parentId: sedeId,
        createdById: fixtures.admin.id,
      },
    });

    catalog = { typeId, warehouseA };
  });

  afterAll(async () => {
    await app.close();
    await prisma.$disconnect();
    if (uploadsDir !== '') {
      await rm(uploadsDir, { recursive: true, force: true });
    }
  });

  it('T-ATT-01: sube un PDF a una inspección, lo lista y audita la carga', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const response = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf('acta de inspección.pdf'),
    ).expect(201);
    const body = response.body as AttachmentView;

    expect(body.entityType).toBe('INSPECTION');
    expect(body.entityId).toBe(inspectionId);
    expect(body.fileName).toBe('acta de inspección.pdf');
    expect(body.mimeType).toBe('application/pdf');
    expect(body.sizeBytes).toBe(PDF.length);
    expect(body.status).toBe('ACTIVE');
    expect(body.checksumSha256).toBe(
      createHash('sha256').update(PDF).digest('hex'),
    );
    expect(body.uploadedBy.id).toBe(fixtures.seguridad.id);

    const list = await request(server)
      .get(`/api/v1/inspections/${inspectionId}/attachments`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    const rows = list.body as AttachmentView[];
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(body.id);

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ATTACHMENT_ADDED', entityId: inspectionId },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorUserId).toBe(fixtures.seguridad.id);
  });

  it('T-ATT-02: descarga solo con sesión y conserva el contenido', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const uploaded = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf('certificado.pdf'),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;

    await request(server)
      .get(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/download`,
      )
      .expect(401);

    const download = await request(server)
      .get(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/download`,
      )
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);

    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['content-disposition']).toContain(
      'certificado.pdf',
    );
    expect(download.headers['cache-control']).toContain('no-store');
    expect(Buffer.compare(download.body as Buffer, PDF)).toBe(0);
  });

  it('T-ATT-03: cada módulo exige su propio permiso y el adjunto es independiente', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);
    const serviceId = await createService(created);

    await uploadInspection(seguridadToken, inspectionId, pdf()).expect(201);

    const inspectionRow = await prisma.attachment.findFirstOrThrow({
      where: { entityType: 'INSPECTION', entityId: inspectionId },
    });

    // El almacén puede gestionar mantenimiento, no inspecciones.
    await uploadInspection(almacenToken, inspectionId, pdf('otro.pdf')).expect(
      403,
    );
    // Consulta solo lee: no puede subir a mantenimiento.
    await uploadMaintenance(consultaToken, serviceId, pdf('otro.pdf')).expect(
      403,
    );
    // El adjunto de inspección no se alcanza por la ruta de mantenimiento.
    await request(server)
      .get(
        `/api/v1/maintenance-services/${serviceId}/attachments/${inspectionRow.id}/download`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    const serviceApi = await uploadMaintenance(almacenToken, serviceId, {
      content: PNG,
      name: 'foto.png',
      type: 'image/png',
    }).expect(201);
    expect((serviceApi.body as AttachmentView).mimeType).toBe('image/png');
  });

  it('T-ATT-04: rechaza un tipo no permitido aunque el nombre diga .pdf', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const response = await uploadInspection(seguridadToken, inspectionId, {
      content: GIF,
      name: 'disfrazado.pdf',
      type: 'application/pdf',
    }).expect(422);

    expect((response.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_TYPE_INVALID',
    );
    expect(
      await prisma.attachment.count({ where: { entityId: inspectionId } }),
    ).toBe(0);
  });

  it('T-ATT-05: rechaza un archivo vacío sin crear fila', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const response = await uploadInspection(seguridadToken, inspectionId, {
      content: Buffer.alloc(0),
      name: 'vacio.pdf',
      type: 'application/pdf',
    }).expect(422);

    expect((response.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');
    expect(
      await prisma.attachment.count({ where: { entityId: inspectionId } }),
    ).toBe(0);
  });

  it('T-ATT-06: rechaza un archivo de más de 5 MB sin crear fila', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const tooLarge = Buffer.alloc(5 * 1024 * 1024 + 1, 0x41);
    PDF.copy(tooLarge, 0);

    const response = await uploadInspection(seguridadToken, inspectionId, {
      content: tooLarge,
      name: 'enorme.pdf',
      type: 'application/pdf',
    }).expect(422);

    expect((response.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_TOO_LARGE',
    );
    expect(
      await prisma.attachment.count({ where: { entityId: inspectionId } }),
    ).toBe(0);
  });

  it('T-ATT-07: rechaza el mismo archivo activo por checksum', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    await uploadInspection(seguridadToken, inspectionId, pdf()).expect(201);
    const duplicate = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf('otro-nombre.pdf'),
    ).expect(409);

    expect((duplicate.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_DUPLICATE',
    );
    expect(
      await prisma.attachment.count({ where: { entityId: inspectionId } }),
    ).toBe(1);
  });

  it('T-ATT-08: limita a cinco adjuntos activos por registro', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    for (let index = 0; index < 5; index += 1) {
      await uploadInspection(seguridadToken, inspectionId, {
        content: pdfWith(`variante-${index}`),
        name: `evidencia-${index}.pdf`,
        type: 'application/pdf',
      }).expect(201);
    }

    const sixth = await uploadInspection(seguridadToken, inspectionId, {
      content: pdfWith('variante-6'),
      name: 'evidencia-6.pdf',
      type: 'application/pdf',
    }).expect(409);
    expect((sixth.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_LIMIT_REACHED',
    );

    expect(
      await prisma.attachment.count({
        where: { entityId: inspectionId, status: 'ACTIVE' },
      }),
    ).toBe(5);

    // Anular uno libera un cupo.
    const active = await prisma.attachment.findFirstOrThrow({
      where: { entityId: inspectionId, status: 'ACTIVE' },
    });
    await request(server)
      .post(`/api/v1/inspections/${inspectionId}/attachments/${active.id}/void`)
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'Se adjuntó el archivo equivocado.' })
      .expect(200);

    await uploadInspection(seguridadToken, inspectionId, {
      content: pdfWith('variante-6'),
      name: 'evidencia-6.pdf',
      type: 'application/pdf',
    }).expect(201);
  });

  it('T-ATT-09: anula con motivo, conserva el archivo y permite volver a subirlo', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const uploaded = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf(),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;

    const voided = await request(server)
      .post(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/void`,
      )
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'El certificado correspondía a otro equipo.' })
      .expect(200);
    const body = voided.body as AttachmentView;

    expect(body.status).toBe('VOIDED');
    expect(body.voidReason).toBe('El certificado correspondía a otro equipo.');
    expect(body.voidedBy?.id).toBe(fixtures.seguridad.id);
    expect(body.voidedAt).not.toBeNull();

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ATTACHMENT_VOIDED', entityId: inspectionId },
    });
    expect(audit).not.toBeNull();

    // El archivo sigue disponible para descarga autenticada (no hay borrado).
    await request(server)
      .get(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/download`,
      )
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);

    // El duplicado solo se compara contra adjuntos activos.
    await uploadInspection(seguridadToken, inspectionId, pdf()).expect(201);
  });

  it('T-ATT-10: exige motivo válido y no permite anular dos veces', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    const uploaded = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf(),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;

    const shortReason = await request(server)
      .post(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/void`,
      )
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'mal' })
      .expect(422);
    expect((shortReason.body as ErrorBody).error.code).toBe('VALIDATION_ERROR');

    await request(server)
      .post(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/void`,
      )
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'Archivo duplicado por error.' })
      .expect(200);

    const twice = await request(server)
      .post(
        `/api/v1/inspections/${inspectionId}/attachments/${attachment.id}/void`,
      )
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'Se intenta anular de nuevo.' })
      .expect(409);
    expect((twice.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_ALREADY_VOIDED',
    );
  });

  it('T-ATT-11: responde 404 para entidad o adjunto inexistente', async () => {
    const created = await createExtinguisher();
    const inspectionId = await createInspection(created.id);

    await uploadInspection(seguridadToken, inspectionId, pdf()).expect(201);

    const inspectionMissing = await request(server)
      .get(`/api/v1/inspections/${randomUUID()}/attachments`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(404);
    expect((inspectionMissing.body as ErrorBody).error.code).toBe(
      'INSPECTION_NOT_FOUND',
    );

    const attachmentMissing = await request(server)
      .get(
        `/api/v1/inspections/${inspectionId}/attachments/${randomUUID()}/download`,
      )
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(404);
    expect((attachmentMissing.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_NOT_FOUND',
    );

    const serviceMissing = await uploadMaintenance(
      almacenToken,
      randomUUID(),
      pdf('otro.pdf'),
    ).expect(404);
    expect((serviceMissing.body as ErrorBody).error.code).toBe(
      'MAINTENANCE_SERVICE_NOT_FOUND',
    );
  });

  it('T-ATT-15: sube un PDF a un movimiento, lo lista y audita la carga', async () => {
    const created = await createExtinguisher();
    const movementId = created.movement.id;

    const response = await uploadMovement(
      adminToken,
      movementId,
      pdf('vale de ingreso.pdf'),
    ).expect(201);
    const body = response.body as AttachmentView;

    expect(body.entityType).toBe('MOVEMENT');
    expect(body.entityId).toBe(movementId);
    expect(body.fileName).toBe('vale de ingreso.pdf');
    expect(body.mimeType).toBe('application/pdf');
    expect(body.status).toBe('ACTIVE');
    expect(body.uploadedBy.id).toBe(fixtures.admin.id);

    const list = await request(server)
      .get(`/api/v1/movements/${movementId}/attachments`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
    expect((list.body as AttachmentView[]).map((row) => row.id)).toEqual([
      body.id,
    ]);

    const row = await prisma.attachment.findUniqueOrThrow({
      where: { id: body.id },
    });
    expect(row.storageKey.startsWith('movement/')).toBe(true);

    const audit = await prisma.auditLog.findFirst({
      where: {
        action: 'ATTACHMENT_ADDED',
        entityId: movementId,
      },
    });
    expect(audit).not.toBeNull();
    expect(audit?.actorUserId).toBe(fixtures.admin.id);
  });

  it('T-ATT-16: descarga el adjunto de un movimiento solo con sesión', async () => {
    const created = await createExtinguisher();
    const movementId = created.movement.id;

    const uploaded = await uploadMovement(
      adminToken,
      movementId,
      pdf('guia de remisión.pdf'),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;
    const url = `/api/v1/movements/${movementId}/attachments/${attachment.id}/download`;

    await request(server).get(url).expect(401);

    const download = await request(server)
      .get(url)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);

    expect(download.headers['content-type']).toContain('application/pdf');
    expect(download.headers['content-disposition']).toContain(
      "filename*=UTF-8''guia%20de%20remisi%C3%B3n.pdf",
    );
    expect(download.headers['cache-control']).toContain('no-store');
    expect(Buffer.compare(download.body as Buffer, PDF)).toBe(0);
  });

  it('T-ATT-17: exige movements.create para escribir y aísla los adjuntos por entidad', async () => {
    const created = await createExtinguisher();
    const movementId = created.movement.id;

    await uploadMovement(
      consultaToken,
      movementId,
      pdf('sin-permiso.pdf'),
    ).expect(403);

    const uploaded = await uploadMovement(
      almacenToken,
      movementId,
      pdf('vale.pdf'),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;

    await request(server)
      .post(`/api/v1/movements/${movementId}/attachments/${attachment.id}/void`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .send({ reason: 'No debería poder anular.' })
      .expect(403);

    // El adjunto de una inspección no se alcanza por la ruta del movimiento.
    const inspectionId = await createInspection(created.id);
    const inspectionUpload = await uploadInspection(
      seguridadToken,
      inspectionId,
      pdf('acta de inspección.pdf'),
    ).expect(201);
    const inspectionAttachment = inspectionUpload.body as AttachmentView;

    await request(server)
      .get(
        `/api/v1/movements/${movementId}/attachments/${inspectionAttachment.id}/download`,
      )
      .set('Authorization', `Bearer ${adminToken}`)
      .expect(404);

    const missing = await request(server)
      .get(`/api/v1/movements/${randomUUID()}/attachments`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(404);
    expect((missing.body as ErrorBody).error.code).toBe('MOVEMENT_NOT_FOUND');
  });

  it('T-ATT-18: aplica duplicado y límite de cinco al movimiento', async () => {
    const created = await createExtinguisher();
    const movementId = created.movement.id;

    await uploadMovement(adminToken, movementId, pdf()).expect(201);
    const duplicate = await uploadMovement(
      adminToken,
      movementId,
      pdf('copia.pdf'),
    ).expect(409);
    expect((duplicate.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_DUPLICATE',
    );

    for (let index = 1; index < 5; index += 1) {
      await uploadMovement(adminToken, movementId, {
        content: pdfWith(`movimiento-${index}`),
        name: `evidencia-${index}.pdf`,
        type: 'application/pdf',
      }).expect(201);
    }

    const sixth = await uploadMovement(adminToken, movementId, {
      content: pdfWith('movimiento-6'),
      name: 'evidencia-6.pdf',
      type: 'application/pdf',
    }).expect(409);
    expect((sixth.body as ErrorBody).error.code).toBe(
      'ATTACHMENT_LIMIT_REACHED',
    );
    expect(
      await prisma.attachment.count({
        where: { entityId: movementId, status: 'ACTIVE' },
      }),
    ).toBe(5);
  });

  it('T-ATT-19: adjunta y anula el acta de una baja conservando el archivo', async () => {
    const created = await createExtinguisher();

    await request(server)
      .post(`/api/v1/extinguishers/${created.id}/retire`)
      .set('Authorization', `Bearer ${seguridadToken}`)
      .set('Idempotency-Key', randomUUID())
      .send({
        movedAt: new Date().toISOString(),
        authorizedBy: 'María López',
        reason: 'Equipo fuera de servicio definitivo',
        documentRef: 'ACTA-BAJA-2026-001',
        rowVersion: created.extinguisher.rowVersion,
      })
      .expect(201);

    const baja = await prisma.movement.findFirstOrThrow({
      where: { extinguisherId: created.id, movementType: 'BAJA' },
    });

    const uploaded = await uploadMovement(
      seguridadToken,
      baja.id,
      pdf('acta de baja.pdf'),
    ).expect(201);
    const attachment = uploaded.body as AttachmentView;
    expect(attachment.entityType).toBe('MOVEMENT');

    const voided = await request(server)
      .post(`/api/v1/movements/${baja.id}/attachments/${attachment.id}/void`)
      .set('Authorization', `Bearer ${seguridadToken}`)
      .send({ reason: 'El acta adjunta no corresponde al equipo.' })
      .expect(200);
    expect((voided.body as AttachmentView).status).toBe('VOIDED');

    const audit = await prisma.auditLog.findFirst({
      where: { action: 'ATTACHMENT_VOIDED', entityId: baja.id },
    });
    expect(audit).not.toBeNull();

    await request(server)
      .get(`/api/v1/movements/${baja.id}/attachments/${attachment.id}/download`)
      .set('Authorization', `Bearer ${consultaToken}`)
      .expect(200);
  });
});
