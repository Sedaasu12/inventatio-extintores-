import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
} from './support/api';

test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const documentRef = `ACTA-LOTE-E2E-${runId}`;

interface TypeListResponse {
  data: Array<{
    id: string;
    capacityUnit: 'KG' | 'L' | 'LB';
  }>;
}

interface LocationTreeResponse {
  data: Array<{
    id: string;
    type: string;
    children: Array<{ id: string; type: string }>;
  }>;
}

interface AltaResponse {
  id: string;
  assetCode: string;
  extinguisher: { rowVersion: number };
  movement: { id: string };
}

interface BatchResponse {
  batch: { id: string; code: string; documentRef: string };
  results: Array<{ extinguisherId: string; ok: boolean; movementId?: string }>;
}

let typeId = '';
let typeCapacityUnit = '';
let warehouseId = '';
let areaId = '';
let first: AltaResponse;
let second: AltaResponse;
let batch: BatchResponse;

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
  request: Parameters<typeof ensureAdminSession>[0],
  token: string,
  serialNumber: string,
): Promise<AltaResponse> {
  const response = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(token),
      'Idempotency-Key': `e2e-batch-${serialNumber}`,
    },
    data: {
      serialNumber,
      typeId,
      brand: 'Marca lote E2E',
      model: 'Modelo lote E2E',
      capacityValue: 6,
      capacityUnit: typeCapacityUnit,
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de prueba E2E para lotes de movimiento',
      receivedBy: 'Recepción E2E',
      documentRef: `ALTA-LOTE-${serialNumber}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as AltaResponse;
}

test.beforeAll(async ({ request }) => {
  const admin = await ensureAdminSession(request);

  const typesResponse = await request.get(`${API_URL}/extinguisher-types`, {
    headers: bearer(admin.accessToken),
    params: { active: 'true', pageSize: 100 },
  });
  expect(typesResponse.status()).toBe(200);
  const type = ((await typesResponse.json()) as TypeListResponse).data[0];
  expect(type, 'debe existir al menos un tipo de extintor').toBeDefined();

  const locationsResponse = await request.get(`${API_URL}/locations`, {
    headers: bearer(admin.accessToken),
    params: { tree: 'true', active: 'true' },
  });
  expect(locationsResponse.status()).toBe(200);
  const locations = (await locationsResponse.json()) as LocationTreeResponse;
  const warehouse = locations.data
    .flatMap((sede) => sede.children)
    .find((location) => location.type === 'ALMACEN');
  const area = locations.data
    .flatMap((sede) => sede.children)
    .find((location) => location.type === 'AREA');
  expect(warehouse, 'debe existir al menos un almacén').toBeDefined();
  expect(area, 'debe existir al menos un área').toBeDefined();

  typeId = type!.id;
  typeCapacityUnit = type!.capacityUnit;
  warehouseId = warehouse!.id;
  areaId = area!.id;

  first = await createExtinguisher(
    request,
    admin.accessToken,
    `LOTE-A-${runId}`,
  );
  second = await createExtinguisher(
    request,
    admin.accessToken,
    `LOTE-B-${runId}`,
  );

  const movedAt = new Date().toISOString();
  const created = await request.post(`${API_URL}/movement-batches`, {
    headers: {
      ...bearer(admin.accessToken),
      'Idempotency-Key': `e2e-batch-create-${runId}`,
    },
    data: {
      type: 'SALIDA',
      destinationLocationId: areaId,
      movedAt,
      requestedBy: 'Jefatura lote E2E',
      deliveredBy: 'Almacén lote E2E',
      receivedBy: 'Área lote E2E',
      reason: 'Asignación agrupada de prueba E2E',
      documentRef,
      items: [first, second].map((item) => ({
        extinguisherId: item.id,
        originLocationId: warehouseId,
        rowVersion: item.extinguisher.rowVersion,
      })),
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  batch = (await created.json()) as BatchResponse;
  expect(batch.batch.code).toMatch(/^LOTE-\d{6}$/);
  expect(batch.results.every((result) => result.ok)).toBe(true);
});

test('lista, filtra y abre el lote con sus movimientos', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto('/app/movimientos/lotes');

  await expect(
    page.getByRole('heading', { name: 'Lotes de movimiento', level: 1 }),
  ).toBeVisible();
  await expect(
    page
      .getByRole('link', { name: `Abrir el lote ${batch.batch.code}` })
      .first(),
  ).toBeVisible();
  await expect(page.getByText(documentRef).first()).toBeVisible();

  await page.locator('#filter-batch-code').fill(batch.batch.code);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(page).toHaveURL(
    new RegExp(`batchCode=${batch.batch.code}`),
  );
  await expect(page.getByText(batch.batch.code)).toBeVisible();

  await page
    .getByRole('link', { name: `Abrir el lote ${batch.batch.code}` })
    .click();

  await expect(page).toHaveURL(
    new RegExp(`/app/movimientos/lotes/${batch.batch.id}`),
  );
  await expect(page.locator('.batch-detail__eyebrow')).toHaveText(
    batch.batch.code,
  );
  await expect(page.getByText(documentRef).first()).toBeVisible();
  await expect(page.getByText(first.assetCode)).toBeVisible();
  await expect(page.getByText(second.assetCode)).toBeVisible();

  const firstMovementId = batch.results.find(
    (result) => result.extinguisherId === first.id,
  )?.movementId;
  expect(firstMovementId).toBeDefined();
  await expect(
    page.locator(`a[href="/app/movimientos/${firstMovementId}"]`),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('el detalle del movimiento enlaza de vuelta al lote', async ({ page }) => {
  const movementId = batch.results.find(
    (result) => result.extinguisherId === second.id,
  )?.movementId;
  expect(movementId).toBeDefined();

  await loginAsAdmin(page);
  await page.goto(`/app/movimientos/${movementId}`);

  const batchLink = page.getByRole('link', {
    name: batch.batch.code,
    exact: true,
  });
  await expect(batchLink).toBeVisible();
  await batchLink.click();

  await expect(page).toHaveURL(
    new RegExp(`/app/movimientos/lotes/${batch.batch.id}`),
  );
  await expect(page.locator('.batch-detail__eyebrow')).toHaveText(
    batch.batch.code,
  );

  await expectNoA11yViolations(page);
});

test('muestra el estado vacío al filtrar un lote inexistente', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/movimientos/lotes?batchCode=LOTE-999999');

  await expect(page.getByText('Sin lotes')).toBeVisible();
  await expect(
    page.getByText('Ningún lote coincide con los filtros aplicados.'),
  ).toBeVisible();
});
