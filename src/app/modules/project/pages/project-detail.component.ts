import { PROJECT_ROLES, isProjectRole } from '../models/project.model';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { combineLatest } from 'rxjs';
import { finalize } from 'rxjs';
import { ProjectAnalytics } from '../../dashboard/models/dashboard.model';
import { ProjectDetail, ProjectMember, ProjectRole } from '../models/project.model';
import { TicketStatus } from '../../ticket/models/ticket.model';
import { DashboardService } from '../../dashboard/services/dashboard.service';
import { PlatformService } from '../../platform/services/platform.service';
import { ProjectMemberService } from '../services/project-member.service';
import { ProjectService } from '../services/project.service';
import { TicketService } from '../../ticket/services/ticket.service';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface TicketRow { id: string; ticketKey: string; title: string; type: string; status: TicketStatus; priority: string; assignee?: { id: string; fullName: string }; reporter?: { id: string; fullName: string }; dueDate?: string; createdAt?: string; updatedAt?: string; }
interface UserOption { id: string; fullName: string; email: string; status: string; orgRole: string | null; }

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './project-detail.component.html',
  styleUrl: './project-detail.component.scss'
})
export class ProjectDetailComponent implements OnInit {
  projectId: string;
  private readonly destroyRef = inject(DestroyRef);
  private projectRequestVersion = 0;
  readonly tab = signal('Overview');
  readonly project = signal<ProjectDetail | null>(null);
  readonly tickets = signal<TicketRow[]>([]);
  readonly members = signal<ProjectMember[]>([]);
  readonly activeUsers = signal<UserOption[]>([]);
  readonly analytics = signal<ProjectAnalytics | null>(null);
  readonly analyticsError = signal('');
  readonly analyticsLoading = signal(false);
  analyticsFrom = '';
  analyticsTo = '';
  readonly newMemberId = signal('');
  readonly newMemberRole = signal<ProjectRole>('DEVELOPER');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly boardStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'RESOLVED', 'CLOSED'];
  readonly ticketSearch = signal('');
  readonly ticketStatusFilter = signal('');
  readonly ticketPriorityFilter = signal('');
  readonly ticketTypeFilter = signal('');
  readonly ticketAssigneeFilter = signal('');
  readonly projectRoles: ProjectRole[] = [...PROJECT_ROLES];

  constructor(
    private route: ActivatedRoute,
    private projects: ProjectService,
    private ticketService: TicketService,
    private memberService: ProjectMemberService,
    private userService: UserService,
    private dashboard: DashboardService,
    private platform: PlatformService,
    readonly permission: PermissionStore,
  ) {
    this.projectId = route.snapshot.paramMap.get('projectId') || '';
    const routeTab = route.snapshot.data['tab'];
    if (routeTab) this.tab.set(routeTab);
  }

  ngOnInit(): void {
    combineLatest([this.route.paramMap, this.route.data]).pipe(takeUntilDestroyed(this.destroyRef)).subscribe(([params, data]) => {
      const nextProjectId = params.get('projectId') || '';
      if (nextProjectId !== this.projectId) {
        this.projectId = nextProjectId;
        this.projectRequestVersion++;
      }
      this.tab.set(data['tab'] || 'Overview');
      this.clearProjectData();
      this.loadWorkspaceData();
    });
  }

  private loadWorkspaceData(): void {
    this.loadProject();
    if (this.canViewTickets()) {
      this.loadTickets();
      if (this.tab() === 'Overview') this.loadAnalytics();
    }
    if (this.tab() === 'Members' || this.tab() === 'Tickets') this.loadMembers();
  }

  private clearProjectData(): void {
    this.project.set(null);
    this.tickets.set([]);
    this.members.set([]);
    this.activeUsers.set([]);
    this.analytics.set(null);
    this.analyticsError.set('');
    this.error.set('');
    this.notice.set('');
    this.loading.set(false);
    this.saving.set(false);
    this.analyticsLoading.set(false);
    this.ticketSearch.set('');
    this.ticketStatusFilter.set('');
    this.ticketPriorityFilter.set('');
    this.ticketTypeFilter.set('');
    this.ticketAssigneeFilter.set('');
    this.projectRoles.splice(0, this.projectRoles.length, ...PROJECT_ROLES);
  }

  loadAnalytics(): void {
    if (!this.canViewTickets() || this.analyticsLoading()) return;
    if (this.analyticsFrom && this.analyticsTo && this.analyticsFrom > this.analyticsTo) {
      this.analyticsError.set('The end date must be on or after the start date.');
      return;
    }
    this.analyticsError.set('');
    this.analyticsLoading.set(true);
    const projectId = this.projectId;
    const requestVersion = this.projectRequestVersion;
    this.dashboard.getProject(projectId, {
      startDate: this.analyticsFrom || undefined,
      endDate: this.analyticsTo || undefined,
    }).pipe(finalize(() => { if (requestVersion === this.projectRequestVersion) this.analyticsLoading.set(false); })).subscribe({
      next: response => { if (requestVersion === this.projectRequestVersion) this.analytics.set(response.data); },
      error: error => { if (requestVersion === this.projectRequestVersion) this.analyticsError.set(error?.error?.message || 'Unable to load project analytics.'); },
    });
  }

  canManageMembers(): boolean { return this.permission.hasProjectPermission(this.projectId, 'PROJECT_MANAGE_MEMBERS'); }
  completion(): number {
    const metrics = this.project()?.ticketMetrics;
    if (!metrics || !metrics.totalTickets) return 0;
    return Math.round(((metrics.resolvedTickets + metrics.closedTickets) / metrics.totalTickets) * 100);
  }
  ticketsFor(status: string): TicketRow[] { return this.tickets().filter(ticket => ticket.status === status); }
  statusLabel(status: string): string { return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }
  roleLabel(role: string): string { return role.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }
  organizationRoleLabel(member: ProjectMember): string | null {
    const orgRole = member.orgRole ?? this.activeUsers().find(user => user.id === member.userId)?.orgRole;
    return orgRole ? this.roleLabel(orgRole) : null;
  }

  canViewTickets(): boolean { return this.permission.hasProjectPermission(this.projectId, 'TICKET_VIEW'); }
  canAssignRoles(): boolean {
    return this.permission.hasProjectPermission(this.projectId, 'PROJECT_ASSIGN_ROLES');
  }
  canAddMembers(): boolean {
    return this.canManageMembers() && this.canAssignRoles();
  }

  loadProject(): void {
    this.loading.set(true);
    const projectId = this.projectId;
    const requestVersion = this.projectRequestVersion;
    this.projects.getProject(projectId).pipe(finalize(() => { if (requestVersion === this.projectRequestVersion) this.loading.set(false); })).subscribe({
      next: response => {
        if (requestVersion !== this.projectRequestVersion) return;
        this.project.set(response.data);
        this.loadTemplateRoles(response.data.templateId);
      },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to load project.'); },
    });
  }

  loadTickets(): void {
    const requestVersion = this.projectRequestVersion;
    this.ticketService.getTickets({
      projectId: this.projectId,
      search: this.ticketSearch() || undefined,
      status: this.ticketStatusFilter() || undefined,
      priority: this.ticketPriorityFilter() || undefined,
      type: this.ticketTypeFilter() || undefined,
      assigneeId: this.ticketAssigneeFilter() || undefined,
      page: 0,
      size: 100
    }).subscribe({
      next: response => { if (requestVersion === this.projectRequestVersion) this.tickets.set((response.data?.content || []) as TicketRow[]); },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to load project tickets.'); },
    });
  }

  private loadTemplateRoles(templateId: string | null): void {
    if (!templateId) return;
    const requestVersion = this.projectRequestVersion;
    this.platform.getTemplates().subscribe({
      next: response => {
        if (requestVersion !== this.projectRequestVersion) return;
        const template = (response.data || []).find(item => item.id === templateId);
        const roles = template?.defaultRoles?.filter(isProjectRole);
        if (roles?.length) this.projectRoles.splice(0, this.projectRoles.length, ...roles);
      }
    });
  }

  changeBoardStatus(ticket: TicketRow, event: Event): void {
    if (!this.permission.hasProjectPermission(this.projectId, 'TICKET_CHANGE_STATUS') || this.saving()) return;
    const status = (event.target as HTMLSelectElement).value;
    const requestVersion = this.projectRequestVersion;
    this.saving.set(true);
    this.ticketService.updateStatus(ticket.id, { status: status as TicketStatus }).pipe(finalize(() => { if (requestVersion === this.projectRequestVersion) this.saving.set(false); })).subscribe({
      next: () => { if (requestVersion === this.projectRequestVersion) { this.notice.set('Ticket status updated.'); this.loadTickets(); } },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to change ticket status.'); }
    });
  }

  loadMembers(): void {
    const requestVersion = this.projectRequestVersion;
    this.memberService.getMembers(this.projectId).subscribe({
      next: response => { if (requestVersion === this.projectRequestVersion) { this.members.set(response.data || []); this.loadEligibleUsers(); } },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to load project members.'); },
    });
  }

  private loadEligibleUsers(): void {
    if (!this.canManageMembers()) return;
    const requestVersion = this.projectRequestVersion;
    this.userService.getUsers({ status: 'ACTIVE', size: 100, sort: 'fullName,asc' }).subscribe({
      next: response => { if (requestVersion === this.projectRequestVersion) this.activeUsers.set(response.data?.content || []); },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to load eligible users.'); },
    });
  }

  availableUsers(): UserOption[] {
    const members = new Set(this.members().map(member => member.userId));
    return this.activeUsers().filter(user => !members.has(user.id));
  }

  addMember(): void {
    const userId = this.newMemberId();
    if (!this.projectRoles.includes(this.newMemberRole()) || !this.canAddMembers() || !userId || this.saving()) return;
    const projectId = this.projectId;
    const requestVersion = this.projectRequestVersion;
    this.saving.set(true);
    this.memberService.addMember(projectId, { userId, projectRole: this.newMemberRole() }).pipe(finalize(() => { if (requestVersion === this.projectRequestVersion) this.saving.set(false); })).subscribe({
      next: () => { if (requestVersion === this.projectRequestVersion) { this.newMemberId.set(''); this.loadMembers(); this.notice.set('Project member added.'); } },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to add this project member.'); },
    });
  }

  updateMemberRole(member: ProjectMember, event: Event): void {
    const projectRole = (event.target as HTMLSelectElement).value as ProjectRole;
    if (!this.projectRoles.includes(projectRole) || !this.canAssignRoles() || projectRole === member.projectRole || this.saving()) return;
    const projectId = this.projectId;
    const requestVersion = this.projectRequestVersion;
    this.saving.set(true);
    this.memberService.updateRole(projectId, member.userId, { projectRole }).pipe(finalize(() => { if (requestVersion === this.projectRequestVersion) this.saving.set(false); })).subscribe({
      next: () => { if (requestVersion === this.projectRequestVersion) { this.notice.set('Project role updated.'); this.loadMembers(); } },
      error: error => { if (requestVersion === this.projectRequestVersion) { this.error.set(error?.error?.message || 'Unable to update project role.'); this.loadMembers(); } },
    });
  }

  removeMember(member: ProjectMember): void {
    if (!this.canManageMembers() || !confirm(`Remove ${member.fullName} from this project?`)) return;
    const projectId = this.projectId;
    const requestVersion = this.projectRequestVersion;
    this.memberService.removeMember(projectId, member.userId).subscribe({
      next: () => { if (requestVersion === this.projectRequestVersion) { this.notice.set('Project member removed.'); this.loadMembers(); } },
      error: error => { if (requestVersion === this.projectRequestVersion) this.error.set(error?.error?.message || 'Unable to remove this project member.'); },
    });
  }

}
