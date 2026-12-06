import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
} from './support/api';

/**
 * E2E-02 — Errores y recuperación.
 *
 * Cubre cámara denegada con alternativa manual, código inexistente, origen
 * incorrecto, doble envío, pérdida de red y recuperación de sesión sin bucle.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);

interface TypeListResponse {
  data: Array<{
    id: string;
    code: string;
    nominalCapacity: string;
    capacityUnit: 'KG' | 'L' | 'LB';
  }>;
}

interface LocationTreeResponse {
  data: Array<{
    id: string;
    type: string;
    children: Array<{
      id: string;
      type: string;
      code: string;
      name: string;
    }>;
  }>;
}

interface AssetCreated {
  id: string;
  assetCode: string;
}

interface MovementListResponse {
  data: Array<{ id: string; type: string }>;
}

let typeId = '';
let typeCapacity = '';
let typeCapacityUnit = '';
let warehouseId = '';
let areaId = '';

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

async function createAsset(
  request: APIRequestContext,
  suffix: string,
): Promise<AssetCreated> {
  const admin = await ensureAdminSession(request);
  const response = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(admin.accessToken),
      'Idempotency-Key': `e2e-res-${runId}-${suffix}`,
    },
    data: {
      serialNumber: `E2E-RES-${runId}-${suffix}`,
      typeId,
      brand: 'Marca resiliencia',
      capacityValue: 6,
      capacityUnit: typeCapacityUnit,
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: `Alta de resiliencia E2E ${suffix}`,
      receivedBy: 'Recepción de resiliencia',
      documentRef: `ACTA-RES-${runId}-${suffix}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(response.status(), await response.text()).toBe(201);
  return (await response.json()) as AssetCreated;
}

async function countMovements(
  request: APIRequestContext,
  assetId: string,
  type: string,
): Promise<number> {
  const admin = await ensureAdminSession(request);
  const response = await request.get(`${API_URL}/movements`, {
    headers: bearer(admin.accessToken),
    params: { extinguisherId: assetId, pageSize: 100 },
  });
  expect(response.status()).toBe(200);
  const body = (await response.json()) as MovementListResponse;
  return body.data.filter((movement) => movement.type === type).length;
}

async function fillSalida(
  page: Page,
  assetId: string,
): Promise<void> {
  await page.goto(`/app/extintores/${assetId}`);
  await page.getByRole('link', { name: 'Registrar Salida' }).click();
  await page.locator('#destinationLocationId').selectOption(areaId);
  await page.getByLabel('Solicitado por').fill('Jefatura de resiliencia');
  await page.getByLabel('Entregado por').fill('Almacén de resiliencia');
  await page.getByLabel('Recibido por').fill('Área de resiliencia');
  await page
    .getByLabel('Motivo')
    .fill('Movimiento de prueba de resiliencia E2E');
}

test.beforeAll(async ({ request }) => {
  const admin = await ensureAdminSession(request);

  const typesResponse = await request.get(`${API_URL}/extinguisher-types`, {
    headers: bearer(admin.accessToken),
    params: { active: 'true', pageSize: 100 },
  });
  expect(typesResponse.status()).toBe(200);
  const types = (await typesResponse.json()) as TypeListResponse;
  const type = types.data[0];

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

  expect(type).toBeDefined();
  expect(warehouse).toBeDefined();
  expect(area).toBeDefined();

  typeId = type.id;
  typeCapacity = type.nominalCapacity;
  typeCapacityUnit = type.capacityUnit;
  warehouseId = warehouse!.id;
  areaId = area!.id;
});

test('E2E-02.1: la cámara denegada deja usar la entrada manual', async ({
  page,
  request,
}) => {
  const asset = await createAsset(request, 'camara');

  await page.addInitScript(() => {
    const mediaDevices = navigator.mediaDevices;
    if (mediaDevices !== undefined) {
      mediaDevices.getUserMedia = async () => {
        throw new DOMException('Permiso denegado', 'NotAllowedError');
      };
    }
  });

  await loginAsAdmin(page);
  await page.goto('/app/escanear');

  await page.getByRole('button', { name: 'Activar cámara' }).click();
  await expect(
    page.getByText(
      'No se pudo acceder a la cámara. Revisa el permiso del navegador o usa el campo manual.',
    ),
  ).toBeVisible();

  await page.getByLabel('Código del activo').fill(asset.assetCode);
  await page.getByRole('button', { name: 'Buscar extintor' }).click();

  await expect(page).toHaveURL(new RegExp(`/app/extintores/${asset.id}`));
  await expect(
    page.getByRole('heading', { name: asset.assetCode, level: 1 }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-02.2: un código inexistente avisa y no crea nada', async ({
  page,
}) => {
  const missingCode = `EXT-9${runId.replace(/\D/g, '').slice(0, 5).padStart(5, '9')}`;

  await loginAsAdmin(page);
  await page.goto('/app/escanear');
  await page.getByLabel('Código del activo').fill(missingCode);
  await page.getByRole('button', { name: 'Buscar extintor' }).click();

  await expect(
    page.getByText(`No existe un extintor con el código ${missingCode}.`),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/app\/escanear$/);
});

test('E2E-02.3: un origen incorrecto devuelve ORIGIN_MISMATCH sin cambios', async ({
  request,
}) => {
  const asset = await createAsset(request, 'origen-api');
  const admin = await ensureAdminSession(request);

  const detailResponse = await request.get(
    `${API_URL}/extinguishers/${asset.id}`,
    { headers: bearer(admin.accessToken) },
  );
  expect(detailResponse.status()).toBe(200);
  const detail = (await detailResponse.json()) as {
    id: string;
    rowVersion: number;
  };

  const response = await request.post(
    `${API_URL}/extinguishers/${asset.id}/movements`,
    {
      headers: {
        ...bearer(admin.accessToken),
        'Idempotency-Key': `e2e-res-origen-${runId}`,
      },
      data: {
        type: 'SALIDA',
        originLocationId: areaId,
        destinationLocationId: areaId,
        movedAt: new Date().toISOString(),
        requestedBy: 'Jefatura de resiliencia',
        deliveredBy: 'Almacén de resiliencia',
        receivedBy: 'Área de resiliencia',
        reason: 'Origen declarado incorrecto de prueba E2E',
        rowVersion: detail.rowVersion,
      },
    },
  );

  expect(response.status()).toBe(409);
  const body = (await response.json()) as { error: { code: string } };
  expect(body.error.code).toBe('ORIGIN_MISMATCH');
  expect(await countMovements(request, asset.id, 'SALIDA')).toBe(0);
});

test('E2E-02.3b: la interfaz muestra el conflicto de origen y no confirma', async ({
  page,
  request,
}) => {
  const asset = await createAsset(request, 'origen-ui');
  await loginAsAdmin(page);
  await fillSalida(page, asset.id);

  // Otra sesión mueve el activo mientras el formulario está abierto: el origen
  // y la versión que envía el asistente ya no coinciden con el servidor.
  const admin = await ensureAdminSession(request);
  const detailResponse = await request.get(
    `${API_URL}/extinguishers/${asset.id}`,
    { headers: bearer(admin.accessToken) },
  );
  const detail = (await detailResponse.json()) as { rowVersion: number };
  const external = await request.post(
    `${API_URL}/extinguishers/${asset.id}/movements`,
    {
      headers: {
        ...bearer(admin.accessToken),
        'Idempotency-Key': `e2e-res-origen-ui-${runId}`,
      },
      data: {
        type: 'SALIDA',
        originLocationId: warehouseId,
        destinationLocationId: areaId,
        movedAt: new Date().toISOString(),
        requestedBy: 'Jefatura de resiliencia',
        deliveredBy: 'Almacén de resiliencia',
        receivedBy: 'Área de resiliencia',
        reason: 'Salida concurrente de prueba E2E',
        rowVersion: detail.rowVersion,
      },
    },
  );
  expect(external.status(), await external.text()).toBe(201);

  await page.getByRole('button', { name: 'Registrar movimiento' }).click();

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toHaveCount(0);
  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${asset.id}/movimiento/SALIDA`),
  );
  expect(await countMovements(request, asset.id, 'SALIDA')).toBe(1);
});

test('E2E-02.4: un doble clic registra un solo movimiento', async ({
  page,
  request,
}) => {
  const asset = await createAsset(request, 'doble');
  await loginAsAdmin(page);
  await fillSalida(page, asset.id);

  await page
    .getByRole('button', { name: 'Registrar movimiento' })
    .dblclick();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toBeVisible();
  expect(await countMovements(request, asset.id, 'SALIDA')).toBe(1);
});

test('E2E-02.5: la pérdida de red muestra error y no un éxito falso', async ({
  page,
  request,
}) => {
  const asset = await createAsset(request, 'red');
  await loginAsAdmin(page);
  await fillSalida(page, asset.id);

  await page.route('**/api/v1/extinguishers/*/movements', (route) =>
    route.abort('failed'),
  );

  await page.getByRole('button', { name: 'Registrar movimiento' }).click();

  await expect(page.getByRole('alert')).toBeVisible();
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toHaveCount(0);
  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${asset.id}/movimiento/SALIDA`),
  );

  await page.unroute('**/api/v1/extinguishers/*/movements');
  expect(await countMovements(request, asset.id, 'SALIDA')).toBe(0);
});

test('E2E-02.6: un refresh inválido vuelve al login sin bucle y permite entrar de nuevo', async ({
  page,
}) => {
  await loginAsAdmin(page);

  // Simula un access token rechazado y un refresh expirado o revocado. El
  // interceptor comparte un solo refresh, recibe 401 y la aplicación debe
  // volver a /login sin reintentar indefinidamente.
  const unauthorized = {
    status: 401,
    contentType: 'application/json',
    body: JSON.stringify({
      error: { code: 'UNAUTHORIZED', message: 'Sesión expirada.' },
    }),
  };
  await page.route('**/api/v1/extinguishers**', (route) =>
    route.fulfill(unauthorized),
  );
  await page.route('**/api/v1/auth/refresh', (route) =>
    route.fulfill(unauthorized),
  );

  await page.goto('/app/extintores');

  await expect(page).toHaveURL(/\/login(\?.*)?$/);
  await expect(page.getByLabel('Correo electrónico')).toBeVisible();

  await page.unroute('**/api/v1/extinguishers**');
  await page.unroute('**/api/v1/auth/refresh');

  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/app\/extintores$/);
  await expect(
    page.getByRole('heading', { name: 'Inventario de extintores', level: 1 }),
  ).toBeVisible();
});
