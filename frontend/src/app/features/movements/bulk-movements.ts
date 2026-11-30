import { TranslationKey } from '../../core/i18n/es-PE';
import {
  ExtinguisherDetail,
  LocationNode,
} from '../extinguishers/extinguisher.models';
import {
  OPERATIONAL_MOVEMENT_TYPES,
  OperationalMovementType,
  destinationLocationType,
  movementAvailability,
} from './movements.models';

/** Disponibilidad de un tipo para toda la selección. */
export interface BulkTypeAvailability {
  available: boolean;
  reasonKey: TranslationKey | null;
  /** Primer activo que impide el movimiento, si aplica. */
  blockedAssetCode: string | null;
}

export interface BulkDestinationGroup {
  sede: LocationNode;
  options: LocationNode[];
}

/**
 * Un tipo solo se ofrece si todos los activos lo admiten. En el traslado,
 * además, todos deben estar en el mismo tipo de ubicación porque el destino
 * debe ser del mismo tipo que el origen de cada uno.
 */
export function bulkTypeAvailability(
  type: OperationalMovementType,
  items: readonly ExtinguisherDetail[],
): BulkTypeAvailability {
  if (items.length === 0) {
    return {
      available: false,
      reasonKey: 'bulkMovements.unavailable.empty',
      blockedAssetCode: null,
    };
  }

  for (const item of items) {
    const state = movementAvailability(type, item);
    if (!state.available) {
      return {
        available: false,
        reasonKey: state.reasonKey,
        blockedAssetCode: item.assetCode,
      };
    }
  }

  if (type === 'TRASLADO') {
    const originTypes = new Set(
      items.map((item) => item.currentLocation?.type ?? null),
    );
    if (originTypes.size > 1) {
      return {
        available: false,
        reasonKey: 'bulkMovements.unavailable.mixedOrigins',
        blockedAssetCode: null,
      };
    }
  }

  return { available: true, reasonKey: null, blockedAssetCode: null };
}

export function availableBulkTypes(
  items: readonly ExtinguisherDetail[],
): OperationalMovementType[] {
  return OPERATIONAL_MOVEMENT_TYPES.filter(
    (type) => bulkTypeAvailability(type, items).available,
  );
}

/**
 * Destinos posibles: ubicaciones del tipo que exige el movimiento y distintas
 * de la ubicación actual de todos los activos seleccionados.
 */
export function bulkDestinationGroups(
  type: OperationalMovementType,
  items: readonly ExtinguisherDetail[],
  locations: readonly LocationNode[],
): BulkDestinationGroup[] {
  if (items.length === 0) {
    return [];
  }
  const targetType = destinationLocationType(
    type,
    items[0].currentLocation?.type ?? null,
  );
  if (targetType === null) {
    return [];
  }

  const origins = new Set(
    items
      .map((item) => item.currentLocation?.id)
      .filter((value): value is string => typeof value === 'string'),
  );

  return locations
    .map((sede) => ({
      sede,
      options: sede.children.filter(
        (option) => option.type === targetType && !origins.has(option.id),
      ),
    }))
    .filter((group) => group.options.length > 0);
}
