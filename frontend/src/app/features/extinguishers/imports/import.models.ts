import type { TranslationKey } from '../../../core/i18n/es-PE';

/** Formatos aceptados por `POST /extinguishers/imports` (D-24). */
export const IMPORT_FORMATS = ['CSV', 'JSON'] as const;
export type ImportFormat = (typeof IMPORT_FORMATS)[number];

export const IMPORT_FORMAT_LABEL_KEYS: Record<ImportFormat, TranslationKey> = {
  CSV: 'imports.format.csv',
  JSON: 'imports.format.json',
};

export function isImportFormat(value: string): value is ImportFormat {
  return (IMPORT_FORMATS as readonly string[]).includes(value);
}

/** Columnas estables de la plantilla; el mismo nombre sirve a CSV y JSON. */
export const IMPORT_COLUMNS = [
  'serialNumber',
  'typeCode',
  'brand',
  'model',
  'capacityValue',
  'capacityUnit',
  'manufactureDate',
  'acquiredAt',
  'commissionedAt',
  'manufacturerExpiryDate',
  'sedeCode',
  'locationCode',
  'technicalCondition',
  'notes',
] as const;

export const IMPORT_MAX_FILE_BYTES = 5 * 1024 * 1024;

/** Máximo de filas que la página dibuja aunque el reporte traiga más. */
export const IMPORT_VISIBLE_ROWS = 200;

export interface ImportIssue {
  code: string;
  field?: string;
  message: string;
}

export type ImportRowStatus = 'VALID' | 'INVALID';
export type ImportConfirmStatus = 'IMPORTED' | 'REPLAYED' | 'SKIPPED' | 'FAILED';

export interface ImportRowData {
  serialNumber: string | null;
  typeCode: string | null;
  brand: string | null;
  model: string | null;
  capacityValue: number | null;
  capacityUnit: string | null;
  manufactureDate: string | null;
  acquiredAt: string | null;
  commissionedAt: string | null;
  manufacturerExpiryDate: string | null;
  sedeCode: string | null;
  locationCode: string | null;
  technicalCondition: string | null;
  notes: string | null;
}

export interface ImportResolvedRow {
  typeId: string;
  sedeId: string;
  sedeName: string;
  locationId: string;
  locationName: string;
  locationType: 'ALMACEN' | 'AREA';
}

export interface ImportDryRunRow {
  row: number;
  line: number;
  status: ImportRowStatus;
  errors: ImportIssue[];
  warnings: ImportIssue[];
  data: ImportRowData;
  resolved: ImportResolvedRow | null;
}

export interface ImportSerialConflict {
  serialNumber: string;
  rows: number[];
  assetCodes: string[];
}

export interface ImportSummary {
  totalRows: number;
  validRows: number;
  invalidRows: number;
  warningRows: number;
  bySede: ImportSedeSummary[];
  byLocation: ImportLocationSummary[];
  duplicateSerialsInFile: ImportSerialConflict[];
  serialsAlreadyRegistered: ImportSerialConflict[];
}

export interface ImportSedeSummary {
  sedeCode: string;
  sedeName: string | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
}

export interface ImportLocationSummary {
  sedeCode: string;
  sedeName: string | null;
  locationCode: string;
  locationName: string | null;
  locationType: 'ALMACEN' | 'AREA' | null;
  totalRows: number;
  validRows: number;
  invalidRows: number;
}

export interface ImportDryRunReport {
  dryRunToken: string;
  expiresAt: string;
  summary: ImportSummary;
  rows: ImportDryRunRow[];
}

export interface ImportConfirmRow {
  row: number;
  line: number;
  status: ImportConfirmStatus;
  serialNumber: string | null;
  assetCode: string | null;
  extinguisherId: string | null;
  errors: ImportIssue[];
  warnings: ImportIssue[];
}

export interface ImportConfirmSummary {
  totalRows: number;
  importedRows: number;
  replayedRows: number;
  skippedRows: number;
  failedRows: number;
  warningRows: number;
  bySede: ImportSedeSummary[];
  byLocation: ImportLocationSummary[];
}

export interface ImportConfirmReport {
  dryRunId: string;
  summary: ImportConfirmSummary;
  rows: ImportConfirmRow[];
}

/** Datos comunes del dry-run y de la confirmación. */
export interface ImportRequest {
  format: ImportFormat;
  receivedBy: string;
  documentRef: string;
  reason: string;
}

export interface ConfirmImportRequest extends ImportRequest {
  dryRunToken: string;
}

export const IMPORT_ROW_STATUS_LABEL_KEYS: Record<
  ImportRowStatus,
  TranslationKey
> = {
  VALID: 'imports.rowStatus.valid',
  INVALID: 'imports.rowStatus.invalid',
};

export const IMPORT_CONFIRM_STATUS_LABEL_KEYS: Record<
  ImportConfirmStatus,
  TranslationKey
> = {
  IMPORTED: 'imports.confirmStatus.imported',
  REPLAYED: 'imports.confirmStatus.replayed',
  SKIPPED: 'imports.confirmStatus.skipped',
  FAILED: 'imports.confirmStatus.failed',
};

export const IMPORT_LOCATION_TYPE_LABEL_KEYS: Record<
  'ALMACEN' | 'AREA',
  TranslationKey
> = {
  ALMACEN: 'imports.locationType.warehouse',
  AREA: 'imports.locationType.area',
};
