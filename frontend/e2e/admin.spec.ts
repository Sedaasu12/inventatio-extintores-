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
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Desactivar', exact: true })
    .click();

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

test('administra ubicaciones: crea una sede, la edita y la desactiva', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/admin/ubicaciones');

  await expect(
    page.getByRole('heading', { name: 'Ubicaciones', level: 1 }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  const name = `Sede E2E ${Date.now()}`;
  await page.getByRole('link', { name: 'Nueva ubicación' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/ubicaciones\/nueva$/);

  await expect(
    page.getByRole('heading', { name: 'Nueva ubicación', level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Nombre').fill(name);
  await page.getByLabel('Tipo').selectOption('SEDE');
  await page.getByLabel('Dirección (opcional)').fill('Av. E2E 123');
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Crear ubicación' }).click();
  await expect(
    page.getByRole('heading', { name: 'Ubicación creada' }),
  ).toBeVisible();
  await expect(page.locator('.admin__temporary')).toContainText(name);
  await expect(page.locator('.admin__temporary')).toContainText('UBI-');

  await page.getByRole('link', { name: 'Ir al listado' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/ubicaciones$/);

  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/search=/);

  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row).toContainText('Sede');
  await expect(row).toContainText('Activas');

  await row.getByRole('link', { name, exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Editar ubicación' })).toBeVisible();
  await page.getByLabel('Dirección (opcional)').fill('Av. E2E 456');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();

  await page
    .getByRole('link', { name: 'Ubicaciones', exact: true })
    .click();
  await expect(page).toHaveURL(/\/app\/admin\/ubicaciones$/);
  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Desactivar' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Desactivar', exact: true })
    .click();

  await expect(row).toContainText('Inactivas');
  await expectNoA11yViolations(page);
});

test('administra tipos de extintor: crea, edita, desactiva y reactiva', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/admin/catalogos/tipos');

  await expect(
    page.getByRole('heading', { name: 'Tipos de extintor', level: 1 }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  const code = `E2E${Date.now().toString().slice(-8)}`;
  const name = `Tipo E2E ${Date.now()}`;
  await page.getByRole('link', { name: 'Nuevo tipo' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/catalogos\/tipos\/nuevo$/);

  await expect(
    page.getByRole('heading', { name: 'Nuevo tipo de extintor', level: 1 }),
  ).toBeVisible();
  await page.getByLabel('Código', { exact: true }).fill(code);
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByLabel('Agente extintor').fill('PQS');
  await page.getByLabel('Capacidad nominal').fill('6');
  await page.getByLabel('Unidad').selectOption('KG');
  await page.getByLabel('Vida útil (años)').fill('10');
  await page
    .getByLabel('Descripción (opcional)')
    .fill('Creado por la prueba E2E');
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Crear tipo' }).click();
  await expect(
    page.getByRole('heading', { name: 'Tipo de extintor creado' }),
  ).toBeVisible();
  await expect(page.locator('.admin__temporary')).toContainText(name);
  await expect(page.locator('.admin__temporary')).toContainText(code);

  await page.getByRole('link', { name: 'Ir al listado' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/catalogos\/tipos$/);

  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/search=/);

  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(code);
  await expect(row).toContainText('10 años');
  await expect(row).toContainText('Activos');

  await row.getByRole('link', { name, exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Editar tipo de extintor' }),
  ).toBeVisible();
  await page
    .getByLabel('Descripción (opcional)')
    .fill('Actualizado por la prueba E2E');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();

  await page
    .getByRole('link', { name: 'Volver a tipos de extintor' })
    .click();
  await expect(page).toHaveURL(/\/app\/admin\/catalogos\/tipos$/);
  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Desactivar' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Desactivar', exact: true })
    .click();
  await expect(row).toContainText('Inactivos');

  await row.getByRole('button', { name: 'Reactivar' }).click();
  await expect(row).toContainText('Activos');
  await expectNoA11yViolations(page);
});

test('administra contrapartes externas: crea, edita y desactiva', async ({
  page,
}) => {
  await loginAsAdmin(page);
  await page.goto('/app/admin/catalogos/contrapartes');

  await expect(
    page.getByRole('heading', { name: 'Contrapartes externas', level: 1 }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  const code = `E2EP${Date.now().toString().slice(-7)}`;
  const name = `Contraparte E2E ${Date.now()}`;
  await page.getByRole('link', { name: 'Nueva contraparte' }).click();
  await expect(page).toHaveURL(
    /\/app\/admin\/catalogos\/contrapartes\/nueva$/,
  );

  await expect(
    page.getByRole('heading', {
      name: 'Nueva contraparte externa',
      level: 1,
    }),
  ).toBeVisible();
  await page.getByLabel('Código', { exact: true }).fill(code);
  await page.getByLabel('Nombre', { exact: true }).fill(name);
  await page.getByLabel('Tipo').selectOption('TALLER');
  await page.getByLabel('Contacto (opcional)').fill('Contacto E2E');
  await page.getByLabel('Teléfono (opcional)').fill('999888777');
  await page
    .getByLabel('Correo (opcional)')
    .fill(`e2e.${Date.now()}@site.local`);
  await expectNoA11yViolations(page);

  await page.getByRole('button', { name: 'Crear contraparte' }).click();
  await expect(
    page.getByRole('heading', { name: 'Contraparte externa creada' }),
  ).toBeVisible();
  await expect(page.locator('.admin__temporary')).toContainText(name);
  await expect(page.locator('.admin__temporary')).toContainText(code);

  await page.getByRole('link', { name: 'Ir al listado' }).click();
  await expect(page).toHaveURL(/\/app\/admin\/catalogos\/contrapartes$/);

  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/search=/);

  const row = page.getByRole('row', { name: new RegExp(name) });
  await expect(row).toBeVisible();
  await expect(row).toContainText(code);
  await expect(row).toContainText('Taller');
  await expect(row).toContainText('Contacto E2E');
  await expect(row).toContainText('Activos');

  await row.getByRole('link', { name, exact: true }).click();
  await expect(
    page.getByRole('heading', { name: 'Editar contraparte externa' }),
  ).toBeVisible();
  await page.getByLabel('Teléfono (opcional)').fill('999111222');
  await page.getByRole('button', { name: 'Guardar cambios' }).click();
  await expect(page.getByText('Cambios guardados.')).toBeVisible();

  await page
    .getByRole('link', { name: 'Volver a contrapartes externas' })
    .click();
  await expect(page).toHaveURL(/\/app\/admin\/catalogos\/contrapartes$/);
  await page.getByLabel('Buscar').fill(name);
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();

  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Desactivar' }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: 'Desactivar', exact: true })
    .click();
  await expect(row).toContainText('Inactivos');
  await expectNoA11yViolations(page);
});

test('consulta la auditoría: filtra, abre el detalle y entra por Administración', async ({
  page,
}) => {
  await loginAsAdmin(page);

  await page.goto('/app/admin');
  await expect(page).toHaveURL(/\/app\/admin\/usuarios$/);

  await page.goto('/app/admin/auditoria');
  await expect(
    page.getByRole('heading', { name: 'Auditoría', level: 1 }),
  ).toBeVisible();
  await expectNoA11yViolations(page);

  await page.getByLabel('Entidad').selectOption('AUTH');
  await page.getByLabel('Acción', { exact: true }).fill('AUTH_LOGIN_SUCCEEDED');
  await page.getByRole('button', { name: 'Aplicar filtros' }).click();
  await expect(page).toHaveURL(/entityType=AUTH/);
  await expect(page).toHaveURL(/action=AUTH_LOGIN_SUCCEEDED/);

  const row = page
    .getByRole('row', { name: /AUTH_LOGIN_SUCCEEDED/ })
    .first();
  await expect(row).toBeVisible();
  await expect(row).toContainText('Autenticación');

  await row.getByRole('button', { name: 'Ver detalle' }).click();
  const detail = page.locator('.audit__detail');
  await expect(detail).toBeVisible();
  await expect(
    detail.getByRole('heading', { name: 'Detalle del registro' }),
  ).toBeVisible();
  await expect(detail).toContainText('Datos anteriores');
  await expect(detail).toContainText('Datos posteriores');
  await expectNoA11yViolations(page);

  await detail.getByRole('button', { name: 'Cerrar' }).click();
  await expect(detail).toBeHidden();
});

