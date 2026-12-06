import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  API_URL,
  bearer,
  ensureAdminSession,
  ensureRoleUser,
  login,
} from './support/api';

/**
 * E2E-01 — Ciclo completo principal con los cuatro roles reales.
 *
 * Cada prueba usa una sesión limpia (Playwright crea un contexto por prueba) y
 * se apoya en el estado confirmado por el servidor. Las pruebas son seriales
 * porque el ciclo comparte el mismo activo.
 */
test.describe.configure({ mode: 'serial' });

const runId = Date.now().toString(36);
const rolePassword = 'E2eRol#2026campo';
const serialNumber = `E2E-ACEP-${runId}`;

const ALMACEN_EMAIL = `e2e.acep.almacen.${runId}@site.local`;
const SEGURIDAD_EMAIL = `e2e.acep.seguridad.${runId}@site.local`;
const CONSULTA_EMAIL = `e2e.acep.consulta.${runId}@site.local`;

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
    code: string;
    name: string;
    children: Array<{
      id: string;
      type: string;
      code: string;
      name: string;
    }>;
  }>;
}

let typeId = '';
let typeCapacity = '';
let typeCapacityUnit = '';
let warehouseId = '';
let areaId = '';
let workshopId = '';
let warehouseLabel = '';
let areaLabel = '';
let extinguisherId = '';
let assetCode = '';

function futureDate(days: number): string {
  const date = new Date();
  date.setDate(date.getDate() + days);
  return date.toISOString().slice(0, 10);
}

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
  const workshop = locations.data
    .flatMap((sede) => sede.children)
    .find((location) => location.type === 'TALLER');

  expect(type, 'debe existir al menos un tipo de extintor').toBeDefined();
  expect(warehouse, 'debe existir al menos un almacén').toBeDefined();
  expect(area, 'debe existir al menos un área').toBeDefined();
  expect(workshop, 'debe existir al menos un taller interno').toBeDefined();

  typeId = type.id;
  typeCapacity = type.nominalCapacity;
  typeCapacityUnit = type.capacityUnit;
  warehouseId = warehouse!.id;
  warehouseLabel = `${warehouse!.name} (${warehouse!.code})`;
  areaId = area!.id;
  areaLabel = `${area!.name} (${area!.code})`;
  workshopId = workshop!.id;

  await ensureRoleUser(request, admin.accessToken, {
    email: ALMACEN_EMAIL,
    fullName: 'Almacén de aceptación E2E',
    roleCodes: ['ALMACEN'],
    password: rolePassword,
  });
  await ensureRoleUser(request, admin.accessToken, {
    email: SEGURIDAD_EMAIL,
    fullName: 'Seguridad de aceptación E2E',
    roleCodes: ['SEGURIDAD'],
    password: rolePassword,
  });
  await ensureRoleUser(request, admin.accessToken, {
    email: CONSULTA_EMAIL,
    fullName: 'Consulta de aceptación E2E',
    roleCodes: ['CONSULTA'],
    password: rolePassword,
  });
});

test('E2E-01.3: ALMACEN da de alta el extintor en el almacén', async ({
  page,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);
  await page.goto('/app/extintores/nuevo');

  await expect(
    page.getByRole('heading', { name: 'Nuevo extintor', level: 1 }),
  ).toBeVisible();

  await page.getByLabel('Tipo de extintor').selectOption(typeId);
  await expect(page.getByLabel('Capacidad', { exact: true })).toHaveValue(
    typeCapacity,
  );
  await expect(page.getByLabel('Unidad')).toHaveValue(typeCapacityUnit);

  await page.getByLabel('Número de serie').fill(serialNumber);
  await page.getByLabel('Marca').fill('Marca aceptación');
  await page.getByLabel('Ubicación inicial').selectOption(warehouseId);
  await page.getByLabel('Origen del ingreso').selectOption('COMPRA_LOCAL');
  await page.getByLabel('Condición inicial').selectOption('OPERATIVO');
  await page.getByLabel('Recibido por').fill('Recepción de aceptación');
  await page
    .getByLabel('Referencia documental')
    .fill(`ACTA-ACEP-${runId}`);
  await page
    .getByLabel('Motivo del ingreso')
    .fill('Alta de aceptación E2E del ciclo completo');

  await page.getByRole('button', { name: 'Registrar extintor' }).click();

  await expect(page).toHaveURL(/\/app\/extintores\/[0-9a-f-]{36}/);
  const match = /\/app\/extintores\/([0-9a-f-]{36})/.exec(page.url());
  expect(match, 'la ficha debe exponer el identificador').not.toBeNull();
  extinguisherId = match![1];

  await expect(
    page.getByText('Extintor registrado correctamente.'),
  ).toBeVisible();

  const heading = page.getByRole('heading', { level: 1 });
  assetCode = (await heading.textContent())?.trim() ?? '';
  expect(assetCode).toMatch(/^EXT-\d{6}$/);
  await expect(
    page.getByText(warehouseLabel, { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByText('En almacén', { exact: true }).first(),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.4: ALMACEN visualiza la etiqueta y localiza el activo por escaneo manual', async ({
  page,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);

  await page.goto(`/app/extintores/${extinguisherId}/etiqueta`);
  await expect(
    page.getByRole('heading', { name: assetCode, level: 1 }),
  ).toBeVisible();
  const qr = page.getByRole('img', {
    name: `Código QR del extintor ${assetCode}`,
  });
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute('src', /^blob:/);

  const labelContent = (await page.locator('.label-card').textContent()) ?? '';
  expect(labelContent).toContain(assetCode);
  expect(labelContent).not.toContain(warehouseLabel);

  await page.goto('/app/escanear');
  await page.getByLabel('Código del activo').fill(assetCode.toLowerCase());
  await page.getByRole('button', { name: 'Buscar extintor' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${extinguisherId}`),
  );
  await expect(
    page.getByRole('heading', { name: assetCode, level: 1 }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.5: ALMACEN registra la salida al área y consulta el historial', async ({
  page,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Registrar Salida' }).click();
  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${extinguisherId}/movimiento/SALIDA`),
  );

  await page.locator('#destinationLocationId').selectOption(areaId);
  await page.getByLabel('Solicitado por').fill('Jefatura de aceptación');
  await page.getByLabel('Entregado por').fill('Almacén de aceptación');
  await page.getByLabel('Recibido por').fill('Área de aceptación');
  await page
    .getByLabel('Motivo')
    .fill('Asignación de aceptación E2E al área');
  await page.getByRole('button', { name: 'Registrar movimiento' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Salida', level: 1 }),
  ).toBeVisible();

  await page.goto(`/app/extintores/${extinguisherId}`);
  await expect(
    page.getByText(areaLabel, { exact: false }).first(),
  ).toBeVisible();
  await expect(page.getByText('Asignado', { exact: true }).first()).toBeVisible();

  await page.goto(`/app/movimientos?assetCode=${assetCode}`);
  await expect(
    page.getByRole('heading', { name: 'Historial de movimientos', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: `Abrir el movimiento de Salida del activo ${assetCode}`,
    }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.6: SEGURIDAD registra una inspección con próxima fecha', async ({
  page,
}) => {
  await loginAs(page, SEGURIDAD_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Registrar inspección' }).click();
  await expect(
    page.getByRole('heading', { name: 'Registrar inspección', level: 1 }),
  ).toBeVisible();

  await page.locator('#inspectorName').fill('Inspector de aceptación');
  await page.locator('#result').selectOption('APROBADO');
  await page.locator('#nextDueDate').fill(futureDate(10));
  await page.locator('#documentRef').fill(`INS-ACEP-${runId}`);

  await page.getByRole('button', { name: 'Agregar punto' }).click();
  await page.locator('#checklist-label-1').fill('presión');
  await page.locator('#checklist-value-1').fill('OK');

  await page.getByRole('button', { name: 'Registrar inspección' }).click();

  await expect(page).toHaveURL(/\/app\/inspecciones\/[0-9a-f-]{36}/);
  await expect(page.getByText('Inspección registrada.')).toBeVisible();
  await expect(page.getByText('Inspector de aceptación')).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.10: ADMIN configura el umbral y verifica la alerta POR_VENCER', async ({
  page,
}) => {
  await loginAs(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await page.goto('/app/alertas/configuracion');
  await expect(
    page.getByRole('heading', { name: 'Umbrales de alerta', level: 1 }),
  ).toBeVisible();

  const category = page
    .locator('fieldset')
    .filter({ hasText: 'Próxima inspección' });
  const daysInput = category.locator('input[type="number"]');
  await daysInput.fill('30');
  await category.getByRole('button', { name: 'Guardar' }).click();
  await expect(category.getByText('Configuración guardada.')).toBeVisible();

  await page.goto('/app/alertas');
  await page.locator('#filter-asset-code').fill(assetCode);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  const row = page.getByRole('row', { name: new RegExp(assetCode) }).first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('Próxima inspección');
  await expect(row).toContainText('Por vencer');

  await expectNoA11yViolations(page);
});

test('E2E-01.7: ALMACEN envía a un taller interno y verifica el estado externo', async ({
  page,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Enviar a mantenimiento' }).click();
  await page.getByRole('radio', { name: 'Taller interno' }).check();
  await page.locator('#workshopLocationId').selectOption(workshopId);
  await page.getByLabel('Entregado por').fill('Almacén de aceptación');
  await page
    .getByLabel('Motivo del envío')
    .fill('Mantenimiento preventivo de aceptación E2E');
  await page.getByRole('button', { name: 'Enviar a mantenimiento' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar envío' }).click();

  await expect(page).toHaveURL(/\/app\/mantenimiento\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Orden de mantenimiento registrada.'),
  ).toBeVisible();
  await expect(
    page.getByText('En proveedor', { exact: true }).first(),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.8: SEGURIDAD registra el servicio con certificado y próxima fecha', async ({
  page,
}) => {
  await loginAs(page, SEGURIDAD_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Ver orden de mantenimiento' }).click();
  await page.getByRole('link', { name: 'Registrar servicio' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Registrar servicio de mantenimiento',
      level: 1,
    }),
  ).toBeVisible();

  await page.locator('#serviceType').selectOption('MANTENIMIENTO');
  await page.locator('#result').selectOption('APROBADO');
  await page
    .getByLabel('Número de certificado')
    .fill(`CERT-ACEP-${runId}`);
  await page.locator('#nextDueDate').fill(futureDate(180));
  await page.getByRole('button', { name: 'Registrar servicio' }).click();

  await expect(
    page.getByText('Servicio de mantenimiento registrado.'),
  ).toBeVisible();
  await expect(
    page.getByText(`CERT-ACEP-${runId}`, { exact: false }).first(),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.9: ALMACEN registra el retorno y cierra la orden', async ({
  page,
}) => {
  await loginAs(page, ALMACEN_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Ver orden de mantenimiento' }).click();
  await page.getByRole('link', { name: 'Registrar retorno' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Registrar retorno de mantenimiento',
      level: 1,
    }),
  ).toBeVisible();

  await page.locator('#destinationLocationId').selectOption(warehouseId);
  await page.getByLabel('Recibido por').fill('Almacén de aceptación');
  await page
    .getByLabel('Motivo del retorno')
    .fill('Retorno conforme tras el mantenimiento de aceptación');
  await page.getByRole('button', { name: 'Registrar retorno' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar retorno' }).click();

  await expect(
    page.getByText('Retorno de mantenimiento registrado y orden cerrada.'),
  ).toBeVisible();
  await expect(page.getByText('Cerrada', { exact: true }).first()).toBeVisible();

  await page.goto(`/app/extintores/${extinguisherId}`);
  await expect(
    page.getByText(warehouseLabel, { exact: false }).first(),
  ).toBeVisible();
  await expect(
    page.getByText('En almacén', { exact: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('Operativo', { exact: true }).first()).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.11: SEGURIDAD da de baja y el activo sale de operativos sin perder historial', async ({
  page,
}) => {
  await loginAs(page, SEGURIDAD_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);

  await page.getByRole('link', { name: 'Dar de baja' }).click();
  await page.getByLabel('Autorizado por').fill('Gerencia de aceptación');
  await page
    .getByLabel('Motivo de la baja')
    .fill('Fin de vida útil de aceptación E2E');
  await page
    .getByLabel('Referencia documental')
    .fill(`ACTA-BAJA-ACEP-${runId}`);
  await page.getByRole('button', { name: 'Registrar baja' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar baja' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByRole('heading', { name: 'Baja', level: 1 }),
  ).toBeVisible();

  await page.goto(`/app/extintores?q=${assetCode}`);
  await expect(
    page.getByText('No hay extintores que coincidan con los filtros'),
  ).toBeVisible();

  await page.goto(`/app/extintores/${extinguisherId}`);
  await expect(
    page.getByText('Dado de baja', { exact: true }).first(),
  ).toBeVisible();

  await page.goto(`/app/movimientos?assetCode=${assetCode}`);
  await expect(
    page.getByRole('link', {
      name: `Abrir el movimiento de Baja del activo ${assetCode}`,
    }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('E2E-01.12: CONSULTA no puede registrar movimientos', async ({
  page,
  request,
}) => {
  const consulta = await login(request, CONSULTA_EMAIL, rolePassword);
  const forbidden = await request.post(
    `${API_URL}/extinguishers/${extinguisherId}/movements`,
    {
      headers: {
        ...bearer(consulta.accessToken),
        'Idempotency-Key': `e2e-acep-consulta-${runId}`,
      },
      data: {
        type: 'SALIDA',
        destinationLocationId: areaId,
        movedAt: new Date().toISOString(),
        requestedBy: 'Consulta de aceptación',
        deliveredBy: 'Consulta de aceptación',
        receivedBy: 'Consulta de aceptación',
        reason: 'Intento sin permiso de aceptación E2E',
        expectedRowVersion: 1,
      },
    },
  );
  expect(forbidden.status()).toBe(403);

  await loginAs(page, CONSULTA_EMAIL, rolePassword);
  await page.goto(`/app/extintores/${extinguisherId}`);
  await expect(
    page.getByRole('link', { name: 'Registrar Salida' }),
  ).toHaveCount(0);

  await page.goto(`/app/extintores/${extinguisherId}/movimiento/SALIDA`);
  await expect(page).toHaveURL(/\/app\/sin-permiso/);
});

test('E2E-01.13: ADMIN revisa la auditoría del ciclo', async ({ page }) => {
  await loginAs(page, ADMIN_EMAIL, ADMIN_PASSWORD);
  await page.goto('/app/admin/auditoria');

  await page.getByLabel('Entidad').selectOption('EXTINGUISHER');
  await page.getByLabel('Acción', { exact: true }).fill('EXTINGUISHER_RETIRED');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(page).toHaveURL(/entityType=EXTINGUISHER/);
  await expect(page).toHaveURL(/action=EXTINGUISHER_RETIRED/);
  const row = page
    .getByRole('row', { name: /EXTINGUISHER_RETIRED/ })
    .first();
  await expect(row).toBeVisible();

  await expectNoA11yViolations(page);
});
