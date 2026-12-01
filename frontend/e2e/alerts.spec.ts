import { AxeBuilder } from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  ensureAdminSession,
} from './support/api';

test.describe.configure({ mode: 'serial' });

/** Categoría que se configura en la prueba; ninguna otra depende de ella. */
const CATEGORY_LABEL = 'Prueba hidrostática';
const CATEGORY_DAYS = '15';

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
  // Normaliza la contraseña del administrador antes de usar la interfaz.
  await ensureAdminSession(request);
});

test('consulta las alertas calculadas y su resumen', async ({ page }) => {
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Alertas' }).click();

  await expect(page).toHaveURL(/\/app\/alertas$/);
  await expect(
    page.getByRole('heading', { name: 'Alertas', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Resumen por estado' }),
  ).toBeVisible();
  const summary = page.getByRole('region', { name: 'Resumen por estado' });
  await expect(summary.getByText('Vencido', { exact: true })).toBeVisible();
  await expect(summary.getByText('Por vencer', { exact: true })).toBeVisible();
  await expect(summary.getByText('Vigente', { exact: true })).toBeVisible();
  await expect(
    summary.getByText('Sin fecha configurada', { exact: true }),
  ).toBeVisible();
  await expect(page.locator('#filter-event-type')).toBeVisible();
  await expect(page.locator('#filter-status')).toBeVisible();

  await expectNoA11yViolations(page);
});

test('configura el umbral de una categoría y lo conserva al recargar', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/alertas');

  await page.getByRole('link', { name: 'Configurar umbrales' }).click();
  await expect(page).toHaveURL(/\/app\/alertas\/configuracion$/);
  await expect(
    page.getByRole('heading', { name: 'Umbrales de alerta', level: 1 }),
  ).toBeVisible();

  const category = page
    .locator('fieldset')
    .filter({ hasText: CATEGORY_LABEL });
  const daysInput = category.locator('input[type="number"]');

  await daysInput.fill(CATEGORY_DAYS);
  await category.getByRole('button', { name: 'Guardar' }).click();

  await expect(category.getByText('Configuración guardada.')).toBeVisible();

  await page.reload();
  const reloadedCategory = page
    .locator('fieldset')
    .filter({ hasText: CATEGORY_LABEL });
  await expect(reloadedCategory.locator('input[type="number"]')).toHaveValue(
    CATEGORY_DAYS,
  );
  await expect(reloadedCategory.getByText(/Actualizado el .* por /)).toBeVisible();

  await expectNoA11yViolations(page);

  await page.getByRole('link', { name: 'Volver a alertas' }).click();
  await expect(page).toHaveURL(/\/app\/alertas$/);
});
