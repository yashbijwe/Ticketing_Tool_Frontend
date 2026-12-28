import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { RoleMatrix } from '../../../core/models/access-control.model';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { RolesComponent } from './roles.component';

describe('RolesComponent', () => {
  const matrix: RoleMatrix = {
    organizationId: 'org-1',
    availablePermissions: [
      { id: 'perm-1', code: 'ORG_MANAGE_USERS', name: 'Manage users', description: 'Manage users', module: 'Users' },
      { id: 'perm-2', code: 'SUPPORT_WORK_QUEUE', name: 'Support queue', description: 'Work support requests', module: 'Support' },
      { id: 'perm-3', code: 'TICKET_VIEW', name: 'View tickets', description: 'View tickets', module: 'Tickets' },
    ],
    roles: [
      { roleId: 'role-1', roleCode: 'ORG_ADMIN', roleName: 'Organization Administrator', description: '', systemDefault: true, grantedPermissionCodes: ['ORG_MANAGE_USERS'] },
      { roleId: 'role-2', roleCode: 'IT_SUPPORT_ADMIN', roleName: 'IT Support Administrator', description: '', systemDefault: true, grantedPermissionCodes: ['SUPPORT_WORK_QUEUE'] },
      { roleId: 'role-3', roleCode: 'PROJECT_MANAGER', roleName: 'Project Manager', description: '', systemDefault: true, grantedPermissionCodes: ['ORG_MANAGE_USERS', 'TICKET_VIEW'] },
      { roleId: 'role-4', roleCode: 'ORGANIZATION_MEMBER', roleName: 'Organization Member', description: '', systemDefault: true, grantedPermissionCodes: ['TICKET_VIEW'] },
    ],
  };

  function setup() {
    TestBed.configureTestingModule({
      imports: [RolesComponent],
      providers: [
        provideRouter([]), provideHttpClient(), provideHttpClientTesting(),
        {
          provide: PermissionStore,
          useValue: {
            effective: () => ({ organizationRole: 'ORG_ADMIN', fullName: 'Organization Admin', organizationPermissions: ['ORG_MANAGE_ROLES'] }),
            assignableRoles: () => ['ORG_ADMIN', 'ORGANIZATION_MEMBER'],
            hasOrganizationPermission: (code: string) => code === 'ORG_MANAGE_ROLES',
            syncPermissions: () => of(false),
          },
        },
      ],
    });
    const fixture = TestBed.createComponent(RolesComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/v1/access-control/roles').flush({ data: matrix });
    fixture.detectChanges();
    return { fixture, http };
  }

  it('shows all organization roles and keeps the Organization Admin role protected', () => {
    const { fixture, http } = setup();
    expect(fixture.componentInstance.matrix()?.availablePermissions).toEqual(matrix.availablePermissions);
    expect(fixture.nativeElement.textContent).toContain('IT Support Administrator');
    expect(fixture.nativeElement.textContent).toContain('Project Manager');
    expect(fixture.nativeElement.textContent).toContain('Organization Member');

    fixture.componentInstance.selectRole(matrix.roles[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('does not allow restricting');
    expect(fixture.nativeElement.querySelector('.permission-row input').disabled).toBe(true);
    http.verify();
  });

  it('saves organization and support permission changes while preserving out-of-scope grants', () => {
    const { fixture, http } = setup();
    fixture.componentInstance.selectRole(matrix.roles[2]);
    fixture.componentInstance.togglePermission('ORG_MANAGE_USERS', false);
    fixture.componentInstance.togglePermission('SUPPORT_WORK_QUEUE', true);
    fixture.componentInstance.savePermissions();

    const update = http.expectOne({
      method: 'PUT',
      url: '/api/v1/access-control/roles/organization/PROJECT_MANAGER/permissions',
    });
    expect(update.request.body.permissions).toEqual(['TICKET_VIEW', 'SUPPORT_WORK_QUEUE']);
    update.flush({ data: matrix });
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('Project Manager permissions saved.');
    http.verify();
  });
});
