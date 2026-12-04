import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../../core/api/api-error';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { CatalogsApi } from '../catalogs.api';
import {
  CreateExtinguisherTypePayload,
  ExtinguisherTypeView,
  UpdateExtinguisherTypePayload,
} from '../catalogs.models';
import { ExtinguisherTypeFormPage } from './extinguisher-type-form-page';

const PQS: ExtinguisherTypeView = {
  id: 'type-1',
  code: 'PQS-6',
  name: 'PQS 6 kg',
  agent: 'Polvo químico seco',
  nominalCapacity: '6.00',
  capacityUnit: 'KG',
  usefulLifeYears: 20,
  description: 'Uso general',
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  extinguisherCount: 4,
};

class CatalogsApiStub {
  getType = vi.fn<(id: string) => Observable<ExtinguisherTypeView>>();
  createType =
    vi.fn<
      (payload: CreateExtinguisherTypePayload) => Observable<ExtinguisherTypeView>
    >();
  updateType =
    vi.fn<
      (
        id: string,
        payload: UpdateExtinguisherTypePayload,
      ) => Observable<ExtinguisherTypeView>
    >();
}

class PermissionsStub {
  constructor(private readonly allowed: string[]) {}
  has = vi.fn((permission: string) => this.allowed.includes(permission));
}

function setup(
  mode: 'create' | 'edit',
  id = '',
  allowed: string[] = ['catalogs.read', 'catalogs.manage'],
): {
  fixture: ComponentFixture<ExtinguisherTypeFormPage>;
  page: ExtinguisherTypeFormPage;
  api: CatalogsApiStub;
} {
  const api = new CatalogsApiStub();
  api.getType.mockReturnValue(of(PQS));

  const route = {
    snapshot: {
      data: { mode },
      paramMap: {
        get: (key: string) => (key === 'id' ? id : null),
      },
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [ExtinguisherTypeFormPage],
    providers: [
      provideRouter([]),
      { provide: CatalogsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(ExtinguisherTypeFormPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<ExtinguisherTypeFormPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('ExtinguisherTypeFormPage', () => {
  it('crea un tipo con los datos técnicos y muestra el resultado', () => {
    const { fixture, page, api } = setup('create');
    api.createType.mockReturnValue(of(PQS));

    page.form.setValue({
      code: ' PQS-6 ',
      name: ' PQS 6 kg ',
      agent: ' Polvo químico seco ',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: 20,
      description: ' Uso general ',
      active: true,
    });
    page.submit();
    fixture.detectChanges();

    expect(api.createType).toHaveBeenCalledWith({
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: 20,
      description: 'Uso general',
    });
    expect(text(fixture)).toContain('Tipo de extintor creado');
    expect(text(fixture)).toContain('PQS-6');
  });

  it('envía null cuando la vida útil y la descripción están vacías', () => {
    const { page, api } = setup('create');
    api.createType.mockReturnValue(of({ ...PQS, usefulLifeYears: null }));

    page.form.setValue({
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: null,
      description: '',
      active: true,
    });
    page.submit();

    expect(api.createType).toHaveBeenCalledWith(
      expect.objectContaining({ usefulLifeYears: null, description: null }),
    );
  });

  it('rechaza una capacidad con más de dos decimales', () => {
    const { page, api } = setup('create');

    page.form.setValue({
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 0.001,
      capacityUnit: 'KG',
      usefulLifeYears: null,
      description: '',
      active: true,
    });
    page.submit();

    expect(api.createType).not.toHaveBeenCalled();
    expect(page.showCapacityError()).toBe(true);
  });

  it('edita los datos sin permitir cambiar el código', () => {
    const { fixture, page, api } = setup('edit', 'type-1');
    api.updateType.mockReturnValue(of(PQS));

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('#type-code')).toBeNull();
    expect(text(fixture)).toContain('PQS-6');

    page.form.controls.name.setValue('PQS 6 kg ABC');
    page.form.controls.active.setValue(false);
    page.submit();
    fixture.detectChanges();

    expect(api.updateType).toHaveBeenCalledWith('type-1', {
      name: 'PQS 6 kg ABC',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: 20,
      description: 'Uso general',
      active: false,
    });
    expect(text(fixture)).toContain('Cambios guardados.');
  });

  it('no envía el formulario sin el permiso de administración', () => {
    const { page, api } = setup('create', '', ['catalogs.read']);

    page.form.setValue({
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: null,
      description: '',
      active: true,
    });
    page.submit();

    expect(api.createType).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor al crear', () => {
    const { fixture, page, api } = setup('create');
    api.createType.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'VALIDATION_ERROR',
            'Ya existe un tipo con ese código.',
          ),
      ),
    );

    page.form.setValue({
      code: 'PQS-6',
      name: 'PQS 6 kg',
      agent: 'Polvo químico seco',
      nominalCapacity: 6,
      capacityUnit: 'KG',
      usefulLifeYears: null,
      description: '',
      active: true,
    });
    page.submit();
    fixture.detectChanges();

    expect(text(fixture)).toContain('Ya existe un tipo con ese código.');
  });
});
