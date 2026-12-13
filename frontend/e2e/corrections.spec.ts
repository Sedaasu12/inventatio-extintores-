import { AxeBuilder } from '@axe-core/playwright';
import {
  expect,
  test,
  type APIRequestContext,
  type Page,
} from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
} from './support/api';

test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const inspectionSerial = `COR-INS-${runId}`;
const maintenanceSerial = `COR-MAN-${runId}`;
const futureYear = new Date().getFullYear() + 2;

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
  assetCode: string;
  extinguisher: { rowVersion: number };
}

interface InspectionView {
  id: string;
  result: string;
  notes: string | null;
  correctsId: string | null;
  correctionId: string | null;
}

interface InspectionOperationResponse {
  inspection: InspectionView;
}

interface MaintenanceServiceView {
  id: string;
  result: string;
  certificateNo: string | null;
  correctsId: string | null;
  correctionId: string | null;
  provider: { id: string } | null;
  performedByUser: { id: string } | null;
}

interface MaintenanceOrderDetail {
  services: MaintenanceServiceView[];
}

let adminToken = '';
let adminUserId = '';
let warehouseId = '';
let workshopId = '';
let typeId = '';
let typeCapacity = '';
let typeCapacityUnit: 'KG' | 'L' | 'LB' = 'KG';
let inspectionId = '';
let orderId = '';
let serviceId = '';

async function expectNoA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

/**
 * Suma segundos a un valor `datetime-local` conservando la hora de pared.
 * El formulario recorta los milisegundos y una corrección podría quedar antes
 * del alta del activo; 30 s después sigue dentro de la tolerancia del servidor.
 */
function plusSeconds(value: string, seconds: number): string {
  const date = new Date(`${value}Z`);
  date.setUTCSeconds(date.getUTCSeconds() + seconds);
  return date.toISOString().slice(0, 19);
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
  serialNumber: string,
  key: string,
): Promise<CreateExtinguisherResponse> {
  const response = await request.post(`${API_URL}/extinguishers`, {
    headers: { ...bearer(adminToken), 'Idempotency-Key': key },
    data: {
      serialNumber,
      typeId,
      brand: 'Marca E2E',
      model: 'Modelo E2E',
      capacityValue: Number.parseFloat(typeCapacity),
      capacityUnit: typeCapacityUnit,
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de prueba E2E para correcciones',
      receivedBy: 'Recepción E2E',
      documentRef: `ACTA-COR-${runId}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as CreateExtinguisherResponse;
}

test.beforeAll(async ({ request }) => {
  const admin = await ensureAdminSession(request);
  adminToken = admin.accessToken;
  adminUserId = admin.user.id;

  const typesResponse = await request.get(`${API_URL}/extinguisher-types`, {
    headers: bearer(adminToken),
    params: { active: 'true', pageSize: 100 },
  });
  expect(typesResponse.status()).toBe(200);
  const types = (await typesResponse.json()) as TypeListResponse;
  const type = types.data[0];
  expect(type, 'debe existir al menos un tipo de extintor').toBeDefined();
  typeId = type.id;
  typeCapacity = type.nominalCapacity;
  typeCapacityUnit = type.capacityUnit;

  const locationsResponse = await request.get(`${API_URL}/locations`, {
    headers: bearer(adminToken),
    params: { tree: 'true', active: 'true' },
  });
  expect(locationsResponse.status()).toBe(200);
  const locations = (await locationsResponse.json()) as LocationTreeResponse;
  const children = locations.data.flatMap((sede) => sede.children);
  const warehouse = children.find((location) => location.type === 'ALMACEN');
  const workshop = children.find((location) => location.type === 'TALLER');
  expect(warehouse, 'debe existir al menos un almacén').toBeDefined();
  expect(workshop, 'debe existir al menos un taller interno').toBeDefined();
  warehouseId = warehouse!.id;
  workshopId = workshop!.id;

  const inspectionAsset = await createExtinguisher(
    request,
    inspectionSerial,
    `e2e-correction-inspection-${runId}`,
  );

  const inspectionResponse = await request.post(
    `${API_URL}/extinguishers/${inspectionAsset.id}/inspections`,
    {
      headers: {
        ...bearer(adminToken),
        'Idempotency-Key': `e2e-correction-inspection-create-${runId}`,
      },
      data: {
        inspectedAt: new Date().toISOString(),
        inspectorName: 'Inspector E2E',
        result: 'APROBADO',
        nextDueDate: `${futureYear}-06-30`,
        documentRef: `INS-COR-${runId}`,
        notes: 'Inspección inicial E2E',
        checklist: { presion: 'OK' },
      },
    },
  );
  expect(inspectionResponse.status(), await inspectionResponse.text()).toBe(201);
  inspectionId = (
    (await inspectionResponse.json()) as InspectionOperationResponse
  ).inspection.id;

  const maintenanceAsset = await createExtinguisher(
    request,
    maintenanceSerial,
    `e2e-correction-maintenance-${runId}`,
  );

  const sendResponse = await request.post(
    `${API_URL}/extinguishers/${maintenanceAsset.id}/maintenance/send`,
    {
      headers: {
        ...bearer(adminToken),
        'Idempotency-Key': `e2e-correction-send-${runId}`,
      },
      data: {
        workshopLocationId: workshopId,
        movedAt: new Date(Date.now() + 60_000).toISOString(),
        deliveredBy: 'Almacén E2E',
        reason: 'Mantenimiento preventivo de prueba E2E',
        documentRef: `GUIA-COR-${runId}`,
        rowVersion: maintenanceAsset.extinguisher.rowVersion,
      },
    },
  );
  expect(sendResponse.status(), await sendResponse.text()).toBe(201);
  orderId = (
    (await sendResponse.json()) as { maintenanceOrder: { id: string } }
  ).maintenanceOrder.id;

  const serviceResponse = await request.post(
    `${API_URL}/maintenance-orders/${orderId}/services`,
    {
      headers: {
        ...bearer(adminToken),
        'Idempotency-Key': `e2e-correction-service-${runId}`,
      },
      data: {
        serviceType: 'MANTENIMIENTO',
        performedAt: new Date(Date.now() + 120_000).toISOString(),
        performedByUserId: adminUserId,
        result: 'APROBADO',
        certificateNo: `CERT-COR-${runId}`,
        nextDueDate: `${futureYear}-11-19`,
        notes: 'Servicio conforme E2E',
      },
    },
  );
  expect(serviceResponse.status(), await serviceResponse.text()).toBe(201);
  serviceId = ((await serviceResponse.json()) as MaintenanceServiceView).id;
});

test('corrige una inspección conservando el original y bloquea una segunda corrección', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/inspecciones/${inspectionId}`);

  await expect(
    page.getByRole('heading', { name: 'Detalle de la inspección', level: 1 }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Corregir inspección' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/inspecciones/${inspectionId}/correccion`),
  );
  await expect(
    page.getByRole('heading', { name: 'Corregir inspección', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Inspección original', level: 2 }),
  ).toBeVisible();
  await expect(page.locator('#inspectorName')).toHaveValue('Inspector E2E');
  await expect(page.locator('#result')).toHaveValue('APROBADO');

  await page.getByRole('button', { name: 'Registrar corrección' }).click();
  await expect(page.locator('#reason-error')).toHaveText(
    'Este campo es obligatorio.',
  );

  await page.locator('#result').selectOption('RECHAZADO');
  const inspectedAt = page.locator('#inspectedAt');
  await inspectedAt.fill(plusSeconds(await inspectedAt.inputValue(), 30));
  await page
    .locator('#notes')
    .fill('Se corrige el resultado tras revisar la evidencia.');
  await page
    .locator('#reason')
    .fill('Se corrige el resultado por error de digitación en el acta');
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Registrar corrección' }).click();

  await expect(page).toHaveURL(
    /\/app\/inspecciones\/[0-9a-f-]{36}(?:\?.*)?$/,
  );
  const match = /\/app\/inspecciones\/([0-9a-f-]{36})(?:\?.*)?$/.exec(
    page.url(),
  );
  expect(match, 'la ficha debe exponer el identificador').not.toBeNull();
  const correctionId = match![1];
  expect(correctionId).not.toBe(inspectionId);

  await expect(
    page.getByText('Corrección de la inspección registrada.'),
  ).toBeVisible();
  await expect(
    page.getByText(
      'Este registro es una corrección; no puede corregirse de nuevo.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Ver inspección corregida' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Corregir inspección' }),
  ).toHaveCount(0);

  const originalResponse = await request.get(
    `${API_URL}/inspections/${inspectionId}`,
    { headers: bearer(adminToken) },
  );
  expect(originalResponse.status()).toBe(200);
  const original = (await originalResponse.json()) as InspectionView;
  expect(original.result).toBe('APROBADO');
  expect(original.notes).toBe('Inspección inicial E2E');
  expect(original.correctionId).toBe(correctionId);

  const correctionResponse = await request.get(
    `${API_URL}/inspections/${correctionId}`,
    { headers: bearer(adminToken) },
  );
  expect(correctionResponse.status()).toBe(200);
  const correction = (await correctionResponse.json()) as InspectionView;
  expect(correction.correctsId).toBe(inspectionId);
  expect(correction.result).toBe('RECHAZADO');
  expect(correction.notes).toBe(
    'Se corrige el resultado tras revisar la evidencia.',
  );

  await page.goto(`/app/inspecciones/${inspectionId}`);
  await expect(
    page.getByText('Esta inspección tiene una corrección registrada.'),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ver corrección' })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Corregir inspección' }),
  ).toHaveCount(0);

  await page.goto(`/app/inspecciones/${inspectionId}/correccion`);
  await expect(
    page.getByText('Esta inspección ya tiene una corrección registrada.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Registrar corrección' }),
  ).toHaveCount(0);
});

test('corrige un servicio de mantenimiento conservando el original y bloquea una segunda corrección', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/mantenimiento/${orderId}`);

  await expect(
    page.getByRole('heading', { name: 'Orden de mantenimiento', level: 1 }),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Corregir', exact: true }).click();

  await expect(page).toHaveURL(
    new RegExp(
      `/app/mantenimiento/${orderId}/servicios/${serviceId}/correccion`,
    ),
  );
  await expect(
    page.getByRole('heading', {
      name: 'Corregir servicio de mantenimiento',
      level: 1,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Servicio original', level: 2 }),
  ).toBeVisible();
  await expect(page.locator('#result')).toHaveValue('APROBADO');
  await expect(page.locator('#certificateNo')).toHaveValue(`CERT-COR-${runId}`);

  await page.getByRole('button', { name: 'Registrar corrección' }).click();
  await expect(page.locator('#reason-error')).toHaveText(
    'Este campo es obligatorio.',
  );

  await page.locator('#result').selectOption('APROBADO_CON_OBSERVACIONES');
  await page.locator('#certificateNo').fill(`CERT-CORREC-${runId}`);
  await page
    .locator('#reason')
    .fill('Se corrige el certificado y el resultado del servicio');
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Registrar corrección' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/mantenimiento/${orderId}(\\?.*)?$`),
  );
  await expect(
    page.getByText(
      'Corrección del servicio registrada; el original se conserva.',
    ),
  ).toBeVisible();

  const table = page.getByRole('table');
  await expect(
    table.getByText('Aprobado con observaciones', { exact: true }),
  ).toBeVisible();
  await expect(table.getByText('Corregido', { exact: true })).toBeVisible();
  await expect(
    table.getByRole('link', { name: 'Corregir', exact: true }),
  ).toHaveCount(0);

  const orderResponse = await request.get(
    `${API_URL}/maintenance-orders/${orderId}`,
    { headers: bearer(adminToken) },
  );
  expect(orderResponse.status()).toBe(200);
  const detail = (await orderResponse.json()) as MaintenanceOrderDetail;
  expect(detail.services).toHaveLength(2);

  const original = detail.services.find((item) => item.id === serviceId);
  expect(original, 'el servicio original debe conservarse').toBeDefined();
  const correction = detail.services.find(
    (item) => item.correctsId === serviceId,
  );
  expect(correction, 'debe existir la fila de corrección').toBeDefined();

  expect(original!.result).toBe('APROBADO');
  expect(original!.certificateNo).toBe(`CERT-COR-${runId}`);
  expect(original!.correctionId).toBe(correction!.id);
  expect(correction!.result).toBe('APROBADO_CON_OBSERVACIONES');
  expect(correction!.certificateNo).toBe(`CERT-CORREC-${runId}`);
  expect(correction!.provider?.id ?? null).toBe(
    original!.provider?.id ?? null,
  );
  expect(correction!.performedByUser?.id ?? null).toBe(
    original!.performedByUser?.id ?? null,
  );

  await page.goto(
    `/app/mantenimiento/${orderId}/servicios/${serviceId}/correccion`,
  );
  await expect(
    page.getByText('Este servicio ya tiene una corrección registrada.'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Registrar corrección' }),
  ).toHaveCount(0);
});
