import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
} from './support/api';

test.describe.configure({ mode: 'serial' });

test.use({ permissions: ['camera'] });

const runId = Date.now().toString(36);
const serial = `ATT-${runId}`;
const futureYear = new Date().getFullYear() + 2;
const PDF = Buffer.from('%PDF-1.7\n%adjunto de prueba E2E\n', 'ascii');

interface TypeListResponse {
  data: Array<{
    id: string;
    nominalCapacity: string;
    capacityUnit: 'KG' | 'L' | 'LB';
  }>;
}

interface LocationTreeResponse {
  data: Array<{
    type: string;
    children: Array<{ id: string; type: string; code: string; name: string }>;
  }>;
}

interface CreateExtinguisherResponse {
  id: string;
  extinguisher: { rowVersion: number };
  movement: { id: string };
}

let adminToken = '';
let inspectionId = '';
let movementId = '';

async function expectNoA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/app\/inicio/);
}

async function createExtinguisher(
  request: APIRequestContext,
  typeId: string,
  warehouseId: string,
): Promise<CreateExtinguisherResponse> {
  const typesResponse = await request.get(`${API_URL}/extinguisher-types`, {
    headers: bearer(adminToken),
    params: { active: 'true', pageSize: 100 },
  });
  expect(typesResponse.status()).toBe(200);
  const types = (await typesResponse.json()) as TypeListResponse;
  const type = types.data.find((candidate) => candidate.id === typeId);
  expect(type, 'el tipo consultado debe existir').toBeDefined();

  const response = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(adminToken),
      'Idempotency-Key': `e2e-attachments-create-${runId}`,
    },
    data: {
      serialNumber: serial,
      typeId,
      brand: 'Marca E2E',
      model: 'Modelo E2E',
      capacityValue: Number.parseFloat(type!.nominalCapacity),
      capacityUnit: type!.capacityUnit,
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de prueba E2E para adjuntos',
      receivedBy: 'Recepción E2E',
      documentRef: `ACTA-ATT-${runId}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as CreateExtinguisherResponse;
}

test.beforeAll(async ({ request }) => {
  const admin = await ensureAdminSession(request);
  adminToken = admin.accessToken;

  const typesResponse = await request.get(`${API_URL}/extinguisher-types`, {
    headers: bearer(adminToken),
    params: { active: 'true', pageSize: 100 },
  });
  expect(typesResponse.status()).toBe(200);
  const types = (await typesResponse.json()) as TypeListResponse;
  const type = types.data[0];
  expect(type, 'debe existir al menos un tipo de extintor').toBeDefined();

  const locationsResponse = await request.get(`${API_URL}/locations`, {
    headers: bearer(adminToken),
    params: { tree: 'true', active: 'true' },
  });
  expect(locationsResponse.status()).toBe(200);
  const locations = (await locationsResponse.json()) as LocationTreeResponse;
  const warehouse = locations.data
    .flatMap((sede) => sede.children)
    .find((location) => location.type === 'ALMACEN');
  expect(warehouse, 'debe existir al menos un almacén').toBeDefined();

  const asset = await createExtinguisher(
    request,
    type.id,
    warehouse!.id,
  );
  movementId = asset.movement.id;

  const inspectionResponse = await request.post(
    `${API_URL}/extinguishers/${asset.id}/inspections`,
    {
      headers: {
        ...bearer(adminToken),
        'Idempotency-Key': `e2e-attachments-inspection-${runId}`,
      },
      data: {
        inspectedAt: new Date().toISOString(),
        inspectorName: 'Inspector E2E',
        result: 'APROBADO',
        nextDueDate: `${futureYear}-06-30`,
        documentRef: `INS-ATT-${runId}`,
        notes: 'Inspección para adjuntos E2E',
        checklist: { presion: 'OK' },
      },
    },
  );
  expect(inspectionResponse.status(), await inspectionResponse.text()).toBe(
    201,
  );
  inspectionId = (
    (await inspectionResponse.json()) as { inspection: { id: string } }
  ).inspection.id;
});

test('sube, descarga y anula un adjunto desde la ficha de inspección', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/inspecciones/${inspectionId}`);

  await expect(
    page.getByRole('heading', { name: 'Adjuntos', level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByText('Este registro todavía no tiene adjuntos.'),
  ).toBeVisible();

  await page.locator('#attachment-file').setInputFiles({
    name: 'acta-e2e.pdf',
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await page.getByRole('button', { name: 'Subir adjunto' }).click();

  await expect(page.getByText('Adjunto agregado.')).toBeVisible();
  await expect(page.getByText('acta-e2e.pdf')).toBeVisible();
  await expect(page.getByText('1 de 5 adjuntos activos.')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('acta-e2e.pdf');

  await page.getByRole('button', { name: 'Anular' }).click();
  await page
    .getByLabel('Motivo de la anulación')
    .fill('El archivo no corresponde a esta inspección.');
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Confirmar anulación' }).click();

  await expect(
    page.getByText(
      'Adjunto anulado; el archivo y el registro se conservan.',
    ),
  ).toBeVisible();
  await expect(page.getByText('Anulado', { exact: true })).toBeVisible();
  await expect(
    page.getByText('El archivo no corresponde a esta inspección.'),
  ).toBeVisible();

  await page.reload();
  await expect(page.getByText('acta-e2e.pdf')).toBeVisible();
  await expect(page.getByText('Anulado', { exact: true })).toBeVisible();
  await expect(
    page.getByText('El archivo no corresponde a esta inspección.'),
  ).toBeVisible();

  const list = await request.get(
    `${API_URL}/inspections/${inspectionId}/attachments`,
    { headers: bearer(adminToken) },
  );
  expect(list.status()).toBe(200);
  const rows = (await list.json()) as Array<{
    fileName: string;
    status: string;
    voidReason: string | null;
  }>;
  expect(rows).toHaveLength(1);
  expect(rows[0]?.fileName).toBe('acta-e2e.pdf');
  expect(rows[0]?.status).toBe('VOIDED');
  expect(rows[0]?.voidReason).toBe(
    'El archivo no corresponde a esta inspección.',
  );
});

test('adjunta y anula la evidencia de un movimiento', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/movimientos/${movementId}`);

  await expect(
    page.getByRole('heading', { name: 'Adjuntos', level: 2 }),
  ).toBeVisible();
  await expect(
    page.getByText('Este registro todavía no tiene adjuntos.'),
  ).toBeVisible();

  await page.locator('#attachment-file').setInputFiles({
    name: 'vale-movimiento-e2e.pdf',
    mimeType: 'application/pdf',
    buffer: PDF,
  });
  await page.getByRole('button', { name: 'Subir adjunto' }).click();

  await expect(page.getByText('Adjunto agregado.')).toBeVisible();
  await expect(page.getByText('vale-movimiento-e2e.pdf')).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('vale-movimiento-e2e.pdf');

  await page.getByRole('button', { name: 'Anular' }).click();
  await page
    .getByLabel('Motivo de la anulación')
    .fill('El vale no corresponde al movimiento.');
  await expectNoA11yViolations(page);
  await page.getByRole('button', { name: 'Confirmar anulación' }).click();

  await expect(
    page.getByText('Adjunto anulado; el archivo y el registro se conservan.'),
  ).toBeVisible();
  await expect(page.getByText('Anulado', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByText('vale-movimiento-e2e.pdf')).toBeVisible();
  await expect(page.getByText('Anulado', { exact: true })).toBeVisible();

  const list = await request.get(
    `${API_URL}/movements/${movementId}/attachments`,
    { headers: bearer(adminToken) },
  );
  expect(list.status()).toBe(200);
  const rows = (await list.json()) as Array<{
    entityType: string;
    fileName: string;
    status: string;
    voidReason: string | null;
  }>;
  expect(rows).toHaveLength(1);
  expect(rows[0]?.entityType).toBe('MOVEMENT');
  expect(rows[0]?.status).toBe('VOIDED');
  expect(rows[0]?.voidReason).toBe('El vale no corresponde al movimiento.');
});

test('captura una foto con la cámara y la sube como evidencia', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/inspecciones/${inspectionId}`);

  await expect(
    page.getByRole('heading', { name: 'Adjuntos', level: 2 }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Tomar foto' }).click();
  await expect(
    page.getByText(
      'Cámara activa. Encuadre el documento y capture la foto.',
    ),
  ).toBeVisible();

  const capture = page.getByRole('button', { name: 'Capturar foto' });
  await expect(capture).toBeEnabled({ timeout: 15_000 });
  await capture.click();

  await expect(
    page.getByText('Foto capturada. Revise la vista previa.'),
  ).toBeVisible();
  await expect(
    page.getByAltText('Vista previa de la foto capturada'),
  ).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Subir adjunto' }).click();
  await expect(page.getByText('Adjunto agregado.')).toBeVisible();
  await expect(page.getByText('1 de 5 adjuntos activos.')).toBeVisible();

  const list = await request.get(
    `${API_URL}/inspections/${inspectionId}/attachments`,
    { headers: bearer(adminToken) },
  );
  expect(list.status()).toBe(200);
  const rows = (await list.json()) as Array<{
    fileName: string;
    mimeType: string;
    status: string;
  }>;
  const photo = rows.find(
    (row) => row.mimeType === 'image/jpeg' && row.status === 'ACTIVE',
  );
  expect(photo, 'la foto debe quedar como adjunto JPEG activo').toBeDefined();
  expect(photo!.fileName).toMatch(/^foto-\d{8}-\d{6}\.jpg$/);
});
