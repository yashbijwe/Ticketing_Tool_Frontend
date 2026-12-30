import { Injectable, computed, signal } from '@angular/core';
import { Observable, map, of, switchMap, tap, throwError } from 'rxjs';
import { EffectivePermissions } from '../models/access-control.model';
import { AccessControlService } from './access-control.service';
import { AuthStore } from './auth-store.service';

const ACTIVE_PROJECT_KEY = 'sumpositive_active_project_id';

export interface ActiveProjectContext {
  userId: string;
  organizationId: string;
  projectId: string;
  projectName: string;
  projectKey: string;
  assignedRoleId: string | null;
  assignedRoleCode: string;
  effectiveProjectPermissions: string[];
}

@Injectable({ providedIn: 'root' })
export class PermissionStore {
  private readonly loaded = signal<EffectivePermissions | null>(null);
  private activationSequence = 0;
  readonly activeProject = signal<ActiveProjectContext | null>(null);
  readonly effective = computed(() => {
    const effective = this.loaded();
    const session = this.auth.session();
    return effective && session && effective.userId === session.userId && effective.organizationId === session.organizationId
      ? effective : null;
  });
  readonly platformSuperAdmin = computed(() => this.effective()?.platformSuperAdmin ?? false);
  readonly organizationPermissions = computed(() => this.platformSuperAdmin() ? [] : this.effective()?.organizationPermissions ?? []);
  readonly projectRoles = computed(() => this.platformSuperAdmin() ? {} : this.effective()?.projectRoles ?? {});

  constructor(private access: AccessControlService, private auth: AuthStore) {}

  ensureLoaded(): Observable<EffectivePermissions> {
    const cached = this.effective();
    if (cached) return of(cached);
    const session = this.auth.session();
    if (!session?.userId || !session.organizationId) {
      return throwError(() => new Error('An authenticated organization session is required.'));
    }
    return this.access.getEffectivePermissions(session.userId).pipe(
      map(({ data }) => {
        const current = this.auth.session();
        if (!data || data.userId !== session.userId || data.organizationId !== session.organizationId ||
            current?.userId !== session.userId || current.organizationId !== session.organizationId) {
          throw new Error('Effective permissions do not match the authenticated organization and user.');
        }
        return data;
      }),
      tap(data => this.loaded.set(data)),
    );
  }

  // Compare grants as sets so a different response order never interrupts work.
  private grants(data: EffectivePermissions): Set<string> {
    const grants = new Set(data.organizationPermissions);
    grants.add('role:' + data.organizationRole);
    grants.add('platform:' + data.platformSuperAdmin);
    for (const [id, project] of Object.entries(data.projectRoles)) {
      grants.add(id + ':role:' + project.projectRole);
      for (const code of project.effectiveProjectPermissions) grants.add(id + ':' + code);
    }
    return grants;
  }

  syncPermissions(): Observable<boolean> {
    const previous = this.effective();
    const sequence = this.activationSequence;
    if (!previous) return of(false);
    return this.access.getEffectivePermissions(previous.userId).pipe(map(({ data }) => {
      if (sequence !== this.activationSequence || previous !== this.effective() ||
          data.userId !== previous.userId || data.organizationId !== previous.organizationId) return false;
      const before = this.grants(previous);
      const after = this.grants(data);
      const revoked = [...before].some(code => !after.has(code));
      if (!revoked && before.size === after.size) return false;
      const active = this.activeProject();
      if (active) {
        const membership = data.projectRoles[active.projectId];
        if (membership?.projectId !== active.projectId) this.clearActiveProject();
        else this.activeProject.set({
          ...active, projectName: membership.projectName, projectKey: membership.projectKey,
          assignedRoleCode: membership.projectRole, assignedRoleId: membership.roleId ?? null,
          effectiveProjectPermissions: [...membership.effectiveProjectPermissions]
        });
      }
      this.loaded.set(data);
      const session = this.auth.session();
      if (session) this.auth.setSession({ ...session, orgRole: data.organizationRole ?? session.orgRole,
        permissions: [...data.organizationPermissions] });
      return revoked;
    }));
  }

  clear(): void { ++this.activationSequence; this.loaded.set(null); this.activeProject.set(null); }

  clearActiveProject(): void {
    ++this.activationSequence;
    this.activeProject.set(null);
    localStorage.removeItem(ACTIVE_PROJECT_KEY);
  }

  reload(): Observable<EffectivePermissions> {
    this.clear();
    return this.ensureLoaded();
  }

  activateProject(projectId: string): Observable<ActiveProjectContext> {
    const activationId = ++this.activationSequence;
    const requestId = this.auth.session()?.userId;
    const organizationId = this.auth.session()?.organizationId;
    if (!requestId || !organizationId || !projectId) {
      return throwError(() => new Error('An authenticated project membership is required.'));
    }
    return this.access.getEffectivePermissions(requestId).pipe(
      map(({data}) => {
        if (data.userId !== requestId || data.organizationId !== organizationId) throw new Error("Invalid project session.");
        return data;
      }),
      switchMap(permissions => this.resolveProject(projectId, permissions, requestId, organizationId, activationId)),
    );
  }

  restoreActiveProject(): Observable<ActiveProjectContext | null> {
    const restoreId = ++this.activationSequence;
    const requestedProjectId = localStorage.getItem(ACTIVE_PROJECT_KEY);
    return this.ensureLoaded().pipe(
      switchMap(permissions => {
        if (restoreId !== this.activationSequence) return of(null);
        const projectId = requestedProjectId;
        if (!projectId) {
          this.activeProject.set(null);
          localStorage.removeItem(ACTIVE_PROJECT_KEY);
          return of(null);
        }
        const session = this.auth.session();
        if (!session?.userId || !session.organizationId) return of(null);
        this.activeProject.set(null);
        return this.resolveProject(projectId, permissions, session.userId, session.organizationId, restoreId);
      }),
    );
  }

  private resolveProject(
    projectId: string,
    permissions: EffectivePermissions,
    userId: string,
    organizationId: string,
    activationId: number,
  ): Observable<ActiveProjectContext> {
    const membership = permissions.projectRoles[projectId];
    if (!membership || membership.projectId !== projectId) {
      return throwError(() => new Error('You are not a member of this project.'));
    }
    return this.access.getEffectivePermissions(userId, projectId).pipe(
      map(({ data }) => {
        const current = this.auth.session();
        const assignedProject = data?.projectRoles?.[projectId];
        if (!data || data.userId !== userId || data.organizationId !== organizationId ||
            current?.userId !== userId || current.organizationId !== organizationId ||
            assignedProject?.projectId !== projectId || assignedProject.projectRole !== membership.projectRole ||
            !Array.isArray(assignedProject.effectiveProjectPermissions)) {
          throw new Error('The project membership could not be validated. Refresh your project assignments and try again.');
        }
        if (activationId !== this.activationSequence) {
          throw new Error('A newer project selection is being applied.');
        }
        const context: ActiveProjectContext = {
          userId,
          organizationId,
          projectId,
          projectName: assignedProject.projectName,
          projectKey: assignedProject.projectKey,
          assignedRoleId: assignedProject.roleId ?? null,
          assignedRoleCode: assignedProject.projectRole,
          effectiveProjectPermissions: [...assignedProject.effectiveProjectPermissions],
        };
        this.loaded.set(permissions);
        this.activeProject.set(context);
        localStorage.setItem(ACTIVE_PROJECT_KEY, projectId);
        return context;
      }),
    );
  }

  workspaceRoute(): string[] {
    const active = this.activeProject();
    return active && this.hasProjectPermission(active.projectId, 'PROJECT_VIEW')
      ? ['/projects', active.projectId]
      : ['/my-work'];
  }

  canCreateProject(): boolean {
    return !this.platformSuperAdmin() && this.hasOrganizationPermission('ORG_CREATE_PROJECT');
  }

  canAccessProjects(): boolean {
    return this.canCreateProject() || this.hasAnyProjectPermission('PROJECT_VIEW');
  }

  canShowProjectsNavigation(): boolean {
    return this.canAccessProjects();
  }

  canShowTicketsNavigation(): boolean {
    return this.hasAnyProjectPermission('TICKET_VIEW');
  }

  // Support follows the authenticated organization, even inside a project workspace.
  canSubmitSupport(): boolean {
    const access = this.effective();
    if (!access || access.platformSuperAdmin || access.organizationRole === 'PLATFORM_ADMIN') return false;
    return this.hasOrganizationPermission('SUPPORT_SUBMIT_REQUEST') ||
      ['ORG_ADMIN', 'IT_SUPPORT_ADMIN', 'IT_SUPPORT_AGENT'].includes(access.organizationRole ?? '');
  }

  canAccessSupport(): boolean {
    return this.canSubmitSupport() || this.canViewSupportQueue();
  }

  canViewSupportQueue(): boolean {
    return this.hasOrganizationPermission('SUPPORT_WORK_QUEUE') &&
      ['IT_SUPPORT_ADMIN', 'IT_SUPPORT_AGENT', 'ORG_ADMIN'].includes(this.effective()?.organizationRole ?? '');
  }

  isSupportAdmin(): boolean {
    return this.canViewSupportQueue() && this.effective()?.organizationRole === 'IT_SUPPORT_ADMIN';
  }

  canViewAllSupport(): boolean {
    return this.canViewSupportQueue() && (this.effective()?.organizationRole !== 'IT_SUPPORT_AGENT'
      || this.hasOrganizationPermission('SUPPORT_VIEW_ALL'));
  }

  canReviewSupportPerformance(): boolean {
    return this.isSupportAdmin() || (this.hasOrganizationPermission('SUPPORT_VIEW_REPORTS') &&
      ['ORG_ADMIN', 'IT_SUPPORT_AGENT'].includes(this.effective()?.organizationRole ?? ''));
  }

  canWorkSupportQueue(): boolean {
    return this.canViewSupportQueue() && this.effective()?.organizationRole !== 'ORG_ADMIN';
  }

  canManageSupport(permission: 'SUPPORT_ASSIGN_AGENT' | 'SUPPORT_ESCALATE'): boolean {
    return this.canWorkSupportQueue() && this.hasOrganizationPermission(permission);
  }

  canWorkSupportRequest(assignedAgentId?: string): boolean {
    return this.isSupportAdmin() || (this.canWorkSupportQueue() && !!assignedAgentId &&
      assignedAgentId === this.effective()?.userId);
  }

  canViewSupportRequest(requesterId?: string, assignedAgentId?: string): boolean {
    return this.canViewAllSupport() || this.canWorkSupportRequest(assignedAgentId) ||
      (!!requesterId && requesterId === this.effective()?.userId && this.canSubmitSupport());
  }

  readonly supportLinks = computed(() => {
    const links: { path: string; label: string }[] = [];
    if (this.canWorkSupportQueue()) links.push({ path: 'dashboard', label: 'Support Dashboard' });
    if (this.canWorkSupportQueue() && !this.isSupportAdmin())
      links.push({ path: 'assigned', label: 'Assigned Requests' });
    if (this.canSubmitSupport()) links.push(
      { path: 'create', label: 'Raise Request' },
      { path: 'mine', label: 'IT Support Requests' });
    if (this.isSupportAdmin()) links.push(
      { path: 'agents', label: 'Manage Agents' },
      { path: 'categories', label: 'Categories' },
      { path: 'escalations', label: 'Escalations' });
    if (this.canReviewSupportPerformance()) links.push({ path: 'reports', label: 'Support Reports' });
    return links;
  });

  assignableRoles(): string[] {
    if (!this.hasOrganizationPermission('ORG_MANAGE_ROLES')) return [];
    switch (this.effective()?.organizationRole) {
      case 'IT_SUPPORT_ADMIN': return ['IT_SUPPORT_ADMIN', 'IT_SUPPORT_AGENT'];
      case 'ORG_ADMIN': return [
        'ORG_ADMIN',
        'IT_SUPPORT_ADMIN',
        'IT_SUPPORT_AGENT',
        'PROJECT_MANAGER',
        'ORGANIZATION_MEMBER',
      ];
      default: return [];
    }
  }

  hasOrganizationPermission(permission: string): boolean {
    return (permission.startsWith('SUPPORT_') || (permission.startsWith('ORG_') && !this.activeProject()))
      && this.organizationPermissions().includes(permission);
  }

  canShowActivityAuditNavigation(): boolean {
    return this.effective()?.organizationRole !== 'IT_SUPPORT_ADMIN'
      && this.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG');
  }

  hasPlatformPermission(permission: string): boolean {
    if (permission === 'PLATFORM_VIEW_AUDIT' && this.auth.orgRole() !== 'PLATFORM_ADMIN') return false;
    return this.platformSuperAdmin() && (this.effective()?.organizationPermissions.includes(permission) ?? false);
  }

  hasProjectPermission(projectId: string, permission: string): boolean {
    const active = this.activeProject();
    if (!/^(PROJECT_|TICKET_)/.test(permission) || (active && active.projectId !== projectId)) return false;
    const project = this.projectRoles()[projectId];
    if (project?.projectId !== projectId) return false;
    const grants = active?.effectiveProjectPermissions ?? project.effectiveProjectPermissions;
    return grants.includes(permission) || this.organizationPermissions().includes(permission);
  }

  canCreateTicket(projectId?: string | null): boolean {
    if (this.effective()?.organizationRole === 'ORG_ADMIN') return false;
    return projectId
      ? this.hasProjectPermission(projectId, 'TICKET_CREATE')
      : this.hasAnyProjectPermission('TICKET_CREATE');
  }

  canDeleteTicket(projectId: string): boolean {
    const organizationRole = this.effective()?.organizationRole;
    const projectRole = this.projectRoles()[projectId]?.projectRole;
    return organizationRole === 'ORG_ADMIN' || organizationRole === 'PROJECT_MANAGER' ||
      projectRole === 'PROJECT_ADMIN' || projectRole === 'PROJECT_MANAGER';
  }

  hasAnyProjectPermission(permission: string): boolean {
    return Object.keys(this.projectRoles()).some(id => this.hasProjectPermission(id, permission));
  }

  projectSettingsAllowed(projectId: string): boolean {
    return this.hasProjectPermission(projectId, 'PROJECT_EDIT_SETTINGS');
  }

  hasAdministrationAccess(): boolean {
    if (this.platformSuperAdmin()) return true;
    if (this.activeProject()) return false;
    if (this.effective()?.organizationRole === 'IT_SUPPORT_ADMIN') return false;
    return this.organizationPermissions().some(permission =>
      permission === 'ORG_EDIT_SETTINGS' ||
      permission === 'ORG_MANAGE_USERS' ||
      permission === 'ORG_MANAGE_TEAMS' ||
      permission === 'ORG_MANAGE_ROLES' ||
      (permission === 'ORG_VIEW_AUDIT_LOG' && this.hasOrganizationPermission(permission))
    );
  }
}
