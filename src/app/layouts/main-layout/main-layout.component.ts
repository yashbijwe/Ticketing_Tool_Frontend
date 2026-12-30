import { Component, computed, HostListener, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink, RouterLinkActive, RouterOutlet, Router } from '@angular/router';
import { AuthStore } from '../../core/services/auth-store.service';
import { PermissionStore } from '../../core/services/permission-store.service';
import { catchError, exhaustMap, filter, fromEvent, interval, merge, of, timeout } from 'rxjs';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

@Component({
  standalone: true,
  imports: [CommonModule, RouterOutlet, RouterLink, RouterLinkActive],
  templateUrl: './main-layout.component.html',
  host: { class: 'block' }
})
export class MainLayoutComponent {
  readonly sidebarOpen = signal(false);
  readonly profileOpen = signal(false);
  readonly switchProjectsOpen = signal(false);
  readonly switching = signal(false);
  readonly switchError = signal('');
  readonly projectMemberships = computed(() => Object.values(this.permissions.projectRoles()));
  readonly organizationRole = computed(() => this.auth.session()?.orgRole || null);
  constructor(readonly auth: AuthStore, readonly permissions: PermissionStore, private router: Router) {
    merge(interval(15000), fromEvent(window, 'focus'), fromEvent(document, 'visibilitychange')).pipe(
      filter(() => !document.hidden && !this.switching()),
      exhaustMap(() => this.permissions.syncPermissions().pipe(timeout(12000), catchError(() => of(false)))),
      takeUntilDestroyed()
    ).subscribe(revoked => {
      if (revoked) void this.router.navigate(['/my-work'], { replaceUrl: true });
    });
  }
  initials(): string { const name = this.auth.session()?.fullName ?? 'User'; return name.split(' ').map(part => part[0]).slice(0, 2).join('').toUpperCase(); }
  readonly supportIcons: Record<string, string> = {
    dashboard: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    create: 'M12 5v14M5 12h14',
    mine: 'M5 3h14v18H5z M9 8h6M9 12h6M9 16h3',
    assigned: 'M5 3h14v18H5z M8 12l3 3 5-6',
    all: 'M4 6h1m4 0h11M4 12h1m4 0h11M4 18h1m4 0h11',
    agents: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 7 0 0 1 16 0',
    categories: 'M3 3h9l9 9-9 9-9-9zM8 8h.1',
    escalations: 'M5 19 19 5M7 5h12v12',
    reports: 'M3 3v18h18M8 16v-5m5 5V6m5 10V9',
  };

  headerRole(): string { return this.permissions.activeProject()?.assignedRoleCode || this.auth.session()?.orgRole || 'User'; }
  @HostListener('document:keydown.escape')
  closeOverlays(): void {
    this.sidebarOpen.set(false);
    this.profileOpen.set(false);
    this.switchProjectsOpen.set(false);
  }
  roleLabel(role: string): string { return role.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }
  isPlatformAdmin(): boolean { return this.permissions.platformSuperAdmin(); }
  switchOrganizationRole(): void {
    this.permissions.clearActiveProject();
    this.profileOpen.set(false);
    this.switchProjectsOpen.set(false);
    void this.router.navigate(['/my-work']);
  }
  switchProject(projectId: string): void {
    if (this.switching()) return;
    this.switching.set(true);
    this.switchError.set('');
    this.permissions.activateProject(projectId).pipe(catchError(error => {
      this.switchError.set(error?.message || 'Unable to switch project.');
      return of(null);
    })).subscribe(context => {
      this.switching.set(false);
      if (!context) return;
      this.profileOpen.set(false);
      this.switchProjectsOpen.set(false);
      void this.router.navigate(this.permissions.workspaceRoute());
    });
  }
  logout(): void { this.permissions.clearActiveProject(); this.permissions.clear(); this.auth.clearSession(); void this.router.navigate(['/login']); }
}
