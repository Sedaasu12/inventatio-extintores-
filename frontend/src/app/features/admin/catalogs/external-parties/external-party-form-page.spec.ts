import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../../core/api/api-error';
import { PermissionService } from '../../../../core/permissions/permission.service';
import { CatalogsApi } from '../catalogs.api';
import {
  CreateExternalPartyPayload,
  ExternalPartyView,
  UpdateExternalPartyPayload,
} from '../catalogs.models';
import { ExternalPartyFormPage } from './external-party-form-page';

const TALLER: ExternalPartyView = {
  id: 'party-1',
  code: 'PRV-001',
  name: 'Taller Central',
  partyType: 'TALLER',
  taxId: '20123456789',
  contactName: 'Ana Torres',
  phone: '999888777',
  email: 'ana@taller.pe',
  address: 'Av. Industrial 45',
  notes: null,
  active: true,
  createdAt: '2026-01-01T10:00:00.000Z',
  updatedAt: '2026-01-01T10:00:00.000Z',
  extinguisherCount: 2,
  maintenanceOrderCount: 1,
};

class CatalogsApiStub {
  getParty = vi.fn<(id: string) => Observable<ExternalPartyView>>();
  createParty =
    vi.fn<
      (payload: CreateExternalPartyPayload) => Observable<ExternalPartyView>
    >();
  updateParty =
    vi.fn<
      (
        id: string,
        payload: UpdateExternalPartyPayload,
      ) => Observable<ExternalPartyView>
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
  fixture: ComponentFixture<ExternalPartyFormPage>;
  page: ExternalPartyFormPage;
  api: CatalogsApiStub;
} {
  const api = new CatalogsApiStub();
  api.getParty.mockReturnValue(of(TALLER));

  const route = {
    snapshot: {
      data: { mode },
      paramMap: {
        get: (key: string) => (key === 'id' ? id : null),
      },
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [ExternalPartyFormPage],
    providers: [
      provideRouter([]),
      { provide: CatalogsApi, useValue: api },
      { provide: PermissionService, useValue: new PermissionsStub(allowed) },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const fixture = TestBed.createComponent(ExternalPartyFormPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api };
}

function text(fixture: ComponentFixture<ExternalPartyFormPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('ExternalPartyFormPage', () => {
  it('crea una contraparte y normaliza los campos opcionales vacíos', () => {
    const { fixture, page, api } = setup('create');
    api.createParty.mockReturnValue(of(TALLER));

    page.form.setValue({
      code: ' PRV-001 ',
      name: ' Taller Central ',
      partyType: 'TALLER',
      taxId: '',
      contactName: 'Ana Torres',
      phone: '',
      email: '',
      address: '',
      notes: '',
      active: true,
    });
    page.submit();
    fixture.detectChanges();

    expect(api.createParty).toHaveBeenCalledWith({
      code: 'PRV-001',
      name: 'Taller Central',
      partyType: 'TALLER',
      taxId: null,
      contactName: 'Ana Torres',
      phone: null,
      email: null,
      address: null,
      notes: null,
    });
    expect(text(fixture)).toContain('Contraparte externa creada');
    expect(text(fixture)).toContain('PRV-001');
  });

  it('rechaza un correo inválido antes de enviar', () => {
    const { page, api } = setup('create');

    page.form.setValue({
      code: 'PRV-001',
      name: 'Taller Central',
      partyType: 'TALLER',
      taxId: '',
      contactName: '',
      phone: '',
      email: 'no-es-correo',
      address: '',
      notes: '',
      active: true,
    });
    page.submit();

    expect(api.createParty).not.toHaveBeenCalled();
    expect(page.showError('email')).toBe(true);
  });

  it('edita los datos sin permitir cambiar el código', () => {
    const { fixture, page, api } = setup('edit', 'party-1');
    api.updateParty.mockReturnValue(of(TALLER));

    const host = fixture.nativeElement as HTMLElement;
    expect(host.querySelector('#party-code')).toBeNull();
    expect(text(fixture)).toContain('PRV-001');

    page.form.controls.name.setValue('Taller Central 2');
    page.form.controls.active.setValue(false);
    page.submit();
    fixture.detectChanges();

    expect(api.updateParty).toHaveBeenCalledWith('party-1', {
      name: 'Taller Central 2',
      partyType: 'TALLER',
      taxId: '20123456789',
      contactName: 'Ana Torres',
      phone: '999888777',
      email: 'ana@taller.pe',
      address: 'Av. Industrial 45',
      notes: null,
      active: false,
    });
    expect(text(fixture)).toContain('Cambios guardados.');
  });

  it('no envía el formulario sin el permiso de administración', () => {
    const { page, api } = setup('create', '', ['catalogs.read']);

    page.form.setValue({
      code: 'PRV-001',
      name: 'Taller Central',
      partyType: 'TALLER',
      taxId: '',
      contactName: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      active: true,
    });
    page.submit();

    expect(api.createParty).not.toHaveBeenCalled();
  });

  it('muestra el error del servidor al crear', () => {
    const { fixture, page, api } = setup('create');
    api.createParty.mockReturnValue(
      throwError(
        () =>
          new ApiClientError(
            422,
            'VALIDATION_ERROR',
            'Ya existe una contraparte con ese código.',
          ),
      ),
    );

    page.form.setValue({
      code: 'PRV-001',
      name: 'Taller Central',
      partyType: 'TALLER',
      taxId: '',
      contactName: '',
      phone: '',
      email: '',
      address: '',
      notes: '',
      active: true,
    });
    page.submit();
    fixture.detectChanges();

    expect(text(fixture)).toContain(
      'Ya existe una contraparte con ese código.',
    );
  });
});
