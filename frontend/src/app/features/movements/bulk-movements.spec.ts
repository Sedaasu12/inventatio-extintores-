import {
  ExtinguisherDetail,
  LocationNode,
} from '../extinguishers/extinguisher.models';
import {
  availableBulkTypes,
  bulkDestinationGroups,
  bulkTypeAvailability,
} from './bulk-movements';

function location(
  id: string,
  code: string,
  name: string,
  type: LocationNode['type'],
  children: LocationNode[] = [],
): LocationNode {
  return {
    id,
    code,
    name,
    type,
    parentId: type === 'SEDE' ? null : 'sede-1',
    address: null,
    active: true,
    children,
  };
}

const WAREHOUSE_A = location('wh-a', 'UBI-000002', 'Almacén A', 'ALMACEN');
const WAREHOUSE_B = location('wh-b', 'UBI-000004', 'Almacén B', 'ALMACEN');
const AREA_A = location('area-a', 'UBI-000003', 'Área A', 'AREA');
const AREA_B = location('area-b', 'UBI-000005', 'Área B', 'AREA');
const SEDE = location('sede-1', 'UBI-000001', 'Sede Central', 'SEDE', [
  WAREHOUSE_A,
  AREA_A,
  WAREHOUSE_B,
  AREA_B,
]);

function asset(
  id: string,
  assetCode: string,
  status: ExtinguisherDetail['logisticsStatus'],
  currentLocation: LocationNode,
  condition: ExtinguisherDetail['technicalCondition'] = 'OPERATIVO',
): ExtinguisherDetail {
  return {
    id,
    assetCode,
    serialNumber: null,
    type: {
      id: 'type-1',
      code: 'PQS-6',
      name: 'Polvo químico seco 6 kg',
      agent: 'PQS',
      nominalCapacity: '6.00',
      capacityUnit: 'KG',
      usefulLifeYears: 10,
    },
    brand: null,
    model: null,
    capacityValue: '6.00',
    capacityUnit: 'KG',
    manufactureDate: null,
    acquiredAt: null,
    commissionedAt: null,
    manufacturerExpiryDate: null,
    logisticsStatus: status,
    technicalCondition: condition,
    placementType: 'INTERNAL',
    currentLocation,
    currentExternalParty: null,
    currentSince: '2026-11-01T12:00:00.000Z',
    retiredAt: null,
    notes: null,
    rowVersion: 1,
    createdAt: '2026-11-01T12:00:00.000Z',
    updatedAt: '2026-11-02T12:00:00.000Z',
    dueDates: [],
    movementCount: 1,
    lastInspection: null,
    openMaintenanceOrder: null,
  };
}

describe('bulk-movements', () => {
  it('ofrece salida y traslado cuando todos están en almacén', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'EN_ALMACEN', WAREHOUSE_B),
    ];

    expect(availableBulkTypes(items)).toEqual(['SALIDA', 'TRASLADO']);
    expect(bulkTypeAvailability('SALIDA', items)).toEqual({
      available: true,
      reasonKey: null,
      blockedAssetCode: null,
    });
  });

  it('rechaza el traslado si los orígenes son de distinto tipo', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'ASIGNADO', AREA_A),
    ];

    expect(availableBulkTypes(items)).toEqual([]);
    expect(bulkTypeAvailability('TRASLADO', items)).toEqual({
      available: false,
      reasonKey: 'bulkMovements.unavailable.mixedOrigins',
      blockedAssetCode: null,
    });
  });

  it('identifica el activo que bloquea el tipo', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'DADO_DE_BAJA', WAREHOUSE_B),
    ];

    expect(bulkTypeAvailability('SALIDA', items)).toEqual({
      available: false,
      reasonKey: 'movement.unavailable.retired',
      blockedAssetCode: 'EXT-000002',
    });
  });

  it('no ofrece salida a un no operativo pero sí traslado a almacén', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A, 'NO_OPERATIVO'),
    ];

    expect(availableBulkTypes(items)).toEqual(['TRASLADO']);
  });

  it('deriva las áreas como destino de la salida y excluye los orígenes', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'EN_ALMACEN', WAREHOUSE_B),
    ];

    const groups = bulkDestinationGroups('SALIDA', items, [SEDE]);
    expect(groups).toHaveLength(1);
    expect(groups[0].options.map((option) => option.id)).toEqual([
      'area-a',
      'area-b',
    ]);
  });

  it('deriva almacenes para el traslado y excluye los orígenes elegidos', () => {
    const items = [
      asset('a', 'EXT-000001', 'EN_ALMACEN', WAREHOUSE_A),
      asset('b', 'EXT-000002', 'EN_ALMACEN', WAREHOUSE_B),
    ];

    const groups = bulkDestinationGroups('TRASLADO', items.slice(0, 1), [
      SEDE,
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].options.map((option) => option.id)).toEqual(['wh-b']);

    expect(bulkDestinationGroups('TRASLADO', items, [SEDE])).toEqual([]);
  });

  it('deriva almacenes para el retorno desde áreas', () => {
    const items = [asset('a', 'EXT-000001', 'ASIGNADO', AREA_A)];

    const groups = bulkDestinationGroups('RETORNO_ALMACEN', items, [SEDE]);
    expect(groups[0].options.map((option) => option.id)).toEqual([
      'wh-a',
      'wh-b',
    ]);
  });
});
