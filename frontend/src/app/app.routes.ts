import { Routes } from '@angular/router';
import { anonymousGuard } from './core/auth/anonymous.guard';
import { authGuard } from './core/auth/auth.guard';
import { pendingPasswordChangeGuard } from './core/auth/pending-password-change.guard';
import { permissionGuard } from './core/permissions/permission.guard';

/**
 * Rutas de la aplicación.
 *
 * Los `title` son claves de traducción: `I18nTitleStrategy` las resuelve para
 * que no haya texto visible escrito en el código de navegación (D-30).
 * Los módulos se cargan de forma diferida por sección.
 */
export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'app/inicio',
  },
  {
    path: 'login',
    title: 'page.title.login',
    canActivate: [anonymousGuard],
    loadComponent: () =>
      import('./features/auth/login/login-page').then((m) => m.LoginPage),
  },
  {
    path: 'app',
    canActivate: [authGuard],
    canActivateChild: [pendingPasswordChangeGuard],
    loadComponent: () =>
      import('./layout/app-shell/app-shell').then((m) => m.AppShell),
    children: [
      {
        path: '',
        pathMatch: 'full',
        redirectTo: 'inicio',
      },
      {
        path: 'inicio',
        title: 'page.title.home',
        canActivate: [permissionGuard],
        data: { permission: 'dashboard.read' },
        loadComponent: () =>
          import('./features/dashboard/dashboard-page').then(
            (m) => m.DashboardPage,
          ),
      },
      {
        path: 'extintores',
        title: 'page.title.inventory',
        canActivate: [permissionGuard],
        data: { permission: 'extinguishers.read' },
        loadComponent: () =>
          import(
            './features/extinguishers/list/extinguisher-list-page'
          ).then((m) => m.ExtinguisherListPage),
      },
      {
        path: 'extintores/nuevo',
        title: 'page.title.extinguisherCreate',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'extinguishers.create',
            'catalogs.read',
            'locations.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/extinguishers/form/extinguisher-form-page'
          ).then((m) => m.ExtinguisherFormPage),
      },
      {
        path: 'extintores/importar',
        title: 'page.title.extinguisherImport',
        canActivate: [permissionGuard],
        data: { permission: 'extinguishers.create' },
        loadComponent: () =>
          import(
            './features/extinguishers/imports/extinguisher-import-page'
          ).then((m) => m.ExtinguisherImportPage),
      },
      {
        path: 'extintores/:id/editar',
        title: 'page.title.extinguisherEdit',
        canActivate: [permissionGuard],
        data: {
          mode: 'edit',
          permission: [
            'extinguishers.update',
            'extinguishers.read',
            'catalogs.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/extinguishers/form/extinguisher-form-page'
          ).then((m) => m.ExtinguisherFormPage),
      },
      {
        path: 'extintores/:id/condicion',
        title: 'page.title.extinguisherCondition',
        canActivate: [permissionGuard],
        data: {
          permission: ['extinguishers.condition', 'extinguishers.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/extinguishers/condition/extinguisher-condition-page'
          ).then((m) => m.ExtinguisherConditionPage),
      },
      {
        path: 'extintores/:id/baja',
        title: 'page.title.retirement',
        canActivate: [permissionGuard],
        data: {
          permission: ['extinguishers.retire', 'extinguishers.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/movements/retirement/retirement-page'
          ).then((m) => m.RetirementPage),
      },
      {
        path: 'extintores/:id/ajuste',
        title: 'page.title.adjustment',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'movements.adjust',
            'movements.read',
            'extinguishers.read',
            'locations.read',
            'catalogs.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/movements/adjustment/adjustment-page'
          ).then((m) => m.AdjustmentPage),
      },
      {
        path: 'extintores/:id/etiqueta',
        title: 'page.title.extinguisherLabel',
        canActivate: [permissionGuard],
        data: { permission: 'extinguishers.read' },
        loadComponent: () =>
          import(
            './features/extinguishers/label/extinguisher-label-page'
          ).then((m) => m.ExtinguisherLabelPage),
      },
      {
        path: 'extintores/:id/movimiento/:tipo',
        title: 'page.title.movementWizard',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'movements.create',
            'extinguishers.read',
            'locations.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/movements/wizard/movement-wizard-page'
          ).then((m) => m.MovementWizardPage),
      },
      {
        path: 'extintores/:id/mantenimiento',
        title: 'page.title.maintenanceSend',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'maintenance.manage',
            'extinguishers.read',
            'locations.read',
            'catalogs.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/maintenance/send/maintenance-send-page'
          ).then((m) => m.MaintenanceSendPage),
      },
      {
        path: 'extintores/:id/inspeccion',
        title: 'page.title.inspectionCreate',
        canActivate: [permissionGuard],
        data: {
          permission: ['inspections.create', 'extinguishers.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/inspections/create/inspection-create-page'
          ).then((m) => m.InspectionCreatePage),
      },
      {
        path: 'extintores/:id',
        title: 'page.title.extinguisherDetail',
        canActivate: [permissionGuard],
        data: { permission: 'extinguishers.read' },
        loadComponent: () =>
          import(
            './features/extinguishers/detail/extinguisher-detail-page'
          ).then((m) => m.ExtinguisherDetailPage),
      },
      {
        path: 'mantenimiento',
        title: 'page.title.maintenance',
        canActivate: [permissionGuard],
        data: { permission: 'maintenance.read' },
        loadComponent: () =>
          import(
            './features/maintenance/list/maintenance-list-page'
          ).then((m) => m.MaintenanceListPage),
      },
      {
        path: 'mantenimiento/:id/servicios/nuevo',
        title: 'page.title.maintenanceService',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'maintenance.read',
            'maintenance.manage',
            'catalogs.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/maintenance/service/maintenance-service-page'
          ).then((m) => m.MaintenanceServicePage),
      },
      {
        path: 'mantenimiento/:id/retorno',
        title: 'page.title.maintenanceReturn',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'maintenance.read',
            'maintenance.manage',
            'locations.read',
            'catalogs.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/maintenance/return/maintenance-return-page'
          ).then((m) => m.MaintenanceReturnPage),
      },
      {
        path: 'mantenimiento/:id/servicios/:serviceId/adjuntos',
        title: 'page.title.maintenanceServiceAttachments',
        canActivate: [permissionGuard],
        data: { permission: 'maintenance.read' },
        loadComponent: () =>
          import(
            './features/maintenance/service-attachments/maintenance-service-attachments-page'
          ).then((m) => m.MaintenanceServiceAttachmentsPage),
      },
      {
        path: 'mantenimiento/:id/servicios/:serviceId/correccion',
        title: 'page.title.maintenanceServiceCorrection',
        canActivate: [permissionGuard],
        data: {
          permission: ['maintenance.read', 'maintenance.manage'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/maintenance/service-correction/maintenance-service-correction-page'
          ).then((m) => m.MaintenanceServiceCorrectionPage),
      },
      {
        path: 'mantenimiento/:id',
        title: 'page.title.maintenanceOrder',
        canActivate: [permissionGuard],
        data: { permission: 'maintenance.read' },
        loadComponent: () =>
          import(
            './features/maintenance/detail/maintenance-detail-page'
          ).then((m) => m.MaintenanceDetailPage),
      },
      {
        path: 'inspecciones',
        title: 'page.title.inspections',
        canActivate: [permissionGuard],
        data: { permission: 'inspections.read' },
        loadComponent: () =>
          import(
            './features/inspections/list/inspection-list-page'
          ).then((m) => m.InspectionListPage),
      },
      {
        path: 'inspecciones/:id/correccion',
        title: 'page.title.inspectionCorrection',
        canActivate: [permissionGuard],
        data: {
          permission: ['inspections.read', 'inspections.create'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/inspections/correct/inspection-correction-page'
          ).then((m) => m.InspectionCorrectionPage),
      },
      {
        path: 'inspecciones/:id',
        title: 'page.title.inspection',
        canActivate: [permissionGuard],
        data: { permission: 'inspections.read' },
        loadComponent: () =>
          import(
            './features/inspections/detail/inspection-detail-page'
          ).then((m) => m.InspectionDetailPage),
      },
      {
        path: 'alertas/configuracion',
        title: 'page.title.alertSettings',
        canActivate: [permissionGuard],
        data: { permission: 'alerts.settings' },
        loadComponent: () =>
          import(
            './features/alerts/settings/alert-settings-page'
          ).then((m) => m.AlertSettingsPage),
      },
      {
        path: 'alertas',
        title: 'page.title.alerts',
        canActivate: [permissionGuard],
        data: { permission: 'alerts.read' },
        loadComponent: () =>
          import(
            './features/alerts/list/alerts-list-page'
          ).then((m) => m.AlertsListPage),
      },
      {
        path: 'sincronizacion',
        title: 'page.title.sync',
        canActivate: [permissionGuard],
        data: {
          permission: ['extinguishers.read', 'locations.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import('./features/sync/sync-page').then((m) => m.SyncPage),
      },
      {
        path: 'reportes',
        pathMatch: 'full',
        title: 'page.title.reports',
        redirectTo: 'reportes/inventario',
      },
      {
        path: 'reportes/inventario',
        title: 'page.title.reportInventory',
        canActivate: [permissionGuard],
        data: { permission: 'reports.read' },
        loadComponent: () =>
          import(
            './features/reports/inventory/inventory-report-page'
          ).then((m) => m.InventoryReportPage),
      },
      {
        path: 'reportes/movimientos',
        title: 'page.title.reportMovements',
        canActivate: [permissionGuard],
        data: { permission: 'reports.read' },
        loadComponent: () =>
          import(
            './features/reports/movements/movements-report-page'
          ).then((m) => m.MovementsReportPage),
      },
      {
        path: 'reportes/mantenimiento',
        title: 'page.title.reportMaintenance',
        canActivate: [permissionGuard],
        data: { permission: 'reports.read' },
        loadComponent: () =>
          import(
            './features/reports/maintenance/maintenance-report-page'
          ).then((m) => m.MaintenanceReportPage),
      },
      {
        path: 'reportes/inspecciones',
        title: 'page.title.reportInspections',
        canActivate: [permissionGuard],
        data: { permission: 'reports.read' },
        loadComponent: () =>
          import(
            './features/reports/inspections/inspections-report-page'
          ).then((m) => m.InspectionsReportPage),
      },
      {
        path: 'reportes/bajas',
        title: 'page.title.reportRetired',
        canActivate: [permissionGuard],
        data: { permission: 'reports.read' },
        loadComponent: () =>
          import(
            './features/reports/retired/retired-report-page'
          ).then((m) => m.RetiredReportPage),
      },
      {
        path: 'admin',
        pathMatch: 'full',
        title: 'page.title.admin',
        loadComponent: () =>
          import('./features/admin/admin-home-page').then(
            (m) => m.AdminHomePage,
          ),
      },
      {
        path: 'admin/usuarios/nuevo',
        title: 'page.title.adminUserCreate',
        canActivate: [permissionGuard],
        data: {
          mode: 'create',
          permission: ['users.manage', 'users.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import('./features/admin/users/user-form-page').then(
            (m) => m.UserFormPage,
          ),
      },
      {
        path: 'admin/usuarios/:id',
        title: 'page.title.adminUserEdit',
        canActivate: [permissionGuard],
        data: {
          mode: 'edit',
          permission: ['users.manage', 'users.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import('./features/admin/users/user-form-page').then(
            (m) => m.UserFormPage,
          ),
      },
      {
        path: 'admin/roles',
        title: 'page.title.adminRoles',
        canActivate: [permissionGuard],
        data: { permission: 'users.read' },
        loadComponent: () =>
          import('./features/admin/roles/roles-page').then(
            (m) => m.RolesPage,
          ),
      },
      {
        path: 'admin/usuarios',
        title: 'page.title.adminUsers',
        canActivate: [permissionGuard],
        data: { permission: 'users.read' },
        loadComponent: () =>
          import('./features/admin/users/users-list-page').then(
            (m) => m.UsersListPage,
          ),
      },
      {
        path: 'admin/ubicaciones/nueva',
        title: 'page.title.adminLocationCreate',
        canActivate: [permissionGuard],
        data: {
          mode: 'create',
          permission: ['locations.manage', 'locations.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/locations/location-form-page'
          ).then((m) => m.LocationFormPage),
      },
      {
        path: 'admin/ubicaciones/:id',
        title: 'page.title.adminLocationEdit',
        canActivate: [permissionGuard],
        data: {
          mode: 'edit',
          permission: ['locations.manage', 'locations.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/locations/location-form-page'
          ).then((m) => m.LocationFormPage),
      },
      {
        path: 'admin/ubicaciones',
        title: 'page.title.adminLocations',
        canActivate: [permissionGuard],
        data: { permission: 'locations.read' },
        loadComponent: () =>
          import(
            './features/admin/locations/locations-list-page'
          ).then((m) => m.LocationsListPage),
      },
      {
        path: 'admin/catalogos',
        pathMatch: 'full',
        title: 'page.title.adminCatalogs',
        redirectTo: 'admin/catalogos/tipos',
      },
      {
        path: 'admin/catalogos/tipos/nuevo',
        title: 'page.title.adminCatalogTypeCreate',
        canActivate: [permissionGuard],
        data: {
          mode: 'create',
          permission: ['catalogs.manage', 'catalogs.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/catalogs/extinguisher-types/extinguisher-type-form-page'
          ).then((m) => m.ExtinguisherTypeFormPage),
      },
      {
        path: 'admin/catalogos/tipos/:id',
        title: 'page.title.adminCatalogTypeEdit',
        canActivate: [permissionGuard],
        data: {
          mode: 'edit',
          permission: ['catalogs.manage', 'catalogs.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/catalogs/extinguisher-types/extinguisher-type-form-page'
          ).then((m) => m.ExtinguisherTypeFormPage),
      },
      {
        path: 'admin/catalogos/tipos',
        title: 'page.title.adminCatalogTypes',
        canActivate: [permissionGuard],
        data: { permission: 'catalogs.read' },
        loadComponent: () =>
          import(
            './features/admin/catalogs/extinguisher-types/extinguisher-types-list-page'
          ).then((m) => m.ExtinguisherTypesListPage),
      },
      {
        path: 'admin/catalogos/contrapartes/nueva',
        title: 'page.title.adminCatalogPartyCreate',
        canActivate: [permissionGuard],
        data: {
          mode: 'create',
          permission: ['catalogs.manage', 'catalogs.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/catalogs/external-parties/external-party-form-page'
          ).then((m) => m.ExternalPartyFormPage),
      },
      {
        path: 'admin/catalogos/contrapartes/:id',
        title: 'page.title.adminCatalogPartyEdit',
        canActivate: [permissionGuard],
        data: {
          mode: 'edit',
          permission: ['catalogs.manage', 'catalogs.read'],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/admin/catalogs/external-parties/external-party-form-page'
          ).then((m) => m.ExternalPartyFormPage),
      },
      {
        path: 'admin/catalogos/contrapartes',
        title: 'page.title.adminCatalogParties',
        canActivate: [permissionGuard],
        data: { permission: 'catalogs.read' },
        loadComponent: () =>
          import(
            './features/admin/catalogs/external-parties/external-parties-list-page'
          ).then((m) => m.ExternalPartiesListPage),
      },
      {
        path: 'admin/auditoria',
        title: 'page.title.adminAudit',
        canActivate: [permissionGuard],
        data: { permission: 'audit.read' },
        loadComponent: () =>
          import('./features/admin/audit/audit-page').then(
            (m) => m.AuditPage,
          ),
      },
      {
        path: 'admin/notificaciones',
        title: 'page.title.adminNotifications',
        canActivate: [permissionGuard],
        data: { permission: 'alerts.settings' },
        loadComponent: () =>
          import('./features/admin/notifications/notifications-page').then(
            (m) => m.NotificationsPage,
          ),
      },
      {
        path: 'movimientos',
        title: 'page.title.movements',
        canActivate: [permissionGuard],
        data: { permission: 'movements.read' },
        loadComponent: () =>
          import(
            './features/movements/list/movements-list-page'
          ).then((m) => m.MovementsListPage),
      },
      {
        path: 'movimientos/masivo',
        title: 'page.title.bulkMovements',
        canActivate: [permissionGuard],
        data: {
          permission: [
            'movements.create',
            'extinguishers.read',
            'locations.read',
          ],
          permissionMode: 'all',
        },
        loadComponent: () =>
          import(
            './features/movements/bulk/bulk-movement-page'
          ).then((m) => m.BulkMovementPage),
      },
      {
        path: 'movimientos/lotes',
        title: 'page.title.movementBatches',
        canActivate: [permissionGuard],
        data: { permission: 'movements.read' },
        loadComponent: () =>
          import(
            './features/movements/batches/movement-batches-list-page'
          ).then((m) => m.MovementBatchesListPage),
      },
      {
        path: 'movimientos/lotes/:id',
        title: 'page.title.movementBatchDetail',
        canActivate: [permissionGuard],
        data: { permission: 'movements.read' },
        loadComponent: () =>
          import(
            './features/movements/batches/movement-batch-detail-page'
          ).then((m) => m.MovementBatchDetailPage),
      },
      {
        path: 'movimientos/:id',
        title: 'page.title.movementDetail',
        canActivate: [permissionGuard],
        data: { permission: 'movements.read' },
        loadComponent: () =>
          import(
            './features/movements/detail/movement-detail-page'
          ).then((m) => m.MovementDetailPage),
      },
      {
        path: 'escanear',
        title: 'page.title.scan',
        canActivate: [permissionGuard],
        data: { permission: 'extinguishers.read' },
        loadComponent: () =>
          import('./features/scan/scan-page/scan-page').then(
            (m) => m.ScanPage,
          ),
      },
      {
        path: 'cambiar-contrasena',
        title: 'page.title.changePassword',
        loadComponent: () =>
          import('./features/auth/change-password/change-password-page').then(
            (m) => m.ChangePasswordPage,
          ),
      },
      {
        path: 'sin-permiso',
        title: 'page.title.forbidden',
        loadComponent: () =>
          import('./features/errors/forbidden-page').then((m) => m.ForbiddenPage),
      },
      {
        path: '**',
        title: 'page.title.notFound',
        loadComponent: () =>
          import('./features/errors/not-found-page').then((m) => m.NotFoundPage),
      },
    ],
  },
  {
    path: '**',
    title: 'page.title.notFound',
    loadComponent: () =>
      import('./features/errors/not-found-page').then((m) => m.NotFoundPage),
  },
];
