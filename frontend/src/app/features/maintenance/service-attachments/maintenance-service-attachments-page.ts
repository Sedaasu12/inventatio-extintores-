import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import { AttachmentPanelComponent } from '../../../shared/components/attachment-panel/attachment-panel';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderDetail,
  MaintenanceService,
  MaintenanceServiceResult,
  MaintenanceServiceType,
  SERVICE_RESULT_LABEL_KEYS,
  SERVICE_TYPE_LABEL_KEYS,
  serviceResultTone,
} from '../maintenance.models';

/**
 * Página de adjuntos de un servicio concreto. Verifica que el servicio
 * pertenezca a la orden de la URL antes de mostrar el panel; el backend vuelve
 * a comprobar la existencia y el permiso en cada operación.
 */
@Component({
  selector: 'app-maintenance-service-attachments-page',
  imports: [
    RouterLink,
    TPipe,
    AppDatePipe,
    StatusChipComponent,
    AttachmentPanelComponent,
  ],
  templateUrl: './maintenance-service-attachments-page.html',
  styleUrl: './maintenance-service-attachments-page.scss',
})
export class MaintenanceServiceAttachmentsPage {
  private readonly api = inject(MaintenanceApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly route = inject(ActivatedRoute);

  readonly orderId = this.route.snapshot.paramMap.get('id') ?? '';
  readonly serviceId = this.route.snapshot.paramMap.get('serviceId') ?? '';

  readonly order = signal<MaintenanceOrderDetail | null>(null);
  readonly service = signal<MaintenanceService | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);

  readonly canManage = computed(() => this.permissions.has('maintenance.manage'));

  constructor() {
    this.load();
  }

  retry(): void {
    this.load();
  }

  serviceTypeKey(type: MaintenanceServiceType): TranslationKey {
    return SERVICE_TYPE_LABEL_KEYS[type];
  }

  serviceResultKey(result: MaintenanceServiceResult): TranslationKey {
    return SERVICE_RESULT_LABEL_KEYS[result];
  }

  serviceResultTone(result: MaintenanceServiceResult): StatusTone {
    return serviceResultTone(result);
  }

  private load(): void {
    if (this.orderId === '' || this.serviceId === '') {
      this.loading.set(false);
      this.errorMessage.set(
        this.i18n.translate('maintenance.attachments.invalid'),
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.orderId).subscribe({
      next: (order) => {
        const service =
          order.services.find((row) => row.id === this.serviceId) ?? null;
        this.order.set(order);
        this.service.set(service);
        this.loading.set(false);
        if (service === null) {
          this.errorMessage.set(
            this.i18n.translate('maintenance.attachments.invalid'),
          );
        }
      },
      error: (error: unknown) => {
        this.order.set(null);
        this.service.set(null);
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
