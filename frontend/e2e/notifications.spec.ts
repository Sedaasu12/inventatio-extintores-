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
const serialNumber = `NOTI-${runId}`;
let adminToken = '';
let warehouseId = '';
let typeId = '';
let typeCapacity = '';
let typeCapacityUnit: 'KG' | 'L' | 'LB' = 'KG';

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

interface CreateExtinguisherResponse {
  id: string;
  assetCode: string;
}

/** Día calendario en America/Lima desplazado respecto a hoy. */
function limaDateOffset(days: number): string {
  const target = new Date(Date.now() + days * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(target);
}

async function loginAsAdmin(page: Page): Promise<void> {
  await page.goto('/login');
  await page.getByLabel('Correo electrónico').fill(ADMIN_EMAIL);
  await page.getByLabel('Contraseña', { exact: true }).fill(ADMIN_PASSWORD);
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/app\/inicio/);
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

/**
 * Crea un extintor con el vencimiento documentado por el fabricante ya pasado.
 * El alta registra una fecha `EQUIPO` vencida, de modo que el resumen tenga al
 * menos una alerta `VENCIDO` sin inventar periodos ni inspecciones
 * retroactivas (la inspección no puede ser anterior al alta).
 */
async function createExpiredEquipmentAsset(
  request: APIRequestContext,
): Promise<CreateExtinguisherResponse> {
  const created = await request.post(`${API_URL}/extinguishers`, {
    headers: {
      ...bearer(adminToken),
      'Idempotency-Key': `e2e-notifications-extinguisher-${runId}`,
    },
    data: {
      serialNumber,
      typeId,
      brand: 'Marca E2E',
      model: 'Modelo E2E',
      capacityValue: Number.parseFloat(typeCapacity),
      capacityUnit: typeCapacityUnit,
      manufactureDate: limaDateOffset(-365 * 10),
      manufacturerExpiryDate: limaDateOffset(-30),
      initialLocationId: warehouseId,
      entrySource: 'COMPRA_LOCAL',
      initialReason: 'Alta de prueba E2E para notificaciones',
      receivedBy: 'Recepción E2E',
      documentRef: `ACTA-NOTI-${runId}`,
      technicalCondition: 'OPERATIVO',
    },
  });
  expect(created.status(), await created.text()).toBe(201);
  return (await created.json()) as CreateExtinguisherResponse;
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
  typeId = type.id;
  typeCapacity = type.nominalCapacity;
  typeCapacityUnit = type.capacityUnit;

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
  warehouseId = warehouse!.id;
});

test('T-MAIL-14: activa, guarda, envía prueba, ejecuta y consulta la cola', async ({
  page,
  request,
}) => {
  const asset = await createExpiredEquipmentAsset(request);
  const today = limaDateOffset(0);

  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Administración' }).click();
  await page.getByRole('link', { name: 'Notificaciones por correo' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/notificaciones$/);
  await expect(
    page.getByRole('heading', { name: 'Notificaciones por correo', level: 1 }),
  ).toBeVisible();

  await expectNoA11yViolations(page);

  const enabled = page.getByLabel('Activar el resumen diario');
  if (!(await enabled.isChecked())) {
    await enabled.check();
  }
  // La base E2E persiste entre ejecuciones: se elige una hora distinta de la
  // guardada para que el formulario quede «sucio» y el guardado esté habilitado.
  const sendTime = page.locator('#email-send-time');
  const savedTime = await sendTime.inputValue();
  const sendTimeValue = savedTime === '08:30' ? '08:45' : '08:30';
  await sendTime.fill(sendTimeValue);
  await page.getByRole('button', { name: 'Guardar configuración' }).click();

  await expect(page.getByText('Configuración guardada.')).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Ejecutar ahora' }),
  ).toBeEnabled();

  await page.getByRole('button', { name: 'Enviar correo de prueba' }).click();
  await expect(
    page.getByText(
      new RegExp(
        `Correo de prueba enviado a ${ADMIN_EMAIL.replace('.', '\\.')} con \\d+ alertas\\.`,
      ),
    ),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Ejecutar ahora' }).click();
  await expect(
    page.getByText(
      /Resultado (Enviado|Parcial|Fallido|Sin alertas|Sin destinatarios):/,
    ),
  ).toBeVisible();

  // La cola se filtra por el día y estado del envío recién ejecutado.
  await page.locator('#outbox-digest-date').fill(today);
  await page.locator('#outbox-status').selectOption('SENT');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(page.getByText(/Mostrando \d+ de \d+ correos\./)).toBeVisible();
  await expect(
    page.locator('tbody').getByText(ADMIN_EMAIL, { exact: true }),
  ).toBeVisible();
  await expect(page.locator('tbody').getByText('Enviado').first()).toBeVisible();

  // La configuración permanece tras recargar.
  await page.reload();
  await expect(page.getByLabel('Activar el resumen diario')).toBeChecked();
  await expect(page.locator('#email-send-time')).toHaveValue(sendTimeValue);

  await expectNoA11yViolations(page);

  expect(asset.assetCode).toMatch(/^EXT-/);
});
