import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin, Subscription } from 'rxjs';
import { PageResponse } from '../../core/models/api.model';
import { ProjectCard } from '../../modules/project/models/project.model';
import { SupportQueueMetrics } from '../../modules/support/models/support.model';
import { TicketDetail, TicketSummary } from '../../modules/ticket/models/ticket.model';
import { ItSupportService } from '../../modules/support/services/it-support.service';
import { ProjectService } from '../../modules/project/services/project.service';
import { TicketService } from '../../modules/ticket/services/ticket.service';
import { PermissionStore } from '../../core/services/permission-store.service';

interface Row {
  id: string;
  name?: string;
  title?: string;
  subject?: string;
  projectKey?: string;
  projectId?: string;
  ticketKey?: string;
  requestNumber?: string;
  requester?: { id: string; fullName?: string };
  assignedAgent?: { id: string; fullName: string } | null;
  status?: string;
  priority?: string;
  category?: string;
  type?: string;
  action?: string;
  summary?: string;
  entityType?: string;
  updatedAt?: string;
  createdAt?: string;
  dueDate?: string | null;
}

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './workspace-list.component.html',
  host: { class: 'block w-full' }
})
export class WorkspaceListComponent implements OnInit {
  title = 'Workspace';
  readonly supportView: string;

  get supportHeading(): string {
    return this.permissions.supportLinks().find(link => link.path === this.supportView)?.label ?? '';
  }

  get assignedOnly(): boolean {
    return this.supportView === 'assigned' || (this.supportView === 'dashboard' && !this.permissions.isSupportAdmin());
  }
  search = '';
  readonly supportStats = signal<SupportQueueMetrics | null>(null);
  readonly statsError = signal('');
  private queueRequest?: Subscription;
  readonly workloadLabel = signal('');
  statusFilter = '';
  priorityFilter = '';
  readonly rows = signal<Row[]>([]);
  readonly error = signal('');
  readonly loading = signal(false);
  readonly page = signal(0);
  readonly filteredPage = signal(false);
  readonly totalPages = signal(1);
  readonly totalElements = signal(0);
  readonly ticketStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'RESOLVED', 'CLOSED'];
  ticketKeySearch = '';
  readonly keySearchLoading = signal(false);
  readonly keySearchError = signal('');
  readonly keySearchResult = signal<TicketDetail | null>(null);
  readonly supportStatuses = ['OPEN', 'ASSIGNED', 'IN_PROGRESS', 'WAITING_FOR_USER', 'ESCALATED', 'RESOLVED', 'CLOSED'];
  readonly priorities = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

  constructor(
    private route: ActivatedRoute,
    private projects: ProjectService,
    private tickets: TicketService,
    private support: ItSupportService,
    readonly permissions: PermissionStore,
  ) {
    this.title = route.snapshot.data['title'] || 'Workspace';
    this.supportView = route.snapshot.data['supportView'] || '';
    if (this.supportView === 'escalations') this.statusFilter = 'ESCALATED';
  }

  get breadcrumb(): string { return `Workspace / ${this.title}`; }
  supportDescription(): string {
    if (this.supportView === 'mine') return '';
    if (this.supportView === 'assigned') return 'Requests assigned to you.';
    if (this.supportView === 'escalations') return 'Escalated requests requiring attention.';
    return 'Support queue for the IT team.';
  }
  supportViewLabel(path: string): string {
    if (path === 'dashboard') return this.permissions.isSupportAdmin() ? 'All requests' : 'Support queue';
    if (path === 'assigned') return 'Assigned to me';
    if (path === 'mine') return 'My requests';
    return path;
  }
  emptyMessage(): string {
    if (this.supportView === 'escalations') return 'No escalations match these filters.';
    if (this.supportView) return 'No IT support requests match these filters.';
    return `No ${this.title.toLowerCase()} match these filters.`;
  }
  get primaryColumn(): string { return this.title === 'IT Support' ? 'Request' : this.title === 'Projects' ? 'Project' : 'Work item'; }
  get secondaryColumn(): string { return this.title === 'IT Support' ? 'Category' : this.title === 'Projects' ? 'Department / key' : 'Type / category'; }

  ngOnInit(): void {
    this.load();
    if (this.supportView === 'dashboard' && this.permissions.isSupportAdmin()) {
      this.support.getStats().subscribe({
        next: response => this.supportStats.set(response.data),
        error: error => this.statsError.set(error?.error?.message || 'Unable to load support queue metrics.'),
      });
    }
  }

  canCreate(): boolean {
    if (this.title === 'Projects') return this.permissions.canCreateProject();
    if (this.title === 'Tickets') return this.permissions.canCreateTicket();
    if (this.title === 'IT Support') return this.permissions.canSubmitSupport();
    return false;
  }

  createRoute(): string { return this.title === 'Projects' ? '/projects/create' : this.title === 'Tickets' ? '/tickets/create' : '/it-support/create'; }

  statusLabel(status: string): string { return status ? status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()) : '—'; }

  rowLink(row: Row): string[] {
    if (this.title === 'Projects' && this.permissions.hasProjectPermission(row.id, 'PROJECT_VIEW')) return ['/projects', row.id];
    if (this.title === 'Tickets' && row.projectId && this.permissions.hasProjectPermission(row.projectId, 'TICKET_VIEW')) return ['/tickets', row.id];
    if (this.title === 'IT Support' && this.supportHeading) {
      const userId = this.permissions.effective()?.userId;
      if (this.supportView === 'mine' && !this.permissions.canViewAllSupport()) {
        const isSupportAgent = this.permissions.effective()?.organizationRole === 'IT_SUPPORT_AGENT';
        const isInAgentScope = row.requester?.id === userId || (isSupportAgent && row.assignedAgent?.id === userId);
        if (!isInAgentScope) return [];
      }
      if (this.assignedOnly && row.assignedAgent?.id !== userId) return [];
      if (this.supportView === 'escalations' && row.status !== 'ESCALATED') return [];
      if (this.permissions.canViewSupportRequest(row.requester?.id, row.assignedAgent?.id)) return ['/it-support', row.id];
    }
    return [];
  }

  applyFilters(): void { this.page.set(0); this.load(); }
  changePage(delta: number): void { this.page.update(page => Math.max(0, page + delta)); this.load(); }

  clearKeyLookup(): void {
    this.keySearchResult.set(null);
    this.keySearchError.set('');
  }

  searchByTicketKey(): void {
    const key = this.ticketKeySearch.trim().toUpperCase();
    this.ticketKeySearch = key;
    this.keySearchResult.set(null);
    this.keySearchError.set('');

    if (!key) {
      this.keySearchError.set('Enter a ticket key to search.');
      return;
    }

    this.keySearchLoading.set(true);
    this.tickets.getTicketByKey(key).pipe(finalize(() => this.keySearchLoading.set(false))).subscribe({
      next: response => this.keySearchResult.set(response.data),
      error: error => {
        if (error?.status === 404) {
          this.keySearchError.set('No ticket found with this key.');
        } else {
          this.keySearchError.set(error?.error?.message || 'Unable to search for this ticket.');
        }
      },
    });
  }

  load(): void {
    this.error.set('');
    this.queueRequest?.unsubscribe();
    this.loading.set(true);
    if (this.title === 'Projects') {
      this.projects.getProjects({ search: this.search || undefined, page: this.page(), size: 20 }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.setPage(response.data),
        error: error => this.error.set(error?.error?.message || 'Unable to load projects.'),
      });
    } else if (this.title === 'Tickets') {
      this.tickets.getTickets({ projectId: this.permissions.activeProject()?.projectId, search: this.search || undefined, status: this.statusFilter || undefined, priority: this.priorityFilter || undefined, page: this.page(), size: 20 }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.setPage(response.data),
        error: error => this.error.set(error?.error?.message || 'Unable to load tickets.'),
      });
    } else if (this.title === 'IT Support') {
      if (!this.supportHeading) {
        this.loading.set(false);
        this.error.set('Access denied.');
        return;
      }
      const requesterId = this.supportView === 'mine' && !this.permissions.canViewAllSupport()
        ? this.permissions.effective()?.userId : undefined;
      const currentUserId = this.permissions.effective()?.userId;
      if (this.supportView === 'mine' && this.permissions.effective()?.organizationRole === 'IT_SUPPORT_AGENT' && currentUserId) {
        this.rows.set([]);
        this.workloadLabel.set('');
        this.queueRequest = forkJoin({
          submitted: this.support.getRequests({
            requesterId: currentUserId,
            search: this.search || undefined,
            status: this.statusFilter || undefined,
            priority: this.priorityFilter || undefined,
            page: this.page(),
            size: 10,
          }),
          assigned: this.support.getRequests({
            assignedAgentId: currentUserId,
            search: this.search || undefined,
            status: this.statusFilter || undefined,
            priority: this.priorityFilter || undefined,
            page: this.page(),
            size: 10,
          }),
        }).pipe(finalize(() => this.loading.set(false))).subscribe({
          next: ({ submitted, assigned }) => {
            const content = [...new Map(
              [...submitted.data.content, ...assigned.data.content].map(row => [row.id, row]),
            ).values()];
            this.setPage({
              ...submitted.data,
              content,
              totalPages: Math.max(submitted.data.totalPages, assigned.data.totalPages),
              totalElements: content.length,
            });
            this.filteredPage.set(true);
          },
          error: error => this.error.set(error?.error?.message || 'Unable to load support requests.'),
        });
        return;
      }
      const assignedAgentId = this.assignedOnly ? this.permissions.effective()?.userId : undefined;
      this.rows.set([]);
      this.workloadLabel.set(this.assignedOnly ? 'Assigned to me' : '');
      this.queueRequest = this.support.getRequests({ requesterId, assignedAgentId, search: this.search || undefined, status: this.statusFilter || undefined, priority: this.priorityFilter || undefined, page: this.page(), size: 20 }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.setPage(response.data),
        error: error => this.error.set(error?.error?.message || 'Unable to load support requests.'),
      });

    } else {
      this.loading.set(false);
    }
  }

  private setPage(data: PageResponse<unknown>): void {
    const rows = (data?.content || []) as Row[];
    this.rows.set(this.title === 'Projects' || this.title === 'Tickets' || this.title === 'IT Support'
      ? rows.filter(row => this.rowLink(row).length)
      : rows);
    this.filteredPage.set(!!this.supportView && rows.length !== this.rows().length);
    this.totalPages.set(Math.max(data?.totalPages || 1, 1));
    this.totalElements.set(this.filteredPage() ? this.rows().length : data?.totalElements || 0);
  }
}
