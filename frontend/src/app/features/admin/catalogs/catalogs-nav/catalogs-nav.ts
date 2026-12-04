import { Component } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { TranslationKey } from '../../../../core/i18n/es-PE';
import { TPipe } from '../../../../core/i18n/t.pipe';

interface CatalogNavItem {
  path: string;
  labelKey: TranslationKey;
}

const CATALOG_NAV_ITEMS: readonly CatalogNavItem[] = [
  {
    path: '/app/admin/catalogos/tipos',
    labelKey: 'admin.catalogNav.types',
  },
  {
    path: '/app/admin/catalogos/contrapartes',
    labelKey: 'admin.catalogNav.parties',
  },
];

/** Pestañas internas del módulo de catálogos (ambas implementadas). */
@Component({
  selector: 'app-catalogs-nav',
  imports: [RouterLink, RouterLinkActive, TPipe],
  template: `
    <nav class="admin__tabs" [attr.aria-label]="'admin.catalogNav.label' | t">
      @for (item of items; track item.path) {
        <a
          class="admin__tab"
          [routerLink]="item.path"
          routerLinkActive="admin__tab--active"
          [routerLinkActiveOptions]="{ exact: false }"
        >
          {{ item.labelKey | t }}
        </a>
      }
    </nav>
  `,
})
export class CatalogsNavComponent {
  readonly items = CATALOG_NAV_ITEMS;
}
