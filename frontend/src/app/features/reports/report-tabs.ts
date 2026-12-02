import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TPipe } from '../../core/i18n/t.pipe';
import {
  REPORT_TYPE_LABEL_KEYS,
  REPORT_TYPES,
  routeForReport,
} from './reports.models';

/**
 * Pestañas de los reportes. Cada una es una ruta propia para que los filtros
 * vivan en la URL y la vista se pueda compartir.
 */
@Component({
  selector: 'app-report-tabs',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="report-tabs" [attr.aria-label]="'reports.title' | t">
      @for (type of tabs; track type.value) {
        <a
          class="report-tabs__link"
          [routerLink]="type.path"
          routerLinkActive="report-tabs__link--active"
          [routerLinkActiveOptions]="{ exact: true }"
        >
          {{ type.labelKey | t }}
        </a>
      }
    </nav>
  `,
  styles: `
    .report-tabs {
      display: flex;
      flex-wrap: wrap;
      gap: 0.5rem;
      padding: 0.25rem;
      border: 1px solid var(--site-border);
      border-radius: var(--site-radius);
      background: var(--site-surface);
    }

    .report-tabs__link {
      padding: 0.5rem 0.85rem;
      border-radius: calc(var(--site-radius) - 2px);
      color: var(--site-text);
      font-weight: 600;
      text-decoration: none;
    }

    .report-tabs__link:hover {
      background: var(--site-bg);
    }

    .report-tabs__link--active {
      background: var(--site-primary);
      color: #fff;
    }
  `,
})
export class ReportTabsComponent {
  readonly tabs = REPORT_TYPES.map((value) => ({
    value,
    path: routeForReport(value),
    labelKey: REPORT_TYPE_LABEL_KEYS[value],
  }));
}
