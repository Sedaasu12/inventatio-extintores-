import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ensureAdminSession,
} from './support/api';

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
  await ensureAdminSession(request);
});

test('consulta el reporte de inventario y navega entre pestañas', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Reportes' }).click();

  await expect(page).toHaveURL(/\/app\/reportes\/inventario$/);
  await expect(
    page.getByRole('heading', { name: 'Reporte de inventario', level: 1 }),
  ).toBeVisible();

  const tabs = page.getByRole('navigation', { name: 'Reportes' });
  await expect(tabs.getByRole('link')).toHaveCount(5);
  await expect(page.locator('#report-q')).toBeVisible();
  await expect(page.locator('#report-sort')).toBeVisible();

  await expectNoA11yViolations(page);

  await tabs.getByRole('link', { name: 'Movimientos' }).click();
  await expect(page).toHaveURL(/\/app\/reportes\/movimientos$/);
  await expect(
    page.getByRole('heading', { name: 'Reporte de movimientos', level: 1 }),
  ).toBeVisible();

  await tabs.getByRole('link', { name: 'Mantenimiento' }).click();
  await expect(page).toHaveURL(/\/app\/reportes\/mantenimiento$/);
  await expect(
    page.getByRole('heading', { name: 'Reporte de mantenimiento', level: 1 }),
  ).toBeVisible();
  await expect(page.locator('#report-return-from')).toBeVisible();

  await tabs.getByRole('link', { name: 'Inspecciones' }).click();
  await expect(page).toHaveURL(/\/app\/reportes\/inspecciones$/);
  await expect(
    page.getByRole('heading', { name: 'Reporte de inspecciones', level: 1 }),
  ).toBeVisible();

  await tabs.getByRole('link', { name: 'Bajas y ajustes' }).click();
  await expect(page).toHaveURL(/\/app\/reportes\/bajas$/);
  await expect(
    page.getByRole('heading', { name: 'Reporte de bajas y ajustes', level: 1 }),
  ).toBeVisible();

  await expectNoA11yViolations(page);
});

test('aplica un filtro de servidor en el reporte de movimientos', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/reportes/movimientos');

  await page.locator('#report-movement-type').selectOption('SALIDA');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(page).toHaveURL(/type=SALIDA/);
  await expect(page.locator('#report-movement-type')).toHaveValue('SALIDA');

  await page.getByRole('button', { name: 'Limpiar filtros' }).click();
  await expect(page).not.toHaveURL(/type=SALIDA/);
});

test('descarga el CSV del reporte con el permiso de exportación', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/reportes/inventario');

  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exportar CSV' }).click();
  const download = await downloadPromise;

  expect(download.suggestedFilename()).toMatch(
    /^reporte-inventory-\d{4}-\d{2}-\d{2}\.csv$/,
  );
});
