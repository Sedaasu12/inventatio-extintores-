import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  deactivateUser,
  ensureAdminSession,
  ensureRoleUser,
  login,
} from './support/api';

/**
 * E2E-03 — Matriz de permisos con usuarios reales.
 *
 * La interfaz oculta acciones y la API las rechaza; ninguna prueba se apoya
 * solo en que un botón no se vea.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const rolePassword = 'E2ePerm#2026campo';

const ALMACEN_EMAIL = `e2e.perm.almacen.${runId}@site.local`;
const SEGURIDAD_EMAIL = `e2e.perm.seguridad.${runId}@site.local`;
const CONSULTA_EMAIL = `e2e.perm.consulta.${runId}@site.local`;
const INACTIVE_EMAIL = `e2e.perm.inactivo.${runId}@site.local`;

interface TypeListResponse {
  data: Array<{
    id: string;
    nominalCapacity: string;
    capacityUnit: 'KG' | 'L' | 'LB';
  }>;
}

interface LocationTreeResponse {
  data: Array<{
    children: Array<{ id: string; type: string }>;
  }>;
}

let typeId = '';
let typeCapacityUnit = '';
let warehouseId = '';
let areaId = '';
let assetId = '';
let assetCode = '';

async function expectNoA11yViolations(page: Page): Promise<void> {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
    .analyze();

  expect(
    results.violations,
    JSON.stringify(results.violations, null, 2),
  ).toEqual([]);
}

async function loginAs(
  page: Page,
  email: string,
  password: string,
): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Contraseña', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/app\/inicio/);
}

async function expectForbidden(
  request: APIRequestContext,
  email: string,
  path: string,
  data: Record<string, unknown> = {},
): Promise<void> {
  const session = await login(request, email, rolePassword);
  const response = await request.post(`${API_URL}${path}`, {
    headers: bearer(session.accessToken),
    data,
  });
  expect(response.status(), `${path} de ${email}`).toBe(403);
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
  typeCapacityUnit = type.capacityUnit;
  warehouseId = warehouse!.id;
  areaId = area!.id;

  await ensureRoleUser(request, admin.accessToken, {
    email: ALMACEN_EMAIL,
    fullName: 'Almacén de permisos E2E',
    roleCodes: ['ALMACEN'],
    password: rolePassword,
  });
  await ensureRoleUser(request, admin.accessToken, {
    email: SEGURIDAD_EMAIL,
    fullName: 'Seguridad de permisos E2E',
    roleCodes: ['SEGURIDAD'],
    password: rolePassword,
  });
  await ensureRoleUser(request, admin.accessToken, {
    email: CONSULTA_EMAIL,
    fullName: 'Consulta de permisos E2E',
    roleCodes: ['CONSULTA'],
    password: rolePassword,
  });

  const created = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(admin.accessToken),
      'Idempotency-Key': `e2e-perm-${runId}`,
    },
    data: {
      serialNumber: `E2E-PERM-${runId}`,
      typeId,
      brand: 'Marca permisos',
      capacityValue: 6,
      capacityUnit: typeCapacityUnit,
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de matriz de permisos E2E',
      receivedBy: 'Recepción de permisos',
      documentRef: `ACTA-PERM-${runId}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const body = (await created.json()) as { id: string; assetCode: string };
  assetId = body.id;
  assetCode = body.assetCode;
});

test('E2E-03.1: CONSULTA solo lee fichas y no recibe acciones de escritura', async ({
  page,
  request,
}) => {
  await loginAs(page, CONSULTA_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${assetId}`);

  await expect(
    page.getByRole('heading', { name: assetCode, level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Registrar Salida' }),
  ).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dar de baja' })).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Ajustar colocación' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Cambiar condición' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Registrar inspección' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Enviar a mantenimiento' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Ver etiqueta' }),
  ).toBeVisible();

  await page.goto(`/app/extintores/${assetId}/movimiento/SALIDA`);
  await expect(page).toHaveURL(/\/app\/sin-permiso/);

  await expectNoA11yViolations(page);

  await expectForbidden(
    request,
    CONSULTA_EMAIL,
    `/extinguishers/${assetId}/movements`,
  );
  await expectForbidden(
    request,
    CONSULTA_EMAIL,
    `/extinguishers/${assetId}/inspections`,
  );
  await expectForbidden(
    request,
    CONSULTA_EMAIL,
    `/extinguishers/${assetId}/retire`,
  );
});

test('E2E-03.2: ALMACEN no puede dar de baja, ajustar ni cambiar condición', async ({
  page,
  request,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${assetId}`);

  await expect(
    page.getByRole('link', { name: 'Registrar Salida' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Dar de baja' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Ajustar colocación' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Cambiar condición' }),
  ).toHaveCount(0);

  await page.goto(`/app/extintores/${assetId}/baja`);
  await expect(page).toHaveURL(/\/app\/sin-permiso/);
  await page.goto(`/app/extintores/${assetId}/ajuste`);
  await expect(page).toHaveURL(/\/app\/sin-permiso/);
  await page.goto(`/app/extintores/${assetId}/condicion`);
  await expect(page).toHaveURL(/\/app\/sin-permiso/);

  await expectForbidden(request, ALMACEN_EMAIL, `/extinguishers/${assetId}/retire`);
  await expectForbidden(
    request,
    ALMACEN_EMAIL,
    `/extinguishers/${assetId}/adjustments`,
  );
  await expectForbidden(
    request,
    ALMACEN_EMAIL,
    `/extinguishers/${assetId}/condition`,
  );
});

test('E2E-03.3: SEGURIDAD inspecciona y da de baja, pero no administra usuarios', async ({
  page,
  request,
}) => {
  await loginAs(page, SEGURIDAD_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${assetId}`);

  await expect(
    page.getByRole('link', { name: 'Registrar inspección' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Cambiar condición' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Dar de baja' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Enviar a mantenimiento' }),
  ).toBeVisible();

  await page.goto(`/app/extintores/${assetId}/inspeccion`);
  await expect(
    page.getByRole('heading', { name: 'Registrar inspección', level: 1 }),
  ).toBeVisible();

  await page.goto('/app/admin/usuarios');
  await expect(page).toHaveURL(/\/app\/sin-permiso/);
  await expectForbidden(request, SEGURIDAD_EMAIL, '/users', {
    email: `e2e.perm.denegado.${runId}@site.local`,
    fullName: 'Intento denegado E2E',
    roleCodes: ['CONSULTA'],
  });
});

test('E2E-03.4: ADMIN administra usuarios y accede a la configuración', async ({
  page,
}) => {
  await loginAs(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await page.goto('/app/admin/usuarios');
  await expect(
    page.getByRole('heading', { name: 'Usuarios', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Nuevo usuario' }),
  ).toBeVisible();

  await page.goto('/app/admin/roles');
  await expect(
    page.getByRole('heading', { name: 'Roles y permisos', level: 1 }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-03.5: un usuario inactivo no accede y el login no revela la causa', async ({
  page,
  request,
}) => {
  const admin = await ensureAdminSession(request);
  const inactive = await ensureRoleUser(request, admin.accessToken, {
    email: INACTIVE_EMAIL,
    fullName: 'Usuario inactivo E2E',
    roleCodes: ['CONSULTA'],
    password: rolePassword,
  });
  await deactivateUser(request, admin.accessToken, inactive.id);

  const apiLogin = await request.post(`${API_URL}/auth/login`, {
    data: { email: INACTIVE_EMAIL, password: rolePassword },
  });
  expect(apiLogin.status()).toBe(401);

  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(INACTIVE_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(rolePassword);
  await page.getByRole('button', { name: 'Ingresar' }).click();

  await expect(
    page.getByText('El correo o la contraseña no son correctos.'),
  ).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);
});
