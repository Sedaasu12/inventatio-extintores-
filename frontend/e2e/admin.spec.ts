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

test('administra usuarios: filtra, crea con clave temporal y desactiva', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.getByRole('link', { name: 'Administración' }).click();

  await expect(page).toHaveURL(/\/app\/admin\/usuarios$/);
  await expect(
    page.getByRole('heading', { name: 'Usuarios', level: 1 }),
  ).toBeVisible();

  // El propio administrador no puede desactivarse.
  const selfRow = page.getByRole('row', { name: new RegExp(ADMIN_EMAIL) });
  await expect(
    selfRow.getByRole('button', { name: 'Desactivar' }),
  ).toBeDisabled();

  await expectNoA11yViolations(page);

  const email = `e2e.admin.${Date.now()}@site.local`;
  await page.getByRole('link', { name: 'Nuevo usuario' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/usuarios\/nuevo$/);

  await page.getByLabel('Correo electrónico').fill(email);
  await page.getByLabel('Nombre completo').fill('Usuario E2E');
  await page
    .getByRole('checkbox', { name: /\(CONSULTA\)/ })
    .check();
  await page.getByRole('button', { name: 'Crear usuario' }).click();

  await expect(
    page.getByRole('heading', { name: 'Usuario creado' }),
  ).toBeVisible();
  const temporaryPassword = await page
    .locator('.admin__temporary code')
    .textContent();
  expect(temporaryPassword?.trim().length).toBeGreaterThan(0);

  await page.getByRole('link', { name: 'Ir al listado' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/usuarios$/);

  await page.locator('#user-role').selectOption('CONSULTA');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/role=CONSULTA/);

  const createdRow = page.getByRole('row', { name: new RegExp(email) });
  await expect(createdRow).toBeVisible();
  await createdRow.getByRole('button', { name: 'Desactivar' }).click();
  await page.getByRole('button', { name: 'Desactivar', exact: true }).last().click();

  await expect(createdRow).toContainText('Inactivo');

  await expectNoA11yViolations(page);
});

test('revisa la matriz de permisos y advierte el autobloqueo', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/admin/roles');

  await expect(
    page.getByRole('heading', { name: 'Roles y permisos', level: 1 }),
  ).toBeVisible();
  await expect(
    page.getByRole('heading', { name: 'Administrador' }),
  ).toBeVisible();

  const manageUsers = page
    .getByRole('checkbox', { name: /users\.manage/ })
    .first();
  await expect(manageUsers).toBeChecked();

  await manageUsers.uncheck();
  await expect(
    page.getByText('No puedes quitarte los permisos de administración'),
  ).toBeVisible();
  await expect(
    page.getByRole('button', { name: 'Guardar permisos' }).first(),
  ).toBeDisabled();

  await manageUsers.check();
  await expect(
    page.getByText('No puedes quitarte los permisos de administración'),
  ).toHaveCount(0);

  await expectNoA11yViolations(page);
});
