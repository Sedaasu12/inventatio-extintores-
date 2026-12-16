import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import { MovementsApi } from '../movements.api';
import {
  MOVEMENT_TYPE_LABEL_KEYS,
  Movement,
  MovementBatch,
  MovementEndpoint,
  MovementType,
} from '../movements.models';

/**
 * Detalle de una cabecera de lote con sus movimientos enlazados. La cabecera es
 * inmutable: no se edita ni se anula; la corrección se hace con un ajuste
 * justificado sobre el movimiento correspondiente.
 */
@Component({
  selector: 'app-movement-batch-detail-page',
  imports: [RouterLink, TPipe, AppDatePipe, DataTableComponent],
  templateUrl: './movement-batch-detail-page.html',
  styleUrl: './movement-batch-detail-page.scss',
})
export class MovementBatchDetailPage {
  private readonly api = inject(MovementsApi);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);

  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly batch = signal<MovementBatch | null>(null);
  readonly movements = signal<Movement[]>([]);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'asset',
      header: this.i18n.translate('movementBatch.detail.columns.asset'),
    },
    {
      key: 'sequence',
      header: this.i18n.translate('movementBatch.detail.columns.sequence'),
    },
    {
      key: 'origin',
      header: this.i18n.translate('movementBatch.detail.columns.origin'),
    },
    {
      key: 'destination',
      header: this.i18n.translate(
        'movementBatch.detail.columns.destination',
      ),
    },
  ]);

  readonly tableCaption = computed(() =>
    this.i18n.translate('movementBatch.detail.movementsCaption', {
      code: this.batch()?.code ?? '',
    }),
  );

  constructor() {
    this.load();
  }

  retry(): void {
    this.load();
  }

  typeKey(type: MovementType): TranslationKey {
    return MOVEMENT_TYPE_LABEL_KEYS[type];
  }

  endpointLabel(endpoint: MovementEndpoint): string {
    return endpoint.label ?? '—';
  }

  openMovementLabel(movement: Movement): string {
    return this.i18n.translate('movementBatch.detail.openMovement', {
      assetCode: movement.extinguisher.assetCode,
    });
  }

  private load(): void {
    if (this.id === '') {
      this.loading.set(false);
      this.errorMessage.set(this.i18n.translate('errors.codes.NOT_FOUND'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.getBatch(this.id).subscribe({
      next: (response) => {
        this.batch.set(response.batch);
        this.movements.set(response.movements);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.batch.set(null);
        this.movements.set([]);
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
