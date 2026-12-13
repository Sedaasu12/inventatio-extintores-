import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ApiClientError } from '../../../core/api/api-error';
import { TranslationKey } from '../../../core/i18n/es-PE';
import { AppDatePipe } from '../../../core/i18n/date.pipe';
import { AppNumberPipe } from '../../../core/i18n/number.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TPipe } from '../../../core/i18n/t.pipe';
import { PermissionService } from '../../../core/permissions/permission.service';
import {
  DataTableColumn,
  DataTableComponent,
} from '../../../shared/components/data-table/data-table';
import type { StatusTone } from '../../../shared/components/status-chip/status-chip';
import { StatusChipComponent } from '../../../shared/components/status-chip/status-chip';
import {
  MAINTENANCE_STATUS_LABEL_KEYS,
  MaintenanceOrderStatus,
} from '../../extinguishers/extinguisher.models';
import { MaintenanceApi } from '../maintenance.api';
import {
  MaintenanceOrderDetail,
  MaintenanceService,
  MaintenanceServiceResult,
  MaintenanceServiceType,
  SERVICE_RESULT_LABEL_KEYS,
  SERVICE_TYPE_LABEL_KEYS,
  isActiveOrder,
  maintenanceDestinationKind,
  maintenanceDestinationLabel,
  maintenanceStatusTone,
  serviceResultTone,
} from '../maintenance.models';

/**
 * Detalle de una orden de mantenimiento con sus servicios. Las acciones de
 * servicio y retorno solo se muestran mientras la orden está activa y el
 * usuario tiene `maintenance.manage`; el backend vuelve a validar el cierre.
 */
@Component({
  selector: 'app-maintenance-detail-page',
  imports: [
    RouterLink,
    TPipe,
    AppDatePipe,
    AppNumberPipe,
    DataTableComponent,
    StatusChipComponent,
  ],
  templateUrl: './maintenance-detail-page.html',
  styleUrl: './maintenance-detail-page.scss',
})
export class MaintenanceDetailPage {
  private readonly api = inject(MaintenanceApi);
  private readonly permissions = inject(PermissionService);
  private readonly i18n = inject(I18nService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  private readonly id = this.route.snapshot.paramMap.get('id') ?? '';

  readonly order = signal<MaintenanceOrderDetail | null>(null);
  readonly loading = signal(true);
  readonly errorMessage = signal<string | null>(null);
  readonly successMessage = signal<string | null>(null);

  readonly canManage = computed(() =>
    this.permissions.has('maintenance.manage'),
  );

  readonly isActive = computed(() => {
    const order = this.order();
    return order !== null && isActiveOrder(order);
  });

  readonly canRegisterService = computed(
    () => this.canManage() && this.isActive(),
  );

  readonly canReturn = computed(
    () =>
      this.canManage() &&
      this.isActive() &&
      (this.order()?.services.length ?? 0) > 0,
  );

  readonly needsService = computed(
    () =>
      this.canManage() &&
      this.isActive() &&
      (this.order()?.services.length ?? 0) === 0,
  );

  readonly columns = computed<DataTableColumn[]>(() => [
    {
      key: 'serviceType',
      header: this.i18n.translate('maintenance.order.serviceColumns.type'),
    },
    {
      key: 'performedAt',
      header: this.i18n.translate('maintenance.order.serviceColumns.performedAt'),
    },
    {
      key: 'result',
      header: this.i18n.translate('maintenance.order.serviceColumns.result'),
    },
    {
      key: 'performedBy',
      header: this.i18n.translate('maintenance.order.serviceColumns.performedBy'),
    },
    {
      key: 'nextDueDate',
      header: this.i18n.translate('maintenance.order.serviceColumns.nextDueDate'),
    },
    {
      key: 'certificate',
      header: this.i18n.translate('maintenance.order.serviceColumns.certificate'),
    },
    {
      key: 'cost',
      header: this.i18n.translate('maintenance.order.serviceColumns.cost'),
    },
    {
      key: 'notes',
      header: this.i18n.translate('maintenance.order.serviceColumns.notes'),
    },
    {
      key: 'actions',
      header: this.i18n.translate('maintenance.order.serviceColumns.actions'),
    },
  ]);

  readonly servicesCaption = computed(() =>
    this.i18n.translate('maintenance.order.servicesCaption'),
  );

  constructor() {
    const params = this.route.snapshot.queryParamMap;
    let successKey: TranslationKey | null = null;
    if (params.get('created') === 'true') {
      successKey = 'maintenance.order.created';
    } else if (params.get('serviceCreated') === 'true') {
      successKey = 'maintenance.order.serviceCreated';
    } else if (params.get('serviceCorrected') === 'true') {
      successKey = 'maintenance.order.serviceCorrected';
    } else if (params.get('returned') === 'true') {
      successKey = 'maintenance.order.returned';
    }

    if (successKey !== null) {
      this.successMessage.set(this.i18n.translate(successKey));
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

  statusKey(status: MaintenanceOrderStatus): TranslationKey {
    return MAINTENANCE_STATUS_LABEL_KEYS[status];
  }

  statusTone(status: MaintenanceOrderStatus): StatusTone {
    return maintenanceStatusTone(status);
  }

  destinationLabel(order: MaintenanceOrderDetail): string {
    return maintenanceDestinationLabel(order);
  }

  destinationKindKey(order: MaintenanceOrderDetail): TranslationKey {
    return maintenanceDestinationKind(order) === 'EXTERNAL'
      ? 'maintenance.destination.external'
      : 'maintenance.destination.internal';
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

  performedByLabel(service: MaintenanceService): string {
    if (service.provider !== null) {
      return `${service.provider.name} (${service.provider.code})`;
    }
    return service.performedByUser?.fullName ?? '—';
  }

  canCorrectService(service: MaintenanceService): boolean {
    return (
      this.canManage() &&
      service.correctsId === null &&
      service.correctionId === null
    );
  }

  certificateLabel(service: MaintenanceService): string {
    if (service.certificateNo === null && service.certificateDate === null) {
      return '—';
    }
    const number = service.certificateNo ?? '—';
    return service.certificateDate === null
      ? number
      : `${number} · ${service.certificateDate}`;
  }

  currencyLabel(currency: string | null): string {
    if (currency === null) {
      return '';
    }
    return currency === 'PEN' ? 'S/' : currency;
  }

  createdByName(order: MaintenanceOrderDetail): string {
    return order.createdBy?.fullName ?? '—';
  }

  private load(): void {
    if (this.id === '') {
      this.loading.set(false);
      this.errorMessage.set(
        this.i18n.translate('maintenance.order.invalid'),
      );
      return;
    }

    this.loading.set(true);
    this.errorMessage.set(null);

    this.api.get(this.id).subscribe({
      next: (order) => {
        this.order.set(order);
        this.loading.set(false);
      },
      error: (error: unknown) => {
        this.order.set(null);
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
