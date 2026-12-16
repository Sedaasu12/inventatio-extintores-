import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  ActivatedRoute,
  Router,
  convertToParamMap,
  provideRouter,
} from '@angular/router';
import { Observable, of, throwError } from 'rxjs';
import { ApiClientError } from '../../../core/api/api-error';
import { AttachmentsApi } from '../../../core/attachments/attachments.api';
import { PermissionService } from '../../../core/permissions/permission.service';
import { MovementsApi } from '../movements.api';
import { Movement } from '../movements.models';
import { MovementDetailPage } from './movement-detail-page';

const MOVEMENT: Movement = {
  id: 'mov-1',
  extinguisher: { id: 'ext-1', assetCode: 'EXT-000001' },
  assetSequence: 2,
  type: 'SALIDA',
  entrySource: null,
  origin: {
    kind: 'LOCATION',
    locationId: 'loc-1',
    externalPartyId: null,
    label: 'Almacén Central (UBI-000002)',
  },
  destination: {
    kind: 'LOCATION',
    locationId: 'loc-2',
    externalPartyId: null,
    label: 'Área de Desarrollo (UBI-000003)',
  },
  movedAt: '2026-11-20T15:00:00.000Z',
  createdAt: '2026-11-20T15:01:00.000Z',
  requestedBy: 'Jefatura',
  authorizedBy: 'Gerencia',
  deliveredBy: 'Almacén',
  receivedBy: 'Área',
  reason: 'Asignación operativa',
  documentRef: 'ACTA-1',
  notes: 'Entrega en recepción',
  correctsMovementId: null,
  createdBy: { id: 'user-1', fullName: 'Ana Admin' },
  captureMode: 'ONLINE',
  batch: null,
};

class MovementsApiStub {
  get = vi.fn<(id: string) => Observable<Movement>>();
}

class AttachmentsApiStub {
  list = vi.fn(() => of([]));
  upload = vi.fn();
  void = vi.fn();
  download = vi.fn();
  save = vi.fn();
}

function setup(
  movement: Movement = MOVEMENT,
  params: Record<string, string> = { id: 'mov-1' },
  query: Record<string, string> = {},
  canManage = true,
): {
  fixture: ComponentFixture<MovementDetailPage>;
  page: MovementDetailPage;
  api: MovementsApiStub;
  router: Router;
} {
  const api = new MovementsApiStub();
  api.get.mockReturnValue(of(movement));

  const route = {
    snapshot: {
      paramMap: convertToParamMap(params),
      queryParamMap: convertToParamMap(query),
    },
  } as unknown as ActivatedRoute;

  TestBed.configureTestingModule({
    imports: [MovementDetailPage],
    providers: [
      provideRouter([]),
      { provide: MovementsApi, useValue: api },
      { provide: AttachmentsApi, useValue: new AttachmentsApiStub() },
      {
        provide: PermissionService,
        useValue: {
          has: (permission: string) =>
            canManage && permission === 'movements.create',
        },
      },
      { provide: ActivatedRoute, useValue: route },
    ],
  });

  const router = TestBed.inject(Router);
  vi.spyOn(router, 'navigate').mockResolvedValue(true);

  const fixture = TestBed.createComponent(MovementDetailPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<MovementDetailPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

describe('MovementDetailPage', () => {
  it('muestra los datos inmutables del movimiento', () => {
    const { fixture, api } = setup();

    expect(api.get).toHaveBeenCalledWith('mov-1');

    const content = text(fixture);
    expect(content).toContain('Salida');
    expect(content).toContain('EXT-000001');
    expect(content).toContain('Almacén Central (UBI-000002)');
    expect(content).toContain('Área de Desarrollo (UBI-000003)');
    expect(content).toContain('Jefatura');
    expect(content).toContain('Asignación operativa');
    expect(content).toContain('ACTA-1');
    expect(content).toContain('Ana Admin');
    expect(content).toContain('En línea');
  });

  it('confirma la creación y limpia el parámetro de la URL', () => {
    const { fixture, router } = setup(MOVEMENT, { id: 'mov-1' }, {
      created: 'true',
    });

    expect(text(fixture)).toContain('Movimiento registrado correctamente.');
    expect(router.navigate).toHaveBeenCalledWith([], {
      relativeTo: expect.anything(),
      queryParams: {},
      replaceUrl: true,
    });
  });

  it('muestra el error traducido y permite reintentar', () => {
    const { fixture, page, api } = setup();
    api.get.mockReturnValue(
      throwError(
        () => new ApiClientError(404, 'NOT_FOUND', 'No existe'),
      ),
    );

    page.retry();
    fixture.detectChanges();

    expect(text(fixture)).toContain('El recurso solicitado no existe.');
  });

  it('enlaza la ficha del extintor', () => {
    const { fixture } = setup();
    const host = fixture.nativeElement as HTMLElement;

    expect(
      host.querySelector('a[href="/app/extintores/ext-1"]'),
    ).not.toBeNull();
  });

  it('muestra el panel de adjuntos con permiso de escritura', () => {
    const { fixture, page } = setup();

    expect(page.canManageAttachments()).toBe(true);
    expect(text(fixture)).toContain('Adjuntos');
    expect(text(fixture)).toContain('Subir adjunto');
  });

  it('deja el panel de adjuntos en solo lectura sin movements.create', () => {
    const { fixture, page } = setup(MOVEMENT, { id: 'mov-1' }, {}, false);

    expect(page.canManageAttachments()).toBe(false);
    expect(text(fixture)).toContain('Adjuntos');
    expect(text(fixture)).not.toContain('Subir adjunto');
  });
});
