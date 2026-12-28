import { Component, OnInit, signal } from '@angular/core';
import { inject } from '@angular/core';
import { Router } from '@angular/router';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { PermissionCatalogItem, RoleEntry, RoleMatrix } from '../../../core/models/access-control.model';
import { AccessControlService } from '../../../core/services/access-control.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

@Component({
  standalone: true,
  imports: [CommonModule],
  templateUrl: './roles.component.html',
  styleUrl: './roles.component.scss'
})
export class RolesComponent implements OnInit {
  private readonly router = inject(Router);
  readonly matrix = signal<RoleMatrix | null>(null);
  readonly selectedRoleCode = signal('');
  readonly selectedPermissions = signal<Set<string>>(new Set());
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  constructor(private accessControl: AccessControlService, readonly permissions: PermissionStore) {}

  ngOnInit(): void {
    this.load();

  }

  supportScope(): boolean {
    return this.permissions.effective()?.organizationRole === 'IT_SUPPORT_ADMIN';
  }

  private scopedMatrix(matrix: RoleMatrix): RoleMatrix {
    const isOrganizationAdmin = this.permissions.effective()?.organizationRole === 'ORG_ADMIN';
    const roles = new Set(isOrganizationAdmin
      ? matrix.roles.map(role => role.roleCode)
      : this.permissions.assignableRoles());
    const availablePermissions = isOrganizationAdmin
      ? matrix.availablePermissions
      : matrix.availablePermissions.filter(item =>
        this.supportScope()
          ? item.code.startsWith('SUPPORT_')
          : item.code.startsWith('ORG_') || item.code.startsWith('SUPPORT_'));
    return {
      ...matrix,
      roles: matrix.roles.filter(role => roles.has(role.roleCode)),
      availablePermissions,
    };
  }

  selectedRole(): RoleEntry | null {
    return this.matrix()?.roles.find(role => role.roleCode === this.selectedRoleCode()) || null;
  }

  permissionGroups(): Array<{ name: string; permissions: PermissionCatalogItem[] }> {
    const groups = new Map<string, PermissionCatalogItem[]>();
    for (const permission of this.matrix()?.availablePermissions || []) {
      const entries = groups.get(permission.module) || [];
      entries.push(permission);
      groups.set(permission.module, entries);
    }
    return [...groups.entries()].map(([name, permissions]) => ({ name, permissions }));
  }

  load(): void {
    this.loading.set(true);
    this.accessControl.getRoles().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const matrix = this.scopedMatrix(response.data);
        this.matrix.set(matrix);
        const selected = matrix.roles.find(role => role.roleCode === this.selectedRoleCode())
          || matrix.roles.find(role => role.roleCode !== 'ORG_ADMIN')
          || matrix.roles[0];
        if (selected) this.selectRole(selected);
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load role catalogue.'),
    });
  }

  selectRole(role: RoleEntry): void {
    this.selectedRoleCode.set(role.roleCode);
    const visible = new Set(this.matrix()?.availablePermissions.map(item => item.code));
    this.selectedPermissions.set(new Set(role.grantedPermissionCodes.filter(code => visible.has(code))));
    this.notice.set('');
  }

  togglePermission(code: string, checked: boolean): void {
    if (!this.matrix()?.availablePermissions.some(item => item.code === code)) return;
    const permissions = new Set(this.selectedPermissions());
    if (checked) permissions.add(code);
    else permissions.delete(code);
    this.selectedPermissions.set(permissions);
  }

  savePermissions(): void {
    const role = this.selectedRole();
    if (!role || role.roleCode === 'ORG_ADMIN' || !this.permissions.hasOrganizationPermission('ORG_MANAGE_ROLES') || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    // The API replaces the full list. Preserve grants outside this editor's scope.
    const editable = new Set(this.matrix()?.availablePermissions.map(item => item.code));
    const retained = role.grantedPermissionCodes.filter(code => !editable.has(code));
    const selected = [...this.selectedPermissions()].filter(code => editable.has(code));
    this.accessControl.updateOrgRolePermissions(role.roleCode, { permissions: [...retained, ...selected] })
      .pipe(finalize(() => this.saving.set(false)))
      .subscribe({
        next: response => {
          const matrix = this.scopedMatrix(response.data);
          this.matrix.set(matrix);
          this.selectRole(matrix.roles.find(item => item.roleCode === role.roleCode) || role);
          this.notice.set(`${role.roleName} permissions saved.`);
          this.permissions.syncPermissions().subscribe({ next: revoked => { if (revoked) void this.router.navigate(['/my-work'], { replaceUrl: true }); }, error: () => this.error.set('Unable to refresh effective permissions.') });
        },
        error: error => this.error.set(error?.error?.message || 'Unable to save role permissions.'),
      });
  }
}
