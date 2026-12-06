/**
 * Contratos de la API de sincronización (fase 11).
 *
 * Las fechas viajan como ISO 8601 con zona; la vista las formatea con los
 * pipes de la aplicación. El QR y los borradores solo usan el código estable
 * del activo y `clientUuid`.
 */
export interface SyncWindowView {
  windowDays: number;
  anchorAt: string;
  expiresAt: string;
  remainingMs: number;
  withinWindow: boolean;
}

export interface SyncDeviceView {
  id: string;
  code: string;
  label: string;
  active: boolean;
  lastSyncAt: string | null;
  createdAt: string;
  updatedAt: string;
  syncWindow: SyncWindowView;
  assignedUser?: {
    id: string;
    fullName: string;
    email: string;
  };
}

export interface SyncStatusView {
  serverTime: string;
  device: SyncDeviceView;
  syncWindow: SyncWindowView;
  canSync: boolean;
}

export interface ScopeUserView {
  id: string;
  email: string;
  fullName: string;
  roles: string[];
  permissions: string[];
}

export interface ScopeLocationView {
  id: string;
  code: string;
  name: string;
  type: 'SEDE' | 'ALMACEN' | 'AREA' | 'TALLER';
  parentId: string | null;
  active: boolean;
  updatedAt: string;
}

export interface ScopeExtinguisherTypeView {
  id: string;
  code: string;
  name: string;
  agent: string;
  nominalCapacity: string;
  capacityUnit: string;
  usefulLifeYears: number | null;
  active: boolean;
}

export interface ScopeExternalPartyView {
  id: string;
  code: string;
  name: string;
  partyType: string;
  active: boolean;
}

export interface ScopeExtinguisherView {
  id: string;
  assetCode: string;
  serialNumber: string | null;
  type: {
    id: string;
    code: string;
    name: string;
    agent: string;
    nominalCapacity: string;
    capacityUnit: string;
  };
  brand: string | null;
  model: string | null;
  capacityValue: string;
  capacityUnit: string;
  logisticsStatus: string;
  technicalCondition: string;
  placementType: string;
  currentLocation: {
    id: string;
    code: string;
    name: string;
    type: string;
    parentId: string | null;
  } | null;
  currentExternalParty: {
    id: string;
    code: string;
    name: string;
  } | null;
  currentSince: string | null;
  retiredAt: string | null;
  rowVersion: number;
  updatedAt: string;
}

export interface SyncScopeView {
  serverTime: string;
  user: ScopeUserView;
  device: SyncDeviceView;
  syncWindow: SyncWindowView;
  locations: ScopeLocationView[];
  extinguisherTypes: ScopeExtinguisherTypeView[];
  externalParties: ScopeExternalPartyView[];
  extinguishers: ScopeExtinguisherView[];
}

export type SyncDraftKind =
  | 'MOVEMENT'
  | 'INSPECTION'
  | 'MAINTENANCE_SEND'
  | 'MAINTENANCE_RETURN';

export interface SyncDraft {
  clientUuid: string;
  kind: SyncDraftKind;
  extinguisherId?: string;
  orderId?: string;
  clientClockAt?: string;
  payload: Record<string, unknown>;
}

export type SyncDraftResultStatus = 'CONFIRMED' | 'REJECTED' | 'DUPLICATE';

export interface SyncDraftResult {
  clientUuid: string;
  status: SyncDraftResultStatus;
  code?: string;
  message?: string;
  resourceType?: 'MOVEMENT' | 'INSPECTION' | 'MAINTENANCE_ORDER';
  resourceId?: string;
}

export interface SubmitDraftsResponse {
  serverTime: string;
  device: SyncDeviceView;
  syncWindow: SyncWindowView;
  results: SyncDraftResult[];
  summary: {
    confirmed: number;
    rejected: number;
    duplicate: number;
  };
}

/** Estados locales de la cola; no alteran el servidor hasta confirmarse. */
export type StoredDraftStatus = 'PENDING' | 'SYNCING' | 'CONFLICT';

export interface StoredDraft {
  clientUuid: string;
  userId: string;
  deviceId: string;
  kind: SyncDraftKind;
  status: StoredDraftStatus;
  createdAt: string;
  updatedAt: string;
  draft: SyncDraft;
  conflictCode?: string;
  conflictMessage?: string;
  resourceType?: SyncDraftResult['resourceType'];
  resourceId?: string;
}

export function isWindowOpen(
  window: SyncWindowView | null | undefined,
  now: Date = new Date(),
): boolean {
  if (window === null || window === undefined) {
    return false;
  }
  return (
    window.withinWindow && new Date(window.expiresAt).getTime() >= now.getTime()
  );
}
