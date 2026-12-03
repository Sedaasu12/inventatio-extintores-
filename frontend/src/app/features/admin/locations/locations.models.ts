import type {
  ListMeta,
  LocationType,
} from '../../extinguishers/extinguisher.models';

/** Tamaño de página del listado administrativo de ubicaciones. */
export const LOCATION_PAGE_SIZE = 20;

export const LOCATION_TYPES: readonly LocationType[] = [
  'SEDE',
  'ALMACEN',
  'AREA',
  'TALLER',
];

export type LocationActiveFilter = 'all' | 'true' | 'false';

export interface LocationParent {
  id: string;
  code: string;
  name: string;
  type: LocationType;
}

export interface LocationCounts {
  children: number;
  extinguishers: number;
}

export interface LocationView {
  id: string;
  code: string;
  name: string;
  type: LocationType;
  parentId: string | null;
  address: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  parent: LocationParent | null;
  counts: LocationCounts;
}

/** Hijo tal como lo devuelve el árbol o el detalle de una sede. */
export interface LocationChild {
  id: string;
  code: string;
  name: string;
  type: LocationType;
  parentId: string | null;
  address: string | null;
  active: boolean;
}

export interface LocationDetail extends LocationView {
  children: LocationChild[];
}

export interface LocationTreeItem extends LocationView {
  children: LocationChild[];
}

export interface LocationTreeResponse {
  data: LocationTreeItem[];
}

export interface LocationListResponse {
  data: LocationView[];
  meta: ListMeta;
}

export interface LocationFilters {
  search: string;
  type: LocationType | '';
  active: LocationActiveFilter;
  page: number;
}

export interface CreateLocationPayload {
  name: string;
  type: LocationType;
  parentId?: string | null;
  address?: string | null;
}

/**
 * El tipo nunca se actualiza y el padre solo se envía si aún no hay historial;
 * el servidor es quien valida esa restricción.
 */
export interface UpdateLocationPayload {
  name?: string;
  address?: string | null;
  parentId?: string | null;
}

export function defaultLocationFilters(): LocationFilters {
  return { search: '', type: '', active: 'all', page: 1 };
}

export function isLocationType(value: string): value is LocationType {
  return (LOCATION_TYPES as readonly string[]).includes(value);
}

export function isLocationActiveFilter(
  value: string,
): value is LocationActiveFilter {
  return value === 'all' || value === 'true' || value === 'false';
}

/** Un padre solo puede ser una sede activa (jerarquía de dos niveles). */
export function parentOptions(
  locations: readonly LocationTreeItem[],
): LocationParent[] {
  return locations.map((location) => ({
    id: location.id,
    code: location.code,
    name: location.name,
    type: location.type,
  }));
}
