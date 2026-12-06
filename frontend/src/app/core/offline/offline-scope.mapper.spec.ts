import {
  buildLocationTree,
  scopeDetail,
  scopeHasPermission,
  scopeParties,
} from './offline-scope.mapper';
import { SyncScopeView } from './sync.models';

function scope(): SyncScopeView {
  return {
    serverTime: '2026-12-04T15:00:00.000Z',
    user: {
      id: 'user-1',
      email: 'almacen@site.local',
      fullName: 'Encargado',
      roles: ['ALMACEN'],
      permissions: ['movements.create'],
    },
    device: {
      id: 'device-1',
      code: 'DIS-000001',
      label: 'Tablet',
      active: true,
      lastSyncAt: null,
      createdAt: '2026-12-01T08:00:00.000Z',
      updatedAt: '2026-12-04T15:00:00.000Z',
      syncWindow: {
        windowDays: 7,
        anchorAt: '2026-12-01T08:00:00.000Z',
        expiresAt: '2026-12-08T08:00:00.000Z',
        remainingMs: 1000,
        withinWindow: true,
      },
    },
    syncWindow: {
      windowDays: 7,
      anchorAt: '2026-12-01T08:00:00.000Z',
      expiresAt: '2026-12-08T08:00:00.000Z',
      remainingMs: 1000,
      withinWindow: true,
    },
    locations: [
      {
        id: 'sede-1',
        code: 'UBI-000001',
        name: 'Sede central',
        type: 'SEDE',
        parentId: null,
        active: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
      {
        id: 'area-1',
        code: 'UBI-000002',
        name: 'Almacén',
        type: 'ALMACEN',
        parentId: 'sede-1',
        active: true,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
    ],
    extinguisherTypes: [],
    externalParties: [
      {
        id: 'party-1',
        code: 'PRV-000001',
        name: 'Proveedor',
        partyType: 'PROVEEDOR_MANTENIMIENTO',
        active: true,
      },
    ],
    extinguishers: [
      {
        id: 'ext-1',
        assetCode: 'EXT-000001',
        serialNumber: 'SN-1',
        type: {
          id: 'type-1',
          code: 'PQS',
          name: 'Polvo químico seco',
          agent: 'PQS',
          nominalCapacity: '6.00',
          capacityUnit: 'KG',
        },
        brand: 'Marca',
        model: 'Modelo',
        capacityValue: '6.00',
        capacityUnit: 'KG',
        logisticsStatus: 'ASIGNADO',
        technicalCondition: 'OPERATIVO',
        placementType: 'INTERNAL',
        currentLocation: {
          id: 'area-1',
          code: 'UBI-000002',
          name: 'Almacén',
          type: 'ALMACEN',
          parentId: 'sede-1',
        },
        currentExternalParty: null,
        currentSince: '2026-12-04T14:00:00.000Z',
        retiredAt: null,
        rowVersion: 3,
        updatedAt: '2026-12-04T15:00:00.000Z',
      },
    ],
  };
}

describe('offline-scope.mapper', () => {
  it('convierte la ficha resumida en detalle usable por los formularios', () => {
    const detail = scopeDetail(scope(), 'ext-1');

    expect(detail).toEqual(
      expect.objectContaining({
        id: 'ext-1',
        assetCode: 'EXT-000001',
        rowVersion: 3,
        logisticsStatus: 'ASIGNADO',
        technicalCondition: 'OPERATIVO',
        placementType: 'INTERNAL',
        currentLocation: expect.objectContaining({ id: 'area-1' }),
        dueDates: [],
        movementCount: 0,
        lastInspection: null,
        openMaintenanceOrder: null,
      }),
    );
    expect(detail?.manufactureDate).toBeNull();
    expect(detail?.notes).toBeNull();
  });

  it('devuelve null si la ficha no está en la copia local', () => {
    expect(scopeDetail(scope(), 'ext-otro')).toBeNull();
  });

  it('reconstruye el árbol de ubicaciones con padres e hijos', () => {
    const tree = buildLocationTree(scope().locations);

    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe('sede-1');
    expect(tree[0].children.map((child) => child.id)).toEqual(['area-1']);
    expect(tree[0].address).toBeNull();
  });

  it('expone contrapartes y permisos de la copia local', () => {
    const current = scope();

    expect(scopeParties(current)).toEqual([
      {
        id: 'party-1',
        code: 'PRV-000001',
        name: 'Proveedor',
        partyType: 'PROVEEDOR_MANTENIMIENTO',
        active: true,
      },
    ]);
    expect(scopeHasPermission(current, 'movements.create')).toBe(true);
    expect(scopeHasPermission(current, 'maintenance.manage')).toBe(false);
  });
});
