import type { TranslationKey } from '../../core/i18n/es-PE';
import type { StatusTone } from '../../shared/components/status-chip/status-chip';
import type {
  ExtinguisherDetail,
  InspectionResult,
  ListMeta,
} from '../extinguishers/extinguisher.models';

/** Resultados admitidos por el contrato del backend. */
export const INSPECTION_RESULTS = [
  'APROBADO',
  'APROBADO_CON_OBSERVACIONES',
  'RECHAZADO',
] as const;

export function isInspectionResult(value: string): value is InspectionResult {
  return (INSPECTION_RESULTS as readonly string[]).includes(value);
}

export const INSPECTION_SORTS = [
  '-inspectedAt',
  'inspectedAt',
  '-createdAt',
  'createdAt',
] as const;

export type InspectionSort = (typeof INSPECTION_SORTS)[number];

export function isInspectionSort(value: string): value is InspectionSort {
  return (INSPECTION_SORTS as readonly string[]).includes(value);
}

export const INSPECTION_SORT_LABEL_KEYS: Record<InspectionSort, TranslationKey> =
  {
    '-inspectedAt': 'inspections.sort.inspectedAtDesc',
    inspectedAt: 'inspections.sort.inspectedAtAsc',
    '-createdAt': 'inspections.sort.createdAtDesc',
    createdAt: 'inspections.sort.createdAtAsc',
  };

export const INSPECTION_RESULT_LABEL_KEYS: Record<
  InspectionResult,
  TranslationKey
> = {
  APROBADO: 'extinguisher.inspectionResult.APROBADO',
  APROBADO_CON_OBSERVACIONES:
    'extinguisher.inspectionResult.APROBADO_CON_OBSERVACIONES',
  RECHAZADO: 'extinguisher.inspectionResult.RECHAZADO',
};

export function inspectionResultTone(result: InspectionResult): StatusTone {
  switch (result) {
    case 'APROBADO':
      return 'success';
    case 'APROBADO_CON_OBSERVACIONES':
      return 'warning';
    case 'RECHAZADO':
      return 'danger';
  }
}

/** Objeto libre de verificación; el backend lo limita a 20 KB. */
export type InspectionChecklist = Record<string, unknown>;

export interface InspectionView {
  id: string;
  extinguisher: { id: string; assetCode: string };
  inspectedAt: string;
  inspectedOn: string;
  inspectorName: string;
  inspectorUser: { id: string; fullName: string } | null;
  result: InspectionResult;
  checklist: InspectionChecklist | null;
  nextDueDate: string | null;
  notes: string | null;
  documentRef: string | null;
  correctsId: string | null;
  correctionId: string | null;
  createdBy: { id: string; fullName: string } | null;
  createdAt: string;
}

export interface InspectionOperationResponse {
  inspection: InspectionView;
  extinguisher: ExtinguisherDetail;
}

export interface InspectionListResponse {
  data: InspectionView[];
  meta: ListMeta;
}

export interface InspectionFilters {
  assetCode: string;
  result: InspectionResult | '';
  inspectedFrom: string;
  inspectedTo: string;
  sort: InspectionSort;
  page: number;
}

export function defaultInspectionFilters(): InspectionFilters {
  return {
    assetCode: '',
    result: '',
    inspectedFrom: '',
    inspectedTo: '',
    sort: '-inspectedAt',
    page: 1,
  };
}

export interface CreateInspectionPayload {
  inspectedAt: string;
  inspectorName: string;
  result: InspectionResult;
  checklist?: InspectionChecklist;
  nextDueDate?: string;
  notes?: string;
  documentRef?: string;
}

export interface CorrectInspectionPayload extends CreateInspectionPayload {
  /** Motivo de la corrección; el servidor lo conserva en auditoría. */
  reason: string;
}

/** Clave ordenada de un checklist para mostrarlo de forma estable. */
export function checklistEntries(
  checklist: InspectionChecklist | null,
): { label: string; value: string }[] {
  if (checklist === null) {
    return [];
  }
  return Object.entries(checklist)
    .map(([label, value]) => ({
      label,
      value:
        typeof value === 'string'
          ? value
          : value === null || value === undefined
            ? ''
            : JSON.stringify(value),
    }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'));
}
