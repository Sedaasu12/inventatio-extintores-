import type { TranslationKey } from '../../../core/i18n/es-PE';
import type {
  CapacityUnit,
  ListMeta,
} from '../../extinguishers/extinguisher.models';

/** Tamaño de página de los catálogos administrativos. */
export const CATALOG_PAGE_SIZE = 20;

export const CAPACITY_UNITS: readonly CapacityUnit[] = ['KG', 'L', 'LB'];

export const CAPACITY_UNIT_LABEL_KEYS: Record<CapacityUnit, TranslationKey> = {
  KG: 'extinguisher.capacityUnit.KG',
  L: 'extinguisher.capacityUnit.L',
  LB: 'extinguisher.capacityUnit.LB',
};

export const EXTERNAL_PARTY_TYPES = [
  'PROVEEDOR_MANTENIMIENTO',
  'TALLER',
  'PROVEEDOR',
  'OTRO',
] as const;

export type ExternalPartyType = (typeof EXTERNAL_PARTY_TYPES)[number];

export const EXTERNAL_PARTY_TYPE_LABEL_KEYS: Record<
  ExternalPartyType,
  TranslationKey
> = {
  PROVEEDOR_MANTENIMIENTO: 'externalPartyType.PROVEEDOR_MANTENIMIENTO',
  TALLER: 'externalPartyType.TALLER',
  PROVEEDOR: 'externalPartyType.PROVEEDOR',
  OTRO: 'externalPartyType.OTRO',
};

export type CatalogActiveFilter = 'all' | 'true' | 'false';

export interface ExtinguisherTypeView {
  id: string;
  code: string;
  name: string;
  agent: string;
  nominalCapacity: string;
  capacityUnit: CapacityUnit;
  usefulLifeYears: number | null;
  description: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  extinguisherCount: number;
}

export interface ExtinguisherTypeListResponse {
  data: ExtinguisherTypeView[];
  meta: ListMeta;
}

export interface ExtinguisherTypeFilters {
  search: string;
  active: CatalogActiveFilter;
  page: number;
}

export interface CreateExtinguisherTypePayload {
  code: string;
  name: string;
  agent: string;
  nominalCapacity: number;
  capacityUnit: CapacityUnit;
  usefulLifeYears?: number | null;
  description?: string | null;
}

/** El código es inmutable: el servidor no lo acepta en la edición. */
export interface UpdateExtinguisherTypePayload {
  name?: string;
  agent?: string;
  nominalCapacity?: number;
  capacityUnit?: CapacityUnit;
  usefulLifeYears?: number | null;
  description?: string | null;
  active?: boolean;
}

export interface ExternalPartyView {
  id: string;
  code: string;
  name: string;
  partyType: ExternalPartyType;
  taxId: string | null;
  contactName: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  notes: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
  extinguisherCount: number;
  maintenanceOrderCount: number;
}

export interface ExternalPartyListResponse {
  data: ExternalPartyView[];
  meta: ListMeta;
}

export interface ExternalPartyFilters {
  search: string;
  active: CatalogActiveFilter;
  partyType: ExternalPartyType | '';
  page: number;
}

export interface CreateExternalPartyPayload {
  code: string;
  name: string;
  partyType: ExternalPartyType;
  taxId?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
}

/** El código es inmutable: el servidor no lo acepta en la edición. */
export interface UpdateExternalPartyPayload {
  name?: string;
  partyType?: ExternalPartyType;
  taxId?: string | null;
  contactName?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  notes?: string | null;
  active?: boolean;
}

export function defaultTypeFilters(): ExtinguisherTypeFilters {
  return { search: '', active: 'all', page: 1 };
}

export function defaultPartyFilters(): ExternalPartyFilters {
  return { search: '', active: 'all', partyType: '', page: 1 };
}

export function isCatalogActiveFilter(
  value: string,
): value is CatalogActiveFilter {
  return value === 'all' || value === 'true' || value === 'false';
}

export function isCapacityUnit(value: string): value is CapacityUnit {
  return (CAPACITY_UNITS as readonly string[]).includes(value);
}

export function isExternalPartyType(
  value: string,
): value is ExternalPartyType {
  return (EXTERNAL_PARTY_TYPES as readonly string[]).includes(value);
}
