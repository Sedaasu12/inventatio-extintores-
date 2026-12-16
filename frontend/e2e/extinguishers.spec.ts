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
const serialNumber = `E2E-${runId}`;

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

let assetCode = '';
let typeId = '';
let typeCapacity = '';
let typeCapacityUnit = '';
let warehouseId = '';
/** Etiqueta de la ficha del activo: "Nombre (CÓDIGO)". */
let warehouseLabel = '';
/** Etiqueta de los extremos del movimiento: "CÓDIGO - Nombre". */
let warehouseEndpoint = '';
let areaId = '';
let areaEndpoint = '';
let workshopId = '';
let createdExtinguisherId = '';
let createdAssetCode = '';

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
  warehouseEndpoint = `${warehouse!.code} - ${warehouse!.name}`;
  areaId = area!.id;
  areaEndpoint = `${area!.code} - ${area!.name}`;
  workshopId = workshop!.id;

  const created = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(admin.accessToken),
      'Idempotency-Key': `e2e-inventory-${runId}`,
    },
    data: {
      serialNumber,
      typeId: type.id,
      brand: 'Marca E2E',
      model: 'Modelo E2E',
      capacityValue: 6,
      capacityUnit: type.capacityUnit,
      initialLocationId: warehouse!.id,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de prueba E2E para el listado de inventario',
      receivedBy: 'Recepción E2E',
      documentRef: `ACTA-E2E-${runId}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  const body = (await created.json()) as { assetCode: string };
  assetCode = body.assetCode;
});

test('lista, filtra y limpia el inventario con paginación del servidor', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.setViewportSize({ width: 360, height: 740 });
  await page.goto('/app/extintores');

  await expect(
    page.getByRole('heading', { name: 'Inventario de extintores' }),
  ).toBeVisible();

  const overflow = await page.evaluate(
    () =>
      document.documentElement.scrollWidth -
      document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);

  await page.getByLabel('Buscar').fill(assetCode);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(page).toHaveURL(new RegExp(`q=${assetCode}`));
  await expect(
    page.getByRole('link', { name: `Abrir la ficha de ${assetCode}` }),
  ).toBeVisible();
  await expect(page.getByText('Mostrando 1 de 1 extintores.')).toBeVisible();

  const table = page.getByRole('table');
  await expect(table.getByText('En almacén', { exact: true })).toBeVisible();
  await expect(table.getByText('Operativo', { exact: true })).toBeVisible();

  await page.getByLabel('Estado logístico').selectOption('ASIGNADO');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(
    page.getByText('No hay extintores que coincidan con los filtros'),
  ).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page).not.toHaveURL(/q=/);
  await expect(
    page.getByRole('heading', { name: 'Inventario de extintores' }),
  ).toBeVisible();
});

test('abre la ficha del extintor desde el listado', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores?q=${assetCode}`);

  await page
    .getByRole('link', { name: `Abrir la ficha de ${assetCode}` })
    .click();

  await expect(page).toHaveURL(/\/app\/extintores\/[0-9a-f-]{36}/);
  await expect(
    page.getByRole('heading', { name: assetCode, level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Ubicación y estado')).toBeVisible();
  await expect(page.getByText('Trazabilidad')).toBeVisible();
  await expect(page.getByText(warehouseLabel)).toBeVisible();

  await expectNoA11yViolations(page);
});

test('registra un extintor desde la interfaz y muestra su ficha', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/extintores/nuevo');

  await expect(
    page.getByRole('heading', { name: 'Nuevo extintor', level: 1 }),
  ).toBeVisible();

  await page.getByLabel('Tipo de extintor').selectOption(typeId);
  await expect(page.getByLabel('Capacidad', { exact: true })).toHaveValue(
    typeCapacity,
  );
  await expect(page.getByLabel('Unidad')).toHaveValue(typeCapacityUnit);

  await page.getByLabel('Número de serie').fill(`UI-${runId}`);
  await page.getByLabel('Marca').fill('Marca UI');
  await page.getByLabel('Ubicación inicial').selectOption(warehouseId);
  await page.getByLabel('Origen del ingreso').selectOption('COMPRA_LOCAL');
  await page.getByLabel('Condición inicial').selectOption('OPERATIVO');
  await page.getByLabel('Recibido por').fill('Recepción UI');
  await page.getByLabel('Referencia documental').fill(`ACTA-UI-${runId}`);
  await page
    .getByLabel('Motivo del ingreso')
    .fill('Alta de prueba E2E desde la interfaz');

  await page.getByRole('button', { name: 'Registrar extintor' }).click();

  await expect(page).toHaveURL(/\/app\/extintores\/[0-9a-f-]{36}/);
  const match = /\/app\/extintores\/([0-9a-f-]{36})/.exec(page.url());
  expect(match, 'la ficha debe exponer el identificador').not.toBeNull();
  createdExtinguisherId = match![1];

  await expect(
    page.getByText('Extintor registrado correctamente.'),
  ).toBeVisible();

  const heading = page.getByRole('heading', { level: 1 });
  createdAssetCode = (await heading.textContent())?.trim() ?? '';
  expect(createdAssetCode).toMatch(/^EXT-\d{6}$/);
  await expect(page.getByText('En almacén', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Operativo', { exact: true }).first()).toBeVisible();
});

test('edita los datos técnicos del extintor', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}/editar`);

  await expect(
    page.getByRole('heading', { name: 'Editar extintor', level: 1 }),
  ).toBeVisible();

  const brand = `Marca UI ${runId}`;
  await page.getByLabel('Marca').fill(brand);
  await page.getByLabel('Modelo').fill('Modelo UI');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();

  await expect(
    page.getByText('Datos del extintor actualizados.'),
  ).toBeVisible();
  await expect(page.getByText(brand, { exact: true })).toBeVisible();
  await expect(
    page.getByRole('heading', { name: createdAssetCode, level: 1 }),
  ).toBeVisible();
});

test('cambia la condición técnica con motivo auditado', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}/condicion`);

  await expect(
    page.getByRole('heading', {
      name: 'Cambiar condición técnica',
      level: 1,
    }),
  ).toBeVisible();

  await page.getByLabel('Nueva condición').selectOption('OBSERVADO');
  await page
    .getByLabel('Motivo del cambio')
    .fill('Observación detectada en la verificación E2E');
  await page.getByRole('button', { name: 'Cambiar condición' }).click();

  await expect(
    page.getByText('Condición técnica actualizada.'),
  ).toBeVisible();
  await expect(page.getByText('Observado', { exact: true }).first()).toBeVisible();
});

test('registra una salida y consulta el historial de movimientos', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}`);

  await page.getByRole('link', { name: 'Registrar Salida' }).click();

  await expect(page).toHaveURL(
    new RegExp(
      `/app/extintores/${createdExtinguisherId}/movimiento/SALIDA`,
    ),
  );
  await expect(
    page.getByRole('heading', { name: 'Registrar Salida', level: 1 }),
  ).toBeVisible();

  await page.locator('#destinationLocationId').selectOption(areaId);
  await page.getByLabel('Solicitado por').fill('Jefatura E2E');
  await page.getByLabel('Entregado por').fill('Almacén E2E');
  await page.getByLabel('Recibido por').fill('Área E2E');
  await page
    .getByLabel('Motivo')
    .fill('Asignación de prueba E2E desde la interfaz');
  await page.getByRole('button', { name: 'Registrar movimiento' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Salida', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(warehouseEndpoint)).toBeVisible();
  await expect(page.getByText(areaEndpoint)).toBeVisible();

  await expectNoA11yViolations(page);

  await page.goto(`/app/movimientos?assetCode=${createdAssetCode}`);
  await expect(
    page.getByRole('heading', { name: 'Historial de movimientos', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', {
      name: `Abrir la ficha de ${createdAssetCode}`,
    }),
  ).toHaveCount(2);
  await expect(
    page.getByRole('link', {
      name: `Abrir el movimiento de Salida del activo ${createdAssetCode}`,
    }),
  ).toBeVisible();
  await expect(page.getByText('Mostrando 2 de 2 movimientos.')).toBeVisible();
});

test('resuelve el código escrito y abre la ficha desde el escaneo', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/escanear');

  await expect(
    page.getByRole('heading', { name: 'Escanear extintor', level: 1 }),
  ).toBeVisible();
  await expect(page.getByLabel('Código del activo')).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByLabel('Código del activo').fill('EXT-999999');
  await page.getByRole('button', { name: 'Buscar extintor' }).click();
  await expect(
    page.getByText('No existe un extintor con el código EXT-999999.'),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Escanear otro' }).click();
  await page.getByLabel('Código del activo').fill(createdAssetCode.toLowerCase());
  await page.getByRole('button', { name: 'Buscar extintor' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${createdExtinguisherId}`),
  );
  await expect(
    page.getByRole('heading', { name: createdAssetCode, level: 1 }),
  ).toBeVisible();
});

test('muestra la etiqueta imprimible con el QR del activo', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}/etiqueta`);

  await expect(
    page.getByRole('heading', { name: createdAssetCode, level: 1 }),
  ).toBeVisible();
  await expect(page.getByText('Escanee para identificar el extintor')).toBeVisible();

  const qr = page.getByRole('img', {
    name: `Código QR del extintor ${createdAssetCode}`,
  });
  await expect(qr).toBeVisible();
  await expect(qr).toHaveAttribute('src', /^blob:/);

  await expect(
    page.getByRole('button', { name: 'Imprimir etiqueta' }),
  ).toBeVisible();

  const content = (await page.locator('.label-card').textContent()) ?? '';
  expect(content).toContain(createdAssetCode);
  expect(content).not.toContain(warehouseLabel);

  await expectNoA11yViolations(page);
});

test('da de baja el extintor y conserva la ficha como retirada', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}`);

  await page.getByRole('link', { name: 'Dar de baja' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${createdExtinguisherId}/baja`),
  );
  await expect(
    page.getByRole('heading', {
      name: 'Dar de baja el extintor',
      level: 1,
    }),
  ).toBeVisible();

  await page.getByLabel('Autorizado por').fill('Gerencia E2E');
  await page
    .getByLabel('Motivo de la baja')
    .fill('Fin de vida útil de prueba E2E');
  await page
    .getByLabel('Referencia documental')
    .fill(`ACTA-BAJA-${runId}`);
  await page.getByRole('button', { name: 'Registrar baja' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar baja' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Baja', level: 1 }),
  ).toBeVisible();

  await page.goto(`/app/extintores/${createdExtinguisherId}`);
  await expect(
    page.getByText('Dado de baja', { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Dar de baja' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Ajustar colocación' }),
  ).toBeVisible();
});

test('reactiva el extintor con un ajuste de colocación', async ({ page }) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}`);

  await page.getByRole('link', { name: 'Ajustar colocación' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${createdExtinguisherId}/ajuste`),
  );
  await expect(
    page.getByRole('heading', {
      name: 'Ajustar colocación del extintor',
      level: 1,
    }),
  ).toBeVisible();

  await page.locator('#locationId').selectOption(warehouseId);
  await page.getByLabel('Autorizado por').fill('Gerencia E2E');
  await page
    .getByLabel('Motivo del ajuste')
    .fill('Reactivación de prueba E2E');
  await page
    .getByLabel('Referencia documental')
    .fill(`ACTA-AJUSTE-${runId}`);

  await expect(page.locator('#correctsMovementId')).not.toHaveValue('');

  await page.getByRole('button', { name: 'Registrar ajuste' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar ajuste' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Movimiento registrado correctamente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Ajuste', level: 1 }),
  ).toBeVisible();
  await expect(page.getByText(warehouseEndpoint)).toBeVisible();

  await page.goto(`/app/extintores/${createdExtinguisherId}`);
  await expect(
    page.getByText('En almacén', { exact: true }).first(),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Ajustar colocación' }),
  ).toBeVisible();
});

test('registra un movimiento para varios extintores seleccionados', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores?q=${createdAssetCode}`);

  await page
    .getByLabel(`Seleccionar ${createdAssetCode}`)
    .check();
  await expect(page.getByText('1 seleccionados')).toBeVisible();

  await page.getByRole('button', { name: 'Registrar movimiento' }).click();

  await expect(page).toHaveURL(/\/app\/movimientos\/masivo\?ids=/);
  await expect(
    page.getByRole('heading', {
      name: 'Registrar movimiento a varios extintores',
      level: 1,
    }),
  ).toBeVisible();

  await expect(
    page.getByRole('radio', { name: 'Salida' }),
  ).toBeChecked();

  await page.locator('#destinationLocationId').selectOption(areaId);
  await page.getByLabel('Solicitado por').fill('Jefatura masiva E2E');
  await page.getByLabel('Entregado por').fill('Almacén masivo E2E');
  await page.getByLabel('Recibido por').fill('Área masiva E2E');
  await page
    .getByLabel('Motivo')
    .fill('Asignación masiva de prueba E2E');
  await page
    .getByLabel('Referencia documental')
    .fill(`ACTA-LOTE-E2E-${runId}`);

  await page
    .getByRole('button', { name: 'Registrar lote de movimientos' })
    .click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page
    .getByRole('button', { name: 'Confirmar lote' })
    .click();

  await expect(
    page.getByText('1 de 1 movimientos registrados.'),
  ).toBeVisible();
  await expect(
    page.getByText('Todos los movimientos se registraron correctamente.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Ver movimiento' }),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: /^LOTE-\d{6}$/ }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('envía a un taller interno, registra un servicio y cierra la orden con el retorno', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}`);

  await page.getByRole('link', { name: 'Enviar a mantenimiento' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${createdExtinguisherId}/mantenimiento`),
  );
  await expect(
    page.getByRole('heading', { name: 'Enviar a mantenimiento', level: 1 }),
  ).toBeVisible();

  await page.getByRole('radio', { name: 'Taller interno' }).check();
  await page.locator('#workshopLocationId').selectOption(workshopId);
  await page.getByLabel('Entregado por').fill('Almacén E2E');
  await page
    .getByLabel('Motivo del envío')
    .fill('Mantenimiento preventivo de prueba E2E');
  await page.getByRole('button', { name: 'Enviar a mantenimiento' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar envío' }).click();

  await expect(page).toHaveURL(/\/app\/mantenimiento\/[0-9a-f-]{36}/);
  await expect(
    page.getByText('Orden de mantenimiento registrada.'),
  ).toBeVisible();
  await expect(page.getByText('En proveedor', { exact: true }).first()).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Registrar servicio' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Registrar servicio de mantenimiento',
      level: 1,
    }),
  ).toBeVisible();

  await page.locator('#serviceType').selectOption('MANTENIMIENTO');
  await page.locator('#result').selectOption('APROBADO');
  await page.getByLabel('Número de certificado').fill(`CERT-E2E-${runId}`);
  await page.getByRole('button', { name: 'Registrar servicio' }).click();

  await expect(
    page.getByText('Servicio de mantenimiento registrado.'),
  ).toBeVisible();
  await expect(page.getByText('Mantenimiento', { exact: true }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Registrar retorno' }).click();
  await expect(
    page.getByRole('heading', {
      name: 'Registrar retorno de mantenimiento',
      level: 1,
    }),
  ).toBeVisible();

  await page.locator('#destinationLocationId').selectOption(warehouseId);
  await page.getByLabel('Recibido por').fill('Almacén E2E');
  await page
    .getByLabel('Motivo del retorno')
    .fill('Retorno conforme tras el mantenimiento E2E');
  await page.getByRole('button', { name: 'Registrar retorno' }).click();

  await expect(page.getByRole('dialog')).toBeVisible();
  await page.getByRole('button', { name: 'Confirmar retorno' }).click();

  await expect(
    page.getByText('Retorno de mantenimiento registrado y orden cerrada.'),
  ).toBeVisible();
  await expect(page.getByText('Cerrada', { exact: true }).first()).toBeVisible();
  await expect(
    page.getByText('La orden está cerrada; ya no admite cambios.'),
  ).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Registrar servicio' }),
  ).toHaveCount(0);
  await expect(
    page.getByRole('link', { name: 'Registrar retorno' }),
  ).toHaveCount(0);

  await expectNoA11yViolations(page);
});

test('registra una inspección con checklist y muestra la próxima fecha', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto(`/app/extintores/${createdExtinguisherId}`);

  await page.getByRole('link', { name: 'Registrar inspección' }).click();

  await expect(page).toHaveURL(
    new RegExp(`/app/extintores/${createdExtinguisherId}/inspeccion`),
  );
  await expect(
    page.getByRole('heading', { name: 'Registrar inspección', level: 1 }),
  ).toBeVisible();

  const futureYear = new Date().getFullYear() + 2;
  await page.locator('#inspectorName').fill('Inspector E2E');
  await page.locator('#result').selectOption('APROBADO');
  await page.locator('#nextDueDate').fill(`${futureYear}-06-30`);
  await page.locator('#documentRef').fill(`INS-E2E-${runId}`);

  await page.getByRole('button', { name: 'Agregar punto' }).click();
  await page.locator('#checklist-label-1').fill('presion');
  await page.locator('#checklist-value-1').fill('OK');

  await page.getByRole('button', { name: 'Registrar inspección' }).click();

  await expect(page).toHaveURL(/\/app\/inspecciones\/[0-9a-f-]{36}/);
  await expect(page.getByText('Inspección registrada.')).toBeVisible();
  await expect(page.getByText('presion', { exact: true })).toBeVisible();
  await expect(
    page.getByText('Aprobado', { exact: true }).first(),
  ).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Ver ficha del activo' }).click();
  await expect(page.getByText('Inspector E2E', { exact: true })).toBeVisible();
  await expect(
    page.getByRole('link', { name: 'Registrar inspección' }),
  ).toBeVisible();
});

