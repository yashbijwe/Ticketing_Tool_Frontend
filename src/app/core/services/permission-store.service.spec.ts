import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { firstValueFrom, of } from 'rxjs';
import { vi } from 'vitest';
import { EffectivePermissions } from '../models/access-control.model';
import { AccessControlService } from './access-control.service';
import { AuthStore } from './auth-store.service';
import { PermissionStore } from './permission-store.service';

describe('PermissionStore project context', () => {
  let permissions: PermissionStore;
  let auth: AuthStore;
  let access: { getEffectivePermissions: ReturnType<typeof vi.fn> };

  const allPermissions: EffectivePermissions = {
    userId: 'user',
    fullName: 'Test User',
    email: 'user@example.test',
    organizationId: 'org',
    platformSuperAdmin: false,
    organizationRole: 'MEMBER',
    organizationPermissions: ['ORG_MANAGE_USERS'],
    projectRoles: {
      alpha: {
        projectId: 'alpha', projectKey: 'ALPHA', projectName: 'Alpha', projectRole: 'PROJECT_ADMIN',
        effectiveProjectPermissions: ['PROJECT_VIEW', 'PROJECT_EDIT_SETTINGS', 'PROJECT_MANAGE_MEMBERS'],
      },
      beta: {
        projectId: 'beta', projectKey: 'BETA', projectName: 'Beta', projectRole: 'DEVELOPER',
        effectiveProjectPermissions: ['PROJECT_VIEW', 'TICKET_VIEW', 'TICKET_CREATE'],
      },
    },
  };

  beforeEach(() => {
    localStorage.clear();
    access = {
      getEffectivePermissions: vi.fn((_userId: string, projectId?: string) => {
        const data = projectId
          ? { ...allPermissions, projectRoles: { [projectId]: allPermissions.projectRoles[projectId] } }
          : allPermissions;
        return of({ data });
      }),
    };
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        { provide: AccessControlService, useValue: access },
      ],
    });
    auth = TestBed.inject(AuthStore);
    auth.setSession({
      userId: 'user', organizationId: 'org', organizationName: 'Organization', fullName: 'Test User',
      email: 'user@example.test', orgRole: 'MEMBER', permissions: [], accessToken: 'token', tokenType: 'Bearer',
      mustResetPassword: false,
    });
    permissions = TestBed.inject(PermissionStore);
  });

  afterEach(() => {
    permissions.clearActiveProject();
    auth.clearSession();
    localStorage.clear();
  });

  it('uses only the selected project effective permissions and blocks admin access to other projects', async () => {
    const active = await firstValueFrom(permissions.activateProject('beta'));

    expect(active.assignedRoleCode).toBe('DEVELOPER');
    expect(active.effectiveProjectPermissions).toEqual(['PROJECT_VIEW', 'TICKET_VIEW', 'TICKET_CREATE']);
    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
    expect(permissions.hasProjectPermission('beta', 'PROJECT_EDIT_SETTINGS')).toBe(false);
    expect(permissions.hasProjectPermission('alpha', 'PROJECT_EDIT_SETTINGS')).toBe(false);
    expect(permissions.hasProjectPermission('alpha', 'PROJECT_VIEW')).toBe(false);
    expect(permissions.hasAnyProjectPermission('PROJECT_MANAGE_MEMBERS')).toBe(false);
    permissions.clear();
    await firstValueFrom(permissions.restoreActiveProject());
    expect(permissions.hasProjectPermission('alpha', 'PROJECT_VIEW')).toBe(false);
    expect(permissions.hasOrganizationPermission('ORG_MANAGE_USERS')).toBe(false);
    expect(permissions.hasAdministrationAccess()).toBe(false);
    permissions.clearActiveProject();
    expect(permissions.hasOrganizationPermission('ORG_MANAGE_USERS')).toBe(true);
    expect(permissions.hasAdministrationAccess()).toBe(true);
    expect(access.getEffectivePermissions).toHaveBeenLastCalledWith('user', 'beta');
  });

  it.each([
    ['ORG_ADMIN', 'DEVELOPER', true],
    ['PROJECT_MANAGER', 'DEVELOPER', true],
    ['MEMBER', 'PROJECT_ADMIN', true],
    ['MEMBER', 'PROJECT_MANAGER', true],
    ['MEMBER', 'DEVELOPER', false],
    ['IT_SUPPORT_ADMIN', 'PROJECT_ADMIN', true],
  ])('allows ticket deletion for organization role %s and project role %s: %s', async (organizationRole, projectRole, allowed) => {
    access.getEffectivePermissions.mockReturnValue(of({data: {
      ...allPermissions,
      organizationRole,
      projectRoles: {
        alpha: {...allPermissions.projectRoles['alpha'], projectRole},
      },
    }}));
    await firstValueFrom(permissions.ensureLoaded());

    expect(permissions.canDeleteTicket('alpha')).toBe(allowed);
  });

  it.each(['DEVELOPER', 'QA_ENGINEER'])('opens My Work for %s without project view and keeps admin separate', async role => {
    const data = { ...allPermissions, projectRoles: { ...allPermissions.projectRoles,
      beta: { ...allPermissions.projectRoles['beta'], projectRole: role, effectiveProjectPermissions: [] }
    }};
    access.getEffectivePermissions.mockReturnValue(of({ data }));
    await firstValueFrom(permissions.activateProject('beta'));
    expect(permissions.workspaceRoute()).toEqual(['/my-work']);
    expect(permissions.hasProjectPermission('alpha', 'PROJECT_VIEW')).toBe(false);
    await firstValueFrom(permissions.activateProject('alpha'));
    expect(permissions.workspaceRoute()).toEqual(['/projects', 'alpha']);
  });

  it.each(['IT_SUPPORT_ADMIN', 'ORGANIZATION_MEMBER', 'ORG_ADMIN'])('uses the current audit grant in organization scope (%s)', async organizationRole => {
    access.getEffectivePermissions.mockReturnValue(of({data: { ...allPermissions, organizationRole, organizationPermissions: ['ORG_VIEW_AUDIT_LOG'] }}));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')).toBe(true);
    expect(permissions.canShowActivityAuditNavigation()).toBe(organizationRole !== 'IT_SUPPORT_ADMIN');
    expect(permissions.hasAdministrationAccess()).toBe(organizationRole !== 'IT_SUPPORT_ADMIN');
    await firstValueFrom(permissions.activateProject('alpha'));
    expect(permissions.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')).toBe(false);
  });

  it.each([
    ['ORGANIZATION_MEMBER', true],
    ['MEMBER', false],
  ])('shows project and ticket navigation based on project grants for %s: %s', async (organizationRole, expected) => {
    access.getEffectivePermissions.mockReturnValue(of({data: {
      ...allPermissions,
      organizationRole,
      projectRoles: {
        alpha: {
          ...allPermissions.projectRoles['alpha'],
          effectiveProjectPermissions: expected ? ['PROJECT_VIEW'] : [],
        },
        beta: {
          ...allPermissions.projectRoles['beta'],
          effectiveProjectPermissions: expected ? ['PROJECT_VIEW', 'TICKET_VIEW'] : [],
        },
      },
    }}));
    await firstValueFrom(permissions.ensureLoaded());

    expect(permissions.canAccessProjects()).toBe(expected);
    expect(permissions.canShowProjectsNavigation()).toBe(expected);
    expect(permissions.canShowTicketsNavigation()).toBe(expected);
  });

  it.each([
    ['IT_SUPPORT_ADMIN', true, true, ['dashboard','create','mine','agents','categories','escalations','reports']],
    ['IT_SUPPORT_AGENT', true, false, ['dashboard','assigned','create','mine']],
    ['ORG_ADMIN', false, true, ['create','mine']],
    ['ORGANIZATION_MEMBER', false, false, ['create','mine']]
  ] as const)('scopes support for %s even with broad grants', async (organizationRole, work, all, links) => {
    access.getEffectivePermissions.mockReturnValue(of({data: { ...allPermissions, organizationRole,
      organizationPermissions: ['SUPPORT_WORK_QUEUE', 'SUPPORT_SUBMIT_REQUEST', 'SUPPORT_ASSIGN_AGENT', 'SUPPORT_ESCALATE'] }}));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.canWorkSupportQueue()).toBe(work);
    expect(permissions.canReviewSupportPerformance()).toBe(organizationRole === 'IT_SUPPORT_ADMIN');
    expect(permissions.canManageSupport('SUPPORT_ASSIGN_AGENT')).toBe(work);
    expect(permissions.canManageSupport('SUPPORT_ESCALATE')).toBe(work);
    expect(permissions.canViewSupportRequest('user')).toBe(true);
    expect(permissions.canViewSupportRequest('other')).toBe(all);
    expect(permissions.canViewSupportRequest('other', 'user')).toBe(work || all);
    expect(permissions.canWorkSupportRequest('other')).toBe(work && all);
    expect(permissions.canWorkSupportRequest('user')).toBe(work);
    for (const project of ['alpha', 'beta']) {
      await firstValueFrom(permissions.activateProject(project));
      expect(permissions.supportLinks().map(link => link.path)).toEqual(links);
      expect(permissions.canViewSupportRequest('user')).toBe(true);
      expect(permissions.canViewSupportRequest('other')).toBe(all);
    }
  });

  it('keeps request access for eligible viewers without granting queue access', async () => {
    access.getEffectivePermissions.mockReturnValue(of({data: {...allPermissions, organizationRole: 'ORGANIZATION_MEMBER',
      organizationPermissions: ['SUPPORT_SUBMIT_REQUEST'], projectRoles: {
        beta: {...allPermissions.projectRoles['beta'], projectRole: 'VIEWER', effectiveProjectPermissions: ['PROJECT_VIEW']}
      }}}));
    await firstValueFrom(permissions.activateProject('beta'));
    expect(permissions.canSubmitSupport()).toBe(true);
    expect(permissions.canViewSupportRequest('other')).toBe(false);
    expect(permissions.canWorkSupportQueue()).toBe(false);
  });

  it('does not give platform administrators automatic employee support access', async () => {
    access.getEffectivePermissions.mockReturnValue(of({data: {...allPermissions, platformSuperAdmin: true,
      organizationPermissions: ['SUPPORT_SUBMIT_REQUEST', 'SUPPORT_WORK_QUEUE']}}));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.supportLinks()).toEqual([]);
  });

  it('keeps organization oversight disabled without a queue grant', async () => {
    access.getEffectivePermissions.mockReturnValue(of({data: {...allPermissions, organizationRole: 'ORG_ADMIN'}}));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.supportLinks().map(link => link.path)).toEqual(['create', 'mine']);
    expect(permissions.canViewSupportRequest('other')).toBe(false);
  });

  it('keeps reports separate from organization-wide request visibility', async () => {
    access.getEffectivePermissions.mockReturnValue(of({data: {...allPermissions, organizationRole: 'ORG_ADMIN',
      organizationPermissions: ['SUPPORT_VIEW_REPORTS']}}));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.canReviewSupportPerformance()).toBe(true);
    expect(permissions.canViewSupportRequest('other')).toBe(false);
  });

  it('applies grants and revocations to a signed-in team member', async () => {
    await firstValueFrom(permissions.ensureLoaded());
    const grant = (organizationPermissions: string[]) => {
      access.getEffectivePermissions.mockReturnValue(of({ data: { ...allPermissions, organizationPermissions } }));
      return firstValueFrom(permissions.syncPermissions());
    };
    expect(await grant(['ORG_MANAGE_USERS', 'ORG_VIEW_AUDIT_LOG', 'SUPPORT_WORK_QUEUE'])).toBe(false);
    expect(permissions.canViewSupportQueue()).toBe(false);
    expect(permissions.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')).toBe(true);
    expect(await grant(['ORG_VIEW_AUDIT_LOG', 'SUPPORT_WORK_QUEUE', 'ORG_MANAGE_USERS'])).toBe(false);
    expect(await grant([])).toBe(true);
    expect(permissions.hasAdministrationAccess()).toBe(false);
    expect(permissions.canViewSupportQueue()).toBe(false);
    expect(auth.session()?.permissions).toEqual([]);
    expect(auth.session()?.accessToken).toBe('token');
  });

  it('applies organization role project grants only within assigned projects', async () => {
    await firstValueFrom(permissions.activateProject('beta'));
    access.getEffectivePermissions.mockReturnValue(of({data: {...allPermissions,
      organizationPermissions: ['ORG_MANAGE_USERS', 'TICKET_ASSIGN', 'TICKET_CREATE'],
      projectRoles: {...allPermissions.projectRoles, beta: {...allPermissions.projectRoles['beta'],
        effectiveProjectPermissions: ['PROJECT_VIEW']}}}}));
    expect(await firstValueFrom(permissions.syncPermissions())).toBe(true);
    expect(permissions.hasProjectPermission('beta', 'TICKET_ASSIGN')).toBe(true);
    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
    expect(permissions.hasProjectPermission('alpha', 'TICKET_ASSIGN')).toBe(false);
    const refreshed = permissions.effective()!;
    access.getEffectivePermissions.mockReturnValue(of({ data: { ...refreshed,
      projectRoles: { ...refreshed.projectRoles, beta: { ...refreshed.projectRoles['beta'],
        effectiveProjectPermissions: ['PROJECT_VIEW'] } } } }));
    await firstValueFrom(permissions.syncPermissions());
    expect(permissions.hasProjectPermission('beta', 'TICKET_ASSIGN')).toBe(true);
    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
    expect(permissions.hasProjectPermission('alpha', 'TICKET_ASSIGN')).toBe(false);
    expect(permissions.activeProject()?.projectId).toBe('beta');
  });

  it.each(['ORGANIZATION_MEMBER', 'IT_SUPPORT_AGENT', 'IT_SUPPORT_ADMIN', 'ORG_ADMIN'])(
    'honors project-scoped organization grants only for assigned memberships for %s', async organizationRole => {
      const beta = { ...allPermissions.projectRoles['beta'], projectRole: 'VIEWER',
        effectiveProjectPermissions: ['PROJECT_VIEW', 'TICKET_VIEW'] };
      access.getEffectivePermissions.mockReturnValue(of({ data: { ...allPermissions, organizationRole,
        organizationPermissions: ['PROJECT_MANAGE_MEMBERS', 'TICKET_EDIT', 'TICKET_CREATE'],
        projectRoles: { ...allPermissions.projectRoles, beta } } }));
      await firstValueFrom(permissions.ensureLoaded());
      expect(permissions.hasProjectPermission('alpha', 'PROJECT_MANAGE_MEMBERS')).toBe(true);
      expect(permissions.hasProjectPermission('beta', 'PROJECT_MANAGE_MEMBERS')).toBe(true);
      await firstValueFrom(permissions.activateProject('beta'));
      expect(permissions.hasProjectPermission('beta', 'TICKET_VIEW')).toBe(true);
      expect(permissions.hasProjectPermission('beta', 'TICKET_EDIT')).toBe(true);
      expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
      expect(permissions.hasProjectPermission('missing', 'TICKET_CREATE')).toBe(false);
    });

  it.each([
    ['ORG_ADMIN', ['ORG_ADMIN', 'IT_SUPPORT_ADMIN', 'IT_SUPPORT_AGENT', 'PROJECT_MANAGER', 'ORGANIZATION_MEMBER']],
    ['IT_SUPPORT_ADMIN', ['IT_SUPPORT_ADMIN', 'IT_SUPPORT_AGENT']],
    ['ORGANIZATION_MEMBER', []],
    ['IT_SUPPORT_AGENT', []],
  ] as const)('limits role assignment to the administrative scope of %s', async (organizationRole, roles) => {
    access.getEffectivePermissions.mockReturnValue(of({ data: { ...allPermissions, organizationRole,
      organizationPermissions: ['ORG_MANAGE_ROLES'] } }));
    await firstValueFrom(permissions.ensureLoaded());
    expect(permissions.assignableRoles()).toEqual(roles);
    await firstValueFrom(permissions.activateProject('alpha'));
    expect(permissions.assignableRoles()).toEqual([]);
  });

  it.each(['QA_ENGINEER', 'DEVELOPER'])('requires an explicit TICKET_CREATE grant in the active %s workspace', async projectRole => {
    const beta = { ...allPermissions.projectRoles['beta'], projectRole,
      effectiveProjectPermissions: ['PROJECT_VIEW', 'TICKET_VIEW'] };
    access.getEffectivePermissions.mockReturnValue(of({ data: { ...allPermissions,
      projectRoles: { ...allPermissions.projectRoles, beta } } }));
    await firstValueFrom(permissions.activateProject('beta'));
    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(false);
    expect(permissions.hasProjectPermission('beta', 'TICKET_ASSIGN')).toBe(false);
    expect(permissions.hasProjectPermission('alpha', 'TICKET_CREATE')).toBe(false);
  });

  it('shows ticket creation when the assigned project role has TICKET_CREATE', async () => {
    const beta = { ...allPermissions.projectRoles['beta'], effectiveProjectPermissions: ['PROJECT_VIEW', 'TICKET_VIEW', 'TICKET_CREATE'] };
    access.getEffectivePermissions.mockReturnValue(of({ data: { ...allPermissions, projectRoles: { ...allPermissions.projectRoles, beta } } }));
    await firstValueFrom(permissions.activateProject('beta'));

    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
    expect(permissions.canCreateTicket('beta')).toBe(true);
    expect(permissions.canCreateTicket()).toBe(true);
  });

  it('does not allow organization admins to create tickets despite project-level grants', async () => {
    const beta = { ...allPermissions.projectRoles['beta'], effectiveProjectPermissions: ['PROJECT_VIEW', 'TICKET_VIEW', 'TICKET_CREATE'] };
    auth.setSession({ ...auth.session()!, orgRole: 'ORG_ADMIN' });
    access.getEffectivePermissions.mockReturnValue(of({ data: {
      ...allPermissions,
      organizationRole: 'ORG_ADMIN',
      projectRoles: { ...allPermissions.projectRoles, beta },
    } }));
    await firstValueFrom(permissions.activateProject('beta'));

    expect(auth.session()?.orgRole).toBe('ORG_ADMIN');
    expect(permissions.activeProject()?.assignedRoleCode).toBe('DEVELOPER');
    expect(permissions.hasProjectPermission('beta', 'TICKET_CREATE')).toBe(true);
    expect(permissions.canCreateTicket('beta')).toBe(false);
    expect(permissions.canCreateTicket()).toBe(false);
  });

  it('rejects project IDs that are not in the backend membership response', async () => {
    await expect(firstValueFrom(permissions.activateProject('outside-org'))).rejects.toThrow('not a member');
    expect(permissions.activeProject()).toBeNull();
    expect(access.getEffectivePermissions).toHaveBeenCalledTimes(1);
  });
});
