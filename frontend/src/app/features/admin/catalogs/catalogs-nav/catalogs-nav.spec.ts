import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CatalogsNavComponent } from './catalogs-nav';

describe('CatalogsNavComponent', () => {
  it('enlaza a los dos catálogos implementados', () => {
    TestBed.configureTestingModule({
      imports: [CatalogsNavComponent],
      providers: [provideRouter([])],
    });
    const fixture = TestBed.createComponent(CatalogsNavComponent);
    fixture.detectChanges();

    const links = Array.from(
      (fixture.nativeElement as HTMLElement).querySelectorAll('a'),
    );

    expect(links.map((link) => link.getAttribute('href'))).toEqual([
      '/app/admin/catalogos/tipos',
      '/app/admin/catalogos/contrapartes',
    ]);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Tipos de extintor',
    );
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'Contrapartes externas',
    );
  });
});
