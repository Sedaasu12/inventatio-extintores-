import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
} from './support/api';

const runId = Date.now().toString(36);
const serialNumber = `IMP-E2E-${runId}`;
const documentRef = `ACTA-IMP-${runId}`;

interface TypeListResponse {
  data: Array<{
    code: string;
    nominalCapacity: string;
    capacityUnit: 'KG' | 'L' | 'LB';
  }>;
}

interface LocationTreeResponse {
  data: Array<{
    code: string;
    type: string;
    name: string;
    children: Array<{
      code: string;
      type: string;
      name: string;
    }>;
  }>;
}

interface ExtinguisherListResponse {
  data: Array<{ assetCode: string; serialNumber: string | null }>;
  meta: { total: number };
}

let adminToken = '';
let csvContent = '';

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

async function findBySerial(
  request: APIRequestContext,
  serial: string,
): Promise<ExtinguisherListResponse> {
  const response = await request.get(`${API_URL}/extinguishers`, {
    headers: bearer(adminToken),
    params: { serialNumber: serial },
  });
  expect(response.status()).toBe(200);
  return (await response.json()) as ExtinguisherListResponse;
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
  const sede = locations.data.find(
    (candidate) =>
      candidate.type === 'SEDE' &&
      candidate.children.some((child) => child.type === 'ALMACEN'),
  );
  expect(sede, 'debe existir una sede con almacén').toBeDefined();
  const warehouse = sede!.children.find((child) => child.type === 'ALMACEN');
  expect(warehouse, 'debe existir al menos un almacén').toBeDefined();

  csvContent = [
    'serialNumber,typeCode,capacityValue,capacityUnit,sedeCode,locationCode,technicalCondition,notes',
    [
      serialNumber,
      type.code,
      type.nominalCapacity,
      type.capacityUnit,
      sede!.code,
      warehouse!.code,
      'OPERATIVO',
      'Carga inicial de prueba E2E',
    ].join(','),
  ].join('\r\n');
});

test('previsualiza sin escribir y confirma la carga inicial desde un CSV', async ({
  page,
  request,
}) => {
  await loginAsAdmin(page);

  const before = await findBySerial(request, serialNumber);
  expect(before.meta.total).toBe(0);

  await page.goto('/app/extintores/importar');
  await expect(
    page.getByRole('heading', { name: 'Carga inicial de extintores', level: 1 }),
  ).toBeVisible();

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Descargar plantilla CSV' }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe('plantilla-carga-inicial.csv');

  await page.getByLabel('Formato').selectOption('CSV');
  await page.getByLabel('Archivo CSV o JSON').setInputFiles({
    name: 'carga-e2e.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csvContent, 'utf8'),
  });
  await page.getByLabel('Recibido por').fill('Recepción E2E');
  await page.getByLabel('Referencia documental').fill(documentRef);
  await page
    .getByLabel('Motivo')
    .fill('Carga inicial de prueba E2E conciliada con verificación física');

  await page.getByRole('button', { name: 'Previsualizar' }).click();

  await expect(
    page.getByRole('heading', { name: 'Previsualización', level: 2 }),
  ).toBeVisible();
  await expect(page.getByText('1', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(serialNumber, { exact: true })).toBeVisible();
  await expect(page.getByText('Válida', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Comprobante válido hasta')).toBeVisible();
  await expectNoA11yViolations(page);

  const afterDryRun = await findBySerial(request, serialNumber);
  expect(afterDryRun.meta.total).toBe(0);

  await page.getByLabel('Recibido por').fill('Otra persona');
  await expect(
    page.getByRole('heading', { name: 'Previsualización', level: 2 }),
  ).toHaveCount(0);

  await page.getByLabel('Recibido por').fill('Recepción E2E');
  await page.getByRole('button', { name: 'Previsualizar' }).click();
  await expect(
    page.getByRole('heading', { name: 'Previsualización', level: 2 }),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Confirmar carga' }).click();

  await expect(
    page.getByRole('heading', { name: 'Carga confirmada', level: 2 }),
  ).toBeVisible();
  await expect(page.getByText('Importadas', { exact: true })).toBeVisible();

  const confirmed = await findBySerial(request, serialNumber);
  expect(confirmed.meta.total).toBe(1);
  const assetCode = confirmed.data[0].assetCode;
  expect(assetCode).toMatch(/^EXT-\d{6}$/);
  await expect(
    page.getByRole('link', { name: assetCode, exact: true }),
  ).toBeVisible();

  const after = await findBySerial(request, serialNumber);
  expect(after.meta.total).toBe(1);
});

test('rechaza un archivo con cabecera desconocida sin crear activos', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/extintores/importar');

  await page.getByLabel('Archivo CSV o JSON').setInputFiles({
    name: 'cabecera-invalida.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from('tipo,capacidad\r\nPQS-6,6', 'utf8'),
  });
  await page.getByLabel('Recibido por').fill('Recepción E2E');
  await page.getByLabel('Referencia documental').fill(documentRef);
  await page
    .getByLabel('Motivo')
    .fill('Carga inicial de prueba E2E con cabecera inválida');

  await page.getByRole('button', { name: 'Previsualizar' }).click();

  await expect(
    page.getByText(
      'El archivo no es válido. Revisa el formato, las columnas y el tamaño.',
    ),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Previsualización', level: 2 }),
  ).toHaveCount(0);
});
