import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { PermissionService } from '../../../core/permissions/permission.service';
import { LocationsApi } from './locations.api';
import {
  CreateLocationPayload,
  LocationDetail,
  LocationTreeResponse,
  UpdateLocationPayload,
} from './locations.models';
import { LocationFormPage } from './location-form-page';

const SEDE: LocationDetail = {
  id: 'loc-1',
  code: 'UBI-001',
  name: 'Sede Lima',
  type: 'SEDE',
  parentId: null,
  address: 'Av. Siempre Viva 123',
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  parent: null,
  counts: { children: 1, extinguishers: 0 },
  children: [],
};

const ALMACEN: LocationDetail = {
  id: 'loc-2',
  code: 'UBI-002',
  name: 'Almacén central',
  type: 'ALMACEN',
  parentId: 'loc-1',
  address: null,
  active: true,
  createdAt: '2026-01-02T10:00:00.000Z',
  updatedAt: '2026-01-02T10:00:00.000Z',
  parent: { id: 'loc-1', code: 'UBI-001', name: 'Sede Lima', type: 'SEDE' },
  counts: { children: 0, extinguishers: 0 },
  children: [],
};

const TREE: LocationTreeResponse = {
  data: [{ ...SEDE, children: [] }],
};

class LocationsApiStub {
  tree = vi.fn<() => Observable<LocationTreeResponse>>();
  get = vi.fn<(id: string) => Observable<LocationDetail>>();
  create =
    vi.fn<(payload: CreateLocationPayload) => Observable<LocationDetail>>();
  update =
    vi.fn<
      (id: string, payload: UpdateLocationPayload) => Observable<LocationDetail>
    >();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  mode: 'create' | 'edit',
  id = '',
  allowed: string[] = ['locations.read', 'locations.manage'],
): {
  fixture: ComponentFixture<LocationFormPage>;
  page: LocationFormPage;
  api: LocationsApiStub;
} {
  const api = new LocationsApiStub();
  api.tree.mockReturnValue(of(TREE));
  api.get.mockReturnValue(of(ALMACEN));

  const route = {
    snapshot: {
      data: { mode },
      paramMap: {
        get: (key: string) => (key === 'id' ? id : null),
      },
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [LocationFormPage],
    providers: [
      provideRouter([]),
      { provide: LocationsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(LocationFormPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<LocationFormPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('LocationFormPage', () => {
  it('crea un almacén con su sede padre y muestra el resultado', () => {
    const { fixture, page, api } = setup('create');
    api.create.mockReturnValue(of(ALMACEN));

    page.form.setValue({
      name: 'Almacén central',
      type: 'ALMACEN',
      parentId: 'loc-1',
      address: '',
    });
    page.submit();
    fixture.detectChanges();

    expect(api.create).toHaveBeenCalledWith({
      name: 'Almacén central',
      type: 'ALMACEN',
      parentId: 'loc-1',
      address: null,
    });
    expect(text(fixture)).toContain('Ubicación creada');
    expect(text(fixture)).toContain('UBI-002');
  });

  it('exige la sede padre para almacenes, áreas y talleres', () => {
    const { page, api } = setup('create');

    page.form.setValue({
      name: 'Almacén sin sede',
      type: 'ALMACEN',
      parentId: '',
      address: '',
    });
    page.submit();

    expect(api.create).not.toHaveBeenCalled();
    expect(page.showParentError()).toBe(true);
  });

  it('crea una sede sin padre y limpia el selector al cambiar el tipo', () => {
    const { page, api } = setup('create');
    api.create.mockReturnValue(of({ ...SEDE, children: [] }));

    page.form.setValue({
      name: 'Sede Lima',
      type: 'SEDE',
      parentId: 'loc-1',
      address: '',
    });
    page.submit();

    expect(page.form.controls.parentId.value).toBe('');
    expect(api.create).toHaveBeenCalledWith({
      name: 'Sede Lima',
      type: 'SEDE',
      parentId: null,
      address: null,
    });
  });

  it('edita solo nombre y dirección y no ofrece cambiar tipo o padre', () => {
    const { fixture, page, api } = setup('edit', 'loc-2');
    api.update.mockReturnValue(of(ALMACEN));

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('#location-type')).toBeNull();
    expect(host.querySelector('#location-parent')).toBeNull();
    expect(text(fixture)).toContain('Sede Lima (UBI-001)');

    page.form.controls.name.setValue('Almacén principal');
    page.form.controls.address.setValue('Puerta 2');
    page.submit();
    fixture.detectChanges();

    expect(api.update).toHaveBeenCalledWith('loc-2', {
      name: 'Almacén principal',
      address: 'Puerta 2',
    });
    expect(text(fixture)).toContain('Cambios guardados.');
  });

  it('no envía el formulario sin el permiso de administración', () => {
    const { page, api } = setup('create', '', ['locations.read']);

    page.form.setValue({
      name: 'Almacén central',
      type: 'ALMACEN',
      parentId: 'loc-1',
      address: '',
    });
    page.submit();

    expect(api.create).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor al crear', () => {
    const { fixture, page, api } = setup('create');
    api.create.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'LOCATION_NAME_DUPLICATE',
            'Ya existe una ubicación con ese nombre en la misma sede.',
          ),
      ),
    );

    page.form.setValue({
      name: 'Almacén central',
      type: 'ALMACEN',
      parentId: 'loc-1',
      address: '',
    });
    page.submit();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'Ya existe una ubicación con ese nombre en la misma sede.',
    );
  });
});
