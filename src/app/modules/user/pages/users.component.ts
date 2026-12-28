import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, switchMap, tap } from 'rxjs';
import { Team } from '../../organization/models/team.model';
import { Department } from '../../organization/models/department.model';
import { OrganizationRole, UserDetail, UserDirectoryStats, UserStatus, UserSummary } from '../models/user.model';
import { AccessControlService } from '../../../core/services/access-control.service';
import { DepartmentService } from '../../organization/services/department.service';
import { InvitationService } from '../../auth/services/invitation.service';
import { TeamService } from '../../organization/services/team.service';
import { UserService } from '../services/user.service';
import { AuthStore } from '../../../core/services/auth-store.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

const organizationRoles: OrganizationRole[] = [
  'ORG_ADMIN',
  'IT_SUPPORT_ADMIN',
  'IT_SUPPORT_AGENT',
  'PROJECT_MANAGER',
  'ORGANIZATION_MEMBER',
];
const userStatuses: UserStatus[] = ['ACTIVE', 'DEACTIVATED'];

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './users.component.html',
  styleUrl: './users.component.scss'
})
export class UsersComponent implements OnInit {
  readonly roles = organizationRoles;
  readonly statuses = userStatuses;
  readonly users = signal<UserSummary[]>([]);
  readonly stats = signal<UserDirectoryStats | null>(null);
  readonly departments = signal<Department[]>([]);
  readonly user = signal<UserDetail | null>(null);
  readonly userId: string;
  readonly section: string;
  readonly teams = signal<Team[]>([]);
  readonly search = signal('');
  readonly departmentFilter = signal('');
  readonly statusFilter = signal('');
  readonly roleFilter = signal('');
  readonly page = signal(0);
  readonly totalPages = signal(1);
  readonly showInvite = signal(false);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly resendableInvitation = signal<string | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly inviteForm;
  readonly profileForm;
  readonly roleForm;

  constructor(
    fb: FormBuilder,
    route: ActivatedRoute,
    private usersApi: UserService,
    private invitations: InvitationService,
    private departmentsApi: DepartmentService,
    private teamsApi: TeamService,
    private accessControl: AccessControlService,
    readonly permissions: PermissionStore,
    readonly auth: AuthStore,
  ) {
    this.userId = route.snapshot.paramMap.get('userId') || '';
    this.section = route.snapshot.queryParamMap?.get('section') || '';
    this.inviteForm = fb.nonNullable.group({
      fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      email: ['', [Validators.required, Validators.email]],
      orgRole: ['ORGANIZATION_MEMBER' as OrganizationRole, Validators.required],
      departmentId: [''],
      jobTitle: ['', Validators.maxLength(100)],
    });
    this.profileForm = fb.nonNullable.group({
      fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      departmentId: [''],
      jobTitle: ['', Validators.maxLength(100)],
      phoneNumber: ['', Validators.maxLength(30)],
    });
    this.roleForm = fb.nonNullable.group({ orgRole: ['ORGANIZATION_MEMBER' as OrganizationRole, Validators.required] });
  }

  ngOnInit(): void {
    this.departmentsApi.getDepartments().subscribe({ next: response => this.departments.set(response.data || []) });
    if (this.userId) {
      this.loadUser();
      if (this.section === "teams" && this.canManageUsers() && this.canManageTeams()) {
        this.teamsApi.getTeams().subscribe({ next: ({ data }) => this.teams.set(data),
          error: error => this.error.set(error?.error?.message || "Unable to load organization teams.") });
      }
    }
    else {
      if (this.canManageUsers()) this.loadStats();
      this.loadUsers();
    }
  }

  canManageTeams(): boolean { return this.permissions.hasOrganizationPermission("ORG_MANAGE_TEAMS"); }
  canManageUsers(): boolean { return this.permissions.hasOrganizationPermission('ORG_MANAGE_USERS'); }
  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  canChangeRole(): boolean {
    const current = this.user()?.orgRole;
    const roles = this.permissions.assignableRoles();
    return roles.length > 0 && (!current || current === 'ORGANIZATION_MEMBER' || roles.includes(current));
  }
  inviteRoles(): string[] {
    const assignableRoles = this.permissions.assignableRoles();
    if (!assignableRoles.length) return ['ORGANIZATION_MEMBER'];
    return organizationRoles.filter(role => assignableRoles.includes(role));
  }
  canManageRoles(): boolean { return this.permissions.hasOrganizationPermission('ORG_MANAGE_ROLES'); }
  roleLabel(role: string): string {
    if (role === 'PROJECT_MANAGER') return 'Project Admin';
    return role.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
  }

  canAccessRemoval(): boolean {
    return this.auth.session()?.orgRole === 'ORG_ADMIN' && this.canManageUsers();
  }

  removalBlock(user: UserSummary): string {
    if (user.id === this.auth.session()?.userId) return 'You cannot remove your own account.';
    if (user.orgRole === 'PLATFORM_ADMIN') return 'Platform Admin accounts are protected.';
    if (user.status === 'DEACTIVATED') return 'This user is already deactivated.';
    if (user.orgRole === 'ORG_ADMIN' && user.status === 'ACTIVE' && this.stats()?.orgAdmins === 1) {
      return 'The organization must retain an active admin.';
    }
    return '';
  }

  removeUser(user: UserSummary): void {
    if (!this.canAccessRemoval() || this.removalBlock(user) || this.saving() || this.loading() ||
        !confirm('Are you sure you want to remove this user from the organization?')) return;

    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.usersApi.updateStatus(user.id, { status: 'DEACTIVATED' })
      .pipe(finalize(() => this.saving.set(false))).subscribe({
        next: response => {
          if (!response.success || response.data?.status !== 'DEACTIVATED') {
            this.error.set(response.message || 'Unable to remove this user.');
            return;
          }
          this.users.update(users => users.map(item => item.id === user.id ? response.data : item));
          this.notice.set(user.fullName + ' was deactivated.');
          if (this.userId) {
            this.user.set(response.data);
            this.resendableInvitation.set(null);
          } else {
            this.loadUsers();
            this.loadStats();
          }
        },
        error: error => this.error.set(error?.error?.message || 'Unable to remove this user.'),
      });
  }

  private loadStats(): void {
    this.usersApi.getStats().subscribe({
      next: response => this.stats.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load user statistics.'),
    });
  }

  loadUsers(): void {
    this.loading.set(true);
    this.error.set('');
    this.usersApi.getUsers({
      search: this.search() || undefined,
      departmentId: this.departmentFilter() || undefined,
      role: this.roleFilter() || undefined,
      status: this.statusFilter() || undefined,
      page: this.page(),
      size: 20,
      sort: 'fullName,asc',
    }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => { this.users.set(response.data?.content || []); this.totalPages.set(Math.max(response.data?.totalPages || 1, 1)); },
      error: error => this.error.set(error?.error?.message || 'Unable to load organization users.'),
    });
  }

  changePage(delta: number): void { this.page.update(page => Math.max(0, page + delta)); this.loadUsers(); }

  invite(): void {
    if (!this.inviteRoles().includes(this.inviteForm.controls.orgRole.value) || !this.canManageUsers() || this.inviteForm.invalid || this.saving()) {
      this.inviteForm.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.inviteForm.getRawValue();
    this.invitations.create({
      fullName: value.fullName,
      email: value.email,
      orgRole: value.orgRole,
      departmentId: value.departmentId || undefined,
      jobTitle: value.jobTitle || undefined,
    }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.showInvite.set(false);
        this.inviteForm.reset({ fullName: '', email: '', orgRole: 'ORGANIZATION_MEMBER', departmentId: '', jobTitle: '' });
        this.notice.set('User account created and active. Temporary credentials were emailed to the user.');
        this.loadUsers();
        if (this.canManageUsers()) this.usersApi.getStats().subscribe({ next: response => this.stats.set(response.data) });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to invite this user.'),
    });
  }

  loadUser(): void {
    this.loading.set(true);
    this.usersApi.getUser(this.userId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const user = response.data;
        this.user.set(user);
        this.loadResendableInvitation();
        this.profileForm.patchValue({ fullName: user.fullName, departmentId: user.departmentId || '', jobTitle: user.jobTitle || '', phoneNumber: user.phoneNumber || '' });
        if (user.orgRole) this.roleForm.patchValue({ orgRole: user.orgRole });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load user details.'),
    });
  }

  private loadResendableInvitation(): void {
    this.resendableInvitation.set(null);
    if (!this.canManageUsers() || this.user()?.status !== 'ACTIVE' || this.userId === this.auth.session()?.userId) return;
    this.invitations.getResendableInvitation(this.userId).subscribe({
      next: response => this.resendableInvitation.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to check whether temporary credentials can be resent.'),
    });
  }

  resendCredentials(): void {
    const invitationId = this.resendableInvitation();
    if (!invitationId || !this.canManageUsers() || this.saving() ||
        !confirm('Generate a new temporary password and email it to this user?')) return;
    this.saving.set(true);
    this.error.set('');
    this.invitations.resend(invitationId).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => this.notice.set('New temporary credentials were emailed to the user.'),
      error: error => this.error.set(error?.error?.message || 'Unable to resend temporary credentials.'),
    });
  }

  changeDepartment(user: UserDetail, departmentId: string): void {
    const department = this.departments().find(item => item.id === departmentId);
    if (!this.canManageUsers() || this.saving() || user.id !== this.userId ||
        (departmentId && !department) || (departmentId || null) === user.departmentId) return;
    if (!confirm("Move " + user.fullName + " from " + (user.departmentName || "no department") +
        " to " + (department?.name || "no department") + "?")) return;
    this.saving.set(true);
    this.error.set("");
    this.notice.set("");
    this.usersApi.updateUser(user.id, { fullName: user.fullName, departmentId: departmentId || null,
      jobTitle: user.jobTitle || undefined, phoneNumber: user.phoneNumber || undefined }).pipe(
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: ({ data }) => { this.user.set(data); this.notice.set("Employee department updated."); this.loadUser(); },
      error: error => this.error.set(error?.error?.message || "Unable to update the employee department."),
    });
  }

  availableTeams(user: UserDetail): Team[] {
    return this.teams().filter(team => !user.teams.some(membership => membership.teamId === team.id));
  }

  updateTeamMembership(user: UserDetail, destinationId: string | null, sourceId: string | null): void {
    if (!this.canManageUsers() || !this.canManageTeams() || this.saving() || this.loading() || user.id !== this.userId) return;
    const destination = this.availableTeams(user).find(team => team.id === destinationId);
    const source = user.teams.find(team => team.teamId === sourceId);
    if (destinationId === "" || (destinationId && (!destination || user.status !== "ACTIVE")) ||
        (sourceId && !source) || (!destination && !source)) return;
    if (source) {
      const message = destination ? "Transfer " + user.fullName + " from " + source.teamName + " to " + destination.name + "?"
        : "Remove " + user.fullName + " from " + source.teamName + "?";
      if (!confirm(message)) return;
    }
    this.saving.set(true);
    this.notice.set("");
    this.error.set("");
    let destinationAdded = false;
    const add = destination ? this.teamsApi.addMember(destination.id, { userId: user.id, teamLead: false }).pipe(
      tap(() => destinationAdded = true),
    ) : null;
    const removeFrom = (teamId: string) => this.teamsApi.removeMember(teamId, user.id);
    const operation = source ? (add ? add.pipe(switchMap(() => removeFrom(source.teamId))) : removeFrom(source.teamId)) : add;
    if (!operation) { this.saving.set(false); return; }
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.notice.set(source && destination ? "Employee transferred between teams." : destination ? "Employee added to the team." : "Employee removed from the team.");
        this.loadUser();
      },
      error: error => {
        const message = error?.error?.message;
        this.error.set(destinationAdded && source && destination
          ? "Transfer incomplete. Added to " + destination.name + " but could not remove from " + source.teamName + "." + (message ? " " + message : "")
          : message || "Unable to update team membership. Review the refreshed memberships before retrying.");
        this.loadUser();
      },
    });
  }

  saveProfile(): void {
    if (!this.canManageUsers() || this.profileForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    const value = this.profileForm.getRawValue();
    const current = this.user();
    if (current && (value.departmentId || null) !== current.departmentId &&
        !confirm("Change the department for " + current.fullName + "?")) { this.saving.set(false); return; }
    this.usersApi.updateUser(this.userId, { ...value, departmentId: value.departmentId || null }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.user.set(response.data); this.notice.set('User profile updated.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to update user profile.'),
    });
  }

  saveRole(): void {
    const orgRole = this.roleForm.controls.orgRole.value;
    if (!this.canChangeRole() || !this.permissions.assignableRoles().includes(orgRole) || !this.canManageRoles() || !this.userId || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.accessControl.assignOrgRole(this.userId, { orgRole }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        this.notice.set('Organization role updated.');
        this.loadUser();
        if (this.userId === this.auth.session()?.userId) {
          this.permissions.reload().subscribe({ error: () => this.error.set('Unable to refresh effective permissions.') });
        }
      },
      error: error => this.error.set(error?.error?.message || 'Unable to update organization role.'),
    });
  }

  toggleStatus(user: UserDetail): void {
    if (!this.canManageUsers() || user.id === this.auth.session()?.userId) return;
    const nextStatus: UserStatus = user.status === 'DEACTIVATED' ? 'ACTIVE' : 'DEACTIVATED';
    if (!confirm(`${nextStatus === 'DEACTIVATED' ? 'Deactivate' : 'Activate'} ${user.fullName}?`)) return;
    const reason = nextStatus === 'DEACTIVATED' ? prompt('Reason for deactivation (optional):') || undefined : undefined;
    this.saving.set(true);
    this.usersApi.updateStatus(user.id, { status: nextStatus, reason }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.user.set(response.data); this.notice.set(`User ${nextStatus === 'ACTIVE' ? 'activated' : 'deactivated'}.`); },
      error: error => this.error.set(error?.error?.message || 'Unable to update account status.'),
    });
  }
}
