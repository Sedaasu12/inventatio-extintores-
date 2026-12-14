import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { AttachmentPanelComponent } from '../../../shared/components/attachment-panel/attachment-panel';
import {
  InspectionResult,
} from '../../extinguishers/extinguisher.models';
import { InspectionsApi } from '../inspections.api';
import {
  INSPECTION_RESULT_LABEL_KEYS,
  InspectionView,
  checklistEntries,
  inspectionResultTone,
} from '../inspections.models';

/**
 * Detalle inmutable de una inspección. Una corrección se registra como un
 * hecho nuevo enlazado; el registro original se conserva.
 */
@Component({
  selector: 'app-inspection-detail-page',
  imports: [
    RouterLink,
    TPipe,
    AppDatePipe,
    DataTableComponent,
    StatusChipComponent,
    AttachmentPanelComponent,
  ],
  templateUrl: './inspection-detail-page.html',
  styleUrl: './inspection-detail-page.scss',
})
export class InspectionDetailPage {
  private readonly api = inject(InspectionsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly inspection = signal<InspectionView | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly checklist = computed(() =>
    checklistEntries(this.inspection()?.checklist ?? null),
  );

  readonly hasChecklist = computed(() => this.checklist().length > 0);

  readonly checklistColumns = computed<DataTableColumn[]>(() => [
    {
      key: 'label',
      header: this.i18n.translate('inspections.detail.checklistColumns.label'),
    },
    {
      key: 'value',
      header: this.i18n.translate('inspections.detail.checklistColumns.value'),
    },
  ]);

  readonly checklistCaption = computed(() =>
    this.i18n.translate('inspections.detail.checklistCaption'),
  );

  readonly canCorrect = computed(() => {
    const item = this.inspection();
    return (
      this.permissions.has('inspections.create') &&
      item !== null &&
      item.correctsId === null &&
      item.correctionId === null
    );
  });

  readonly canManageAttachments = computed(() =>
    this.permissions.has('inspections.create'),
  );

  readonly correctedByMe = computed(() => {
    const item = this.inspection();
    return item !== null && item.correctsId !== null;
  });

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    if (params.get('created') === 'true') {
      this.successMessage.set(
        this.i18n.translate('inspections.detail.created'),
      );
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });
    } else if (params.get('corrected') === 'true') {
      this.successMessage.set(
        this.i18n.translate('inspections.detail.corrected'),
      );
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: {},
        replaceUrl: true,
      });
    }

    this.load();
  }

  retry(): void {
    this.load();
  }

  resultKey(result: InspectionResult): TranslationKey {
    return INSPECTION_RESULT_LABEL_KEYS[result];
  }

  resultTone(result: InspectionResult): StatusTone {
    return inspectionResultTone(result);
  }

  inspectedBy(inspection: InspectionView): string {
    return inspection.inspectorUser?.fullName ?? inspection.inspectorName;
  }

  createdByName(inspection: InspectionView): string {
    return inspection.createdBy?.fullName ?? '—';
  }

  private load(): void {
    if (this.id === '') {
      this.loading.set(false);
      this.errorMessage.set(this.i18n.translate('inspections.detail.invalid'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.id).subscribe({
      next: (inspection) => {
        this.inspection.set(inspection);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.inspection.set(null);
        this.errorMessage.set(
          error instanceof ApiClientError
            ? this.i18n.translateError(error)
            : this.i18n.translate('errors.generic'),
        );
        this.loading.set(false);
      },
    });
  }
}
