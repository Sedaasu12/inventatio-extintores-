import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { signal } from '@angular/core';
import { Observable, of, throwError } from 'rxjs';
import { AuthService } from '../../core/auth/auth.service';
import { AuthUser } from '../../core/auth/auth.models';
import { OfflineStoreService } from '../../core/offline/offline-store.service';
import { AppShell } from './app-shell';

const USER_ID = 'user-1';

function authUser(): AuthUser {
  return {
    id: USER_ID,
    email: 'almacen@site.local',
    fullName: 'Encargado de almacén',
    roles: ['ALMACEN'],
    permissions: ['extinguishers.read'],
    mustChangePassword: false,
  };
}

class AuthStub {
  readonly user = signal<AuthUser | null>(authUser());
  logout = vi.fn<() => Observable<void>>(() => of(undefined));
}

class OfflineStoreStub {
  countPending = vi.fn<(userId: string) => Promise<number>>();
  clearUser = vi.fn<(userId: string) => Promise<void>>();
}

interface SetupResult {
  fixture: ComponentFixture<AppShell>;
  shell: AppShell;
  auth: AuthStub;
  offline: OfflineStoreStub;
  router: Router;
}

async function setup(): Promise<SetupResult> {
  const auth = new AuthStub();
  const offline = new OfflineStoreStub();
  offline.countPending.mockResolvedValue(0);
  offline.clearUser.mockResolvedValue(undefined);

  TestBed.configureTestingModule({
    imports: [AppShell],
    providers: [
      provideRouter([]),
      { provide: AuthService, useValue: auth },
      { provide: OfflineStoreService, useValue: offline },
    ],
  });

  const fixture = TestBed.createComponent(AppShell);
  fixture.detectChanges();
  await fixture.whenStable();

  return {
    fixture,
    shell: fixture.componentInstance,
    auth,
    offline,
    router: TestBed.inject(Router),
  };
}

describe('AppShell logout', () => {
  it('advierte cuando hay borradores pendientes antes de cerrar sesión', async () => {
    const { shell, offline } = await setup();
    offline.countPending.mockResolvedValue(3);

    await shell.requestLogout();

    expect(offline.countPending).toHaveBeenCalledWith(USER_ID);
    expect(shell.logoutOpen()).toBe(true);
    expect(shell.logoutPending()).toBe(3);
    expect(shell.logoutMessage()).toBe('shell.logoutConfirmPending');
    expect(shell.logoutMessageParams()).toEqual({ count: 3 });
  });

  it('usa el aviso estándar cuando no hay borradores', async () => {
    const { shell } = await setup();

    await shell.requestLogout();

    expect(shell.logoutOpen()).toBe(true);
    expect(shell.logoutPending()).toBe(0);
    expect(shell.logoutMessage()).toBe('shell.logoutConfirm');
  });

  it('borra los datos locales y navega al login tras cerrar sesión', async () => {
    const { shell, offline, router } = await setup();
    const navigate = vi
      .spyOn(router, 'navigateByUrl')
      .mockResolvedValue(true);

    await shell.logout();

    expect(offline.clearUser).toHaveBeenCalledWith(USER_ID);
    expect(navigate).toHaveBeenCalledWith('/login');
    expect(shell.logoutOpen()).toBe(false);
    expect(shell.logoutPending()).toBe(0);
  });

  it('limpia los datos locales aunque falle el cierre de sesión en el servidor', async () => {
    const { shell, auth, offline, router } = await setup();
    auth.logout.mockReturnValue(
      throwError(() => new Error('sin red')),
    );
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    await shell.logout();

    expect(offline.clearUser).toHaveBeenCalledWith(USER_ID);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });

  it('no bloquea el cierre si falla el almacenamiento local', async () => {
    const { shell, offline, router } = await setup();
    offline.clearUser.mockRejectedValue(new Error('IndexedDB falló'));
    vi.spyOn(router, 'navigateByUrl').mockResolvedValue(true);

    await shell.logout();

    expect(offline.clearUser).toHaveBeenCalledWith(USER_ID);
    expect(router.navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
