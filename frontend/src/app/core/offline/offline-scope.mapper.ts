import {
  CapacityUnit,
  ExtinguisherDetail,
  LocationNode,
  LocationType,
  LogisticsStatus,
  PlacementType,
  TechnicalCondition,
} from '../../features/extinguishers/extinguisher.models';
import { ExternalPartyOption } from '../../features/movements/movements.models';
import {
  ScopeExtinguisherView,
  ScopeLocationView,
  SyncScopeView,
} from './sync.models';

/**
 * Traduce la copia local del alcance a los modelos de lectura de los
 * formularios. Los campos que el alcance no incluye (historial, notas y fechas
 * de fabricación) quedan vacíos o nulos: el servidor sigue siendo la fuente de
 * verdad al confirmar el borrador.
 */
export function scopeDetail(
  scope: SyncScopeView,
  extinguisherId: string,
): ExtinguisherDetail | null {
  const item = scope.extinguishers.find(
    (candidate) => candidate.id === extinguisherId,
  );
  if (item === undefined) {
    return null;
  }
  return toDetail(item);
}

export function toDetail(item: ScopeExtinguisherView): ExtinguisherDetail {
  return {
    id: item.id,
    assetCode: item.assetCode,
    serialNumber: item.serialNumber,
    type: {
      id: item.type.id,
      code: item.type.code,
      name: item.type.name,
      agent: item.type.agent,
      nominalCapacity: item.type.nominalCapacity,
      capacityUnit: item.type.capacityUnit as CapacityUnit,
      usefulLifeYears: null,
    },
    brand: item.brand,
    model: item.model,
    capacityValue: item.capacityValue,
    capacityUnit: item.capacityUnit as CapacityUnit,
    manufactureDate: null,
    acquiredAt: null,
    commissionedAt: null,
    manufacturerExpiryDate: null,
    logisticsStatus: item.logisticsStatus as LogisticsStatus,
    technicalCondition: item.technicalCondition as TechnicalCondition,
    placementType: item.placementType as PlacementType,
    currentLocation:
      item.currentLocation === null
        ? null
        : {
            id: item.currentLocation.id,
            code: item.currentLocation.code,
            name: item.currentLocation.name,
            type: item.currentLocation.type as LocationType,
            parentId: item.currentLocation.parentId,
          },
    currentExternalParty: item.currentExternalParty,
    currentSince: item.currentSince,
    retiredAt: item.retiredAt,
    notes: null,
    rowVersion: item.rowVersion,
    createdAt: item.currentSince ?? item.updatedAt,
    updatedAt: item.updatedAt,
    dueDates: [],
    movementCount: 0,
    lastInspection: null,
    openMaintenanceOrder: null,
  };
}

/** Reconstruye el árbol de ubicaciones que consumen los formularios. */
export function buildLocationTree(
  locations: readonly ScopeLocationView[],
): LocationNode[] {
  const nodes = new Map<string, LocationNode>();
  for (const location of locations) {
    nodes.set(location.id, {
      id: location.id,
      code: location.code,
      name: location.name,
      type: location.type as LocationType,
      parentId: location.parentId,
      address: null,
      active: location.active,
      children: [],
    });
  }

  const roots: LocationNode[] = [];
  for (const location of locations) {
    const node = nodes.get(location.id);
    if (node === undefined) {
      continue;
    }
    const parent =
      location.parentId === null ? undefined : nodes.get(location.parentId);
    if (parent === undefined) {
      roots.push(node);
    } else {
      parent.children.push(node);
    }
  }
  return roots;
}

export function scopeParties(scope: SyncScopeView): ExternalPartyOption[] {
  return scope.externalParties.map((party) => ({
    id: party.id,
    code: party.code,
    name: party.name,
    partyType: party.partyType,
    active: party.active,
  }));
}

export function scopeHasPermission(
  scope: SyncScopeView,
  permission: string,
): boolean {
  return scope.user.permissions.includes(permission);
}
