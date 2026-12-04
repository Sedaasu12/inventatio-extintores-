import { Route, Routes } from '@angular/router';
import { routes } from './app.routes';

/**
 * Angular rechaza una ruta que combine `redirectTo` con guardas: la redirección
 * ocurre antes de ejecutar `canActivate`. Un error así deja la aplicación en
 * blanco, por eso se valida la configuración completa en una prueba.
 */
function assertRedirectRoutesArePure(children: Routes, path = ''): void {
  for (const route of children) {
    const current = route.path === undefined ? path : `${path}/${route.path}`;
    if (route.redirectTo !== undefined) {
      expect(
        route.canActivate ?? [],
        `La ruta ${current} no puede tener canActivate y redirectTo`,
      ).toHaveLength(0);
      expect(
        route.canActivateChild ?? [],
        `La ruta ${current} no puede tener canActivateChild y redirectTo`,
      ).toHaveLength(0);
    }
    if (route.children !== undefined) {
      assertRedirectRoutesArePure(route.children, current);
    }
  }
}

function collect(children: Routes): Route[] {
  return children.flatMap((route) => [
    route,
    ...collect(route.children ?? []),
  ]);
}

describe('app.routes', () => {
  it('no combina redirecciones con guardas', () => {
    assertRedirectRoutesArePure(routes);
  });

  it('publica una ruta por tipo de reporte', () => {
    const paths = collect(routes).map((route) => route.path);

    for (const segment of [
      'reportes/inventario',
      'reportes/movimientos',
      'reportes/mantenimiento',
      'reportes/inspecciones',
      'reportes/bajas',
    ]) {
      expect(paths).toContain(segment);
    }
  });

  it('publica las rutas de administración con sus permisos', () => {
    const flat = collect(routes);

    for (const segment of [
      'admin/usuarios',
      'admin/usuarios/nuevo',
      'admin/usuarios/:id',
      'admin/roles',
      'admin/ubicaciones',
      'admin/ubicaciones/nueva',
      'admin/ubicaciones/:id',
      'admin/catalogos',
      'admin/catalogos/tipos',
      'admin/catalogos/tipos/nuevo',
      'admin/catalogos/tipos/:id',
      'admin/catalogos/contrapartes',
      'admin/catalogos/contrapartes/nueva',
      'admin/catalogos/contrapartes/:id',
      'admin/auditoria',
    ]) {
      expect(flat.map((route) => route.path)).toContain(segment);
    }

    const home = flat.find((route) => route.path === 'admin');
    expect(home?.redirectTo).toBeUndefined();
    expect(home?.loadComponent).toBeTypeOf('function');

    const create = flat.find((route) => route.path === 'admin/usuarios/nuevo');
    expect(create?.data?.['permission']).toContain('users.manage');

    const createLocation = flat.find(
      (route) => route.path === 'admin/ubicaciones/nueva',
    );
    expect(createLocation?.data?.['permission']).toContain('locations.manage');

    const createType = flat.find(
      (route) => route.path === 'admin/catalogos/tipos/nuevo',
    );
    expect(createType?.data?.['permission']).toContain('catalogs.manage');

    const listParties = flat.find(
      (route) => route.path === 'admin/catalogos/contrapartes',
    );
    expect(listParties?.data?.['permission']).toBe('catalogs.read');

    const audit = flat.find((route) => route.path === 'admin/auditoria');
    expect(audit?.data?.['permission']).toBe('audit.read');
  });
});
