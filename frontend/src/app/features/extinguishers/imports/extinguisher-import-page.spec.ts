import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { Observable, of } from 'rxjs';
import { PermissionService } from '../../../core/permissions/permission.service';
import { ExtinguishersApi } from '../extinguishers.api';
import {
  ConfirmImportRequest,
  ImportConfirmReport,
  ImportDryRunReport,
  ImportRequest,
} from './import.models';
import { ExtinguisherImportPage } from './extinguisher-import-page';

const DRY_RUN: ImportDryRunReport = {
  dryRunToken: 'token-1',
  expiresAt: '2026-12-13T15:00:00.000Z',
  summary: {
    totalRows: 2,
    validRows: 1,
    invalidRows: 1,
    warningRows: 1,
    bySede: [
      {
        sedeCode: 'SEDE-01',
        sedeName: 'Sede Central',
        totalRows: 2,
        validRows: 1,
        invalidRows: 1,
      },
    ],
    byLocation: [
      {
        sedeCode: 'SEDE-01',
        sedeName: 'Sede Central',
        locationCode: 'ALM-01',
        locationName: 'Almacén central',
        locationType: 'ALMACEN',
        totalRows: 2,
        validRows: 1,
        invalidRows: 1,
      },
    ],
    duplicateSerialsInFile: [
      { serialNumber: 'SN-1', rows: [1, 2], assetCodes: [] },
    ],
    serialsAlreadyRegistered: [],
  },
  rows: [
    {
      row: 1,
      line: 2,
      status: 'VALID',
      errors: [],
      warnings: [],
      data: {
        serialNumber: 'SN-1',
        typeCode: 'PQS-6',
        brand: null,
        model: null,
        capacityValue: 6,
        capacityUnit: 'KG',
        manufactureDate: null,
        acquiredAt: null,
        commissionedAt: null,
        manufacturerExpiryDate: null,
        sedeCode: 'SEDE-01',
        locationCode: 'ALM-01',
        technicalCondition: 'OPERATIVO',
        notes: null,
      },
      resolved: {
        typeId: 'type-1',
        sedeId: 'sede-1',
        sedeName: 'Sede Central',
        locationId: 'loc-1',
        locationName: 'Almacén central',
        locationType: 'ALMACEN',
      },
    },
    {
      row: 2,
      line: 3,
      status: 'INVALID',
      errors: [
        { code: 'UNKNOWN_TYPE', field: 'typeCode', message: 'Tipo no existe.' },
      ],
      warnings: [],
      data: {
        serialNumber: 'SN-2',
        typeCode: 'NO-EXISTE',
        brand: null,
        model: null,
        capacityValue: 6,
        capacityUnit: 'KG',
        manufactureDate: null,
        acquiredAt: null,
        commissionedAt: null,
        manufacturerExpiryDate: null,
        sedeCode: 'SEDE-01',
        locationCode: 'ALM-01',
        technicalCondition: 'OPERATIVO',
        notes: null,
      },
      resolved: null,
    },
  ],
};

const CONFIRMATION: ImportConfirmReport = {
  dryRunId: 'dry-run-1',
  summary: {
    totalRows: 2,
    importedRows: 1,
    replayedRows: 0,
    skippedRows: 1,
    failedRows: 0,
    warningRows: 1,
    bySede: DRY_RUN.summary.bySede,
    byLocation: DRY_RUN.summary.byLocation,
  },
  rows: [
    {
      row: 1,
      line: 2,
      status: 'IMPORTED',
      serialNumber: 'SN-1',
      assetCode: 'EXT-000125',
      extinguisherId: 'ext-125',
      errors: [],
      warnings: [],
    },
    {
      row: 2,
      line: 3,
      status: 'SKIPPED',
      serialNumber: 'SN-2',
      assetCode: null,
      extinguisherId: null,
      errors: [
        { code: 'UNKNOWN_TYPE', field: 'typeCode', message: 'Tipo no existe.' },
      ],
      warnings: [],
    },
  ],
};

class ApiStub {
  importDryRun = vi.fn<
    (file: File, payload: ImportRequest) => Observable<ImportDryRunReport>
  >();
  confirmImport = vi.fn<
    (
      file: File,
      payload: ConfirmImportRequest,
    ) => Observable<ImportConfirmReport>
  >();
}

class PermissionsStub {
  has = vi.fn(() => true);
}

function setup(options: { canImport?: boolean } = {}): {
  fixture: ComponentFixture<ExtinguisherImportPage>;
  page: ExtinguisherImportPage;
  api: ApiStub;
  router: Router;
} {
  const api = new ApiStub();
  api.importDryRun.mockReturnValue(of(DRY_RUN));
  api.confirmImport.mockReturnValue(of(CONFIRMATION));

  const permissions = new PermissionsStub();
  permissions.has.mockReturnValue(options.canImport ?? true);

  TestBed.configureTestingModule({
    imports: [ExtinguisherImportPage],
    providers: [
      provideRouter([]),
      { provide: ExtinguishersApi, useValue: api },
      { provide: PermissionService, useValue: permissions },
    ],
  });

  const router = TestBed.inject(Router);
  const fixture = TestBed.createComponent(ExtinguisherImportPage);
  fixture.detectChanges();

  return { fixture, page: fixture.componentInstance, api, router };
}

function text(fixture: ComponentFixture<ExtinguisherImportPage>): string {
  return (fixture.nativeElement as HTMLElement).textContent ?? '';
}

function selectFile(page: ExtinguisherImportPage, file: File): void {
  page.onFileSelected({
    target: { files: { item: () => file }, value: '' },
  } as unknown as Event);
}

function fill(page: ExtinguisherImportPage): void {
  page.form.patchValue({
    format: 'CSV',
    receivedBy: 'Carlos Ruiz',
    documentRef: 'ACTA-CARGA-2026-001',
    reason: 'Carga inicial conciliada con verificación física',
  });
}

function csvFile(name = 'carga.csv', size = 128): File {
  const file = new File(['typeCode,capacityValue'], name, { type: 'text/csv' });
  Object.defineProperty(file, 'size', { value: size });
  return file;
}

describe('ExtinguisherImportPage', () => {
  it('previsualiza y confirma la carga con el mismo archivo y comprobante', () => {
    const { fixture, page, api } = setup();
    fill(page);
    const file = csvFile();
    selectFile(page, file);

    page.preview();
    fixture.detectChanges();

    expect(api.importDryRun).toHaveBeenCalledTimes(1);
    const [sentFile, request] = api.importDryRun.mock.calls[0];
    expect(sentFile).toBe(file);
    expect(request).toEqual({
      format: 'CSV',
      receivedBy: 'Carlos Ruiz',
      documentRef: 'ACTA-CARGA-2026-001',
      reason: 'Carga inicial conciliada con verificación física',
    });
    expect(page.canConfirm()).toBe(true);
    expect(text(fixture)).toContain('Previsualización');
    expect(text(fixture)).toContain('Tipo no existe.');

    page.confirm();
    fixture.detectChanges();

    expect(api.confirmImport).toHaveBeenCalledTimes(1);
    const [confirmFile, confirmRequest] = api.confirmImport.mock.calls[0];
    expect(confirmFile).toBe(file);
    expect(confirmRequest.dryRunToken).toBe('token-1');
    expect(text(fixture)).toContain('Carga confirmada');
    expect(text(fixture)).toContain('EXT-000125');
  });

  it('exige un archivo antes de previsualizar', () => {
    const { fixture, page, api } = setup();
    fill(page);

    page.preview();
    fixture.detectChanges();

    expect(api.importDryRun).not.toHaveBeenCalled();
    expect(text(fixture)).toContain('Selecciona un archivo CSV o JSON.');
  });

  it('rechaza un archivo mayor de 5 MB', () => {
    const { fixture, page, api } = setup();
    fill(page);
    selectFile(page, csvFile('grande.csv', 6 * 1024 * 1024));
    fixture.detectChanges();

    expect(api.importDryRun).not.toHaveBeenCalled();
    expect(page.file()).toBeNull();
    expect(text(fixture)).toContain('El archivo supera el máximo de 5 MB.');
  });

  it('invalida la previsualización si cambian los datos', () => {
    const { fixture, page } = setup();
    fill(page);
    selectFile(page, csvFile());
    page.preview();
    fixture.detectChanges();
    expect(page.canConfirm()).toBe(true);

    page.form.controls.receivedBy.setValue('Otra persona');
    fixture.detectChanges();

    expect(page.canConfirm()).toBe(false);
    expect(page.report()).toBeNull();
  });

  it('no muestra el formulario sin permiso de creación', () => {
    const { fixture } = setup({ canImport: false });
    const host = fixture.nativeElement as HTMLElement;

    expect(text(fixture)).toContain(
      'No tienes permiso para importar extintores.',
    );
    expect(host.querySelector('form')).toBeNull();
  });

  it('genera la plantilla con las columnas estables', () => {
    const { page } = setup();

    expect(page.templateCsv()).toBe(
      'serialNumber,typeCode,brand,model,capacityValue,capacityUnit,manufactureDate,acquiredAt,commissionedAt,manufacturerExpiryDate,sedeCode,locationCode,technicalCondition,notes\r\n',
    );
  });
});
