import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AttachmentPanelComponent } from '../../../shared/components/attachment-panel/attachment-panel';
import { MovementsApi } from '../movements.api';
import {
  MOVEMENT_TYPE_LABEL_KEYS,
  Movement,
  MovementEndpoint,
  MovementType,
} from '../movements.models';
import { ENTRY_SOURCE_LABEL_KEYS, EntrySource } from '../../extinguishers/extinguisher.models';

/**
 * Detalle inmutable de un movimiento. No permite editar ni borrar: una
 * corrección se registra con un ajuste que referencia este movimiento.
 */
@Component({
  selector: 'app-movement-detail-page',
  imports: [RouterLink, TPipe, AppDatePipe, AttachmentPanelComponent],
  templateUrl: './movement-detail-page.html',
  styleUrl: './movement-detail-page.scss',
})
export class MovementDetailPage {
  private readonly api = inject(MovementsApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly movement = signal<Movement | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly canManageAttachments = computed(() =>
    this.permissions.has('movements.create'),
  );

  constructor() {
    if (this.route.snapshot.queryParamMap.get('created') === 'true') {
      this.successMessage.set(
        this.i18n.translate('movement.detail.created'),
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

  typeKey(type: MovementType): TranslationKey {
    return MOVEMENT_TYPE_LABEL_KEYS[type];
  }

  captureModeKey(mode: Movement['captureMode']): TranslationKey {
    return mode === 'ONLINE'
      ? 'movement.captureMode.ONLINE'
      : 'movement.captureMode.OFFLINE';
  }

  entrySourceKey(source: EntrySource): TranslationKey {
    return ENTRY_SOURCE_LABEL_KEYS[source];
  }

  endpointLabel(endpoint: MovementEndpoint): string {
    return endpoint.label ?? '—';
  }

  private load(): void {
    if (this.id === '') {
      this.loading.set(false);
      this.errorMessage.set(this.i18n.translate('errors.codes.NOT_FOUND'));
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.id).subscribe({
      next: (movement) => {
        this.movement.set(movement);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.movement.set(null);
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
