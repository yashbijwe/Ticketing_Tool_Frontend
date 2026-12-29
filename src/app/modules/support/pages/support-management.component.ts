import { Component, inject, OnInit, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, forkJoin } from 'rxjs';
import { SUPPORT_CATEGORIES, SupportQueueMetrics } from '../models/support.model';
import { UserSummary } from '../../user/models/user.model';
import { AccessControlService } from '../../../core/services/access-control.service';
import { ItSupportService } from '../services/it-support.service';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './support-management.component.html',
  host: { class: 'relative block w-full overflow-hidden p-[clamp(16px,2.2vw,26px)] shadow-[0_12px_32px_rgb(15_23_42_/_7%)] [&>*]:relative' }
})
export class SupportManagementComponent implements OnInit {
  private readonly permissions = inject(PermissionStore);
  private readonly directory = inject(UserService);
  private readonly access = inject(AccessControlService);
  private readonly support = inject(ItSupportService);
  readonly view = inject(ActivatedRoute).snapshot.data['supportView'];
  readonly stats = signal<SupportQueueMetrics | null>(null);
  readonly users = signal<UserSummary[]>([]);
  readonly error = signal('');
  readonly loading = signal(false);
  readonly agentSummaryLoading = signal(false);
  readonly agentSummary = signal<{ totalAgents: number; activeAgents: number; pendingRequests: number; resolvedRequests: number } | null>(null);
  categories: string[] = [...SUPPORT_CATEGORIES];
  agentStatus: 'ALL' | 'ACTIVE' | 'INACTIVE' = 'ALL';
  adding = false;
  page = 0;
  pages = 0;

  get heading() {
    return this.permissions.supportLinks().find(link => link.path === this.view)?.label;
  }

  readonly fixedCategories = [...SUPPORT_CATEGORIES];

  ngOnInit() {
    if (!this.heading) return;
    if (this.view === 'agents') {
      this.loadAgentSummary();
      return this.loadUsers(0);
    }
    this.loading.set(true);
    this.support.getStats().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({data}) => {
        this.categories = [...SUPPORT_CATEGORIES];
        this.stats.set(data);
      },
      error: () => this.error.set('Unable to load support statistics.')
    });
  }

  categoryLabel(category: string) {
    return category.charAt(0) + category.slice(1).toLowerCase();
  }

  categoryCount(data: SupportQueueMetrics, category: string) {
    return data.requestsByCategory?.[category] ?? 0;
  }

  categoryIcon(category: string) {
    return category.toLowerCase();
  }

  canManage() {
    return this.permissions.isSupportAdmin() && this.permissions.organizationPermissions().includes('ORG_MANAGE_ROLES');
  }

  showMembers() {
    if (!this.canManage()) return;
    this.adding = !this.adding;
    this.loadUsers(0);
  }

  changeAgentStatus(event: Event) {
    const value = (event.target as HTMLSelectElement).value;
    if (value !== 'ALL' && value !== 'ACTIVE' && value !== 'INACTIVE') return;
    this.agentStatus = value;
    this.loadUsers(0);
  }

  loadAgentSummary() {
    this.agentSummaryLoading.set(true);
    forkJoin({
      active: this.directory.getUsers({role: 'IT_SUPPORT_AGENT', status: 'ACTIVE', page: 0, size: 1}),
      inactive: this.directory.getUsers({role: 'IT_SUPPORT_AGENT', status: 'DEACTIVATED', page: 0, size: 1}),
      requests: this.support.getStats()
    }).pipe(finalize(() => this.agentSummaryLoading.set(false))).subscribe({
      next: ({active, inactive, requests}) => this.agentSummary.set({
        totalAgents: active.data.totalElements + inactive.data.totalElements,
        activeAgents: active.data.totalElements,
        pendingRequests: Math.max(0, requests.data.totalRequests - requests.data.resolvedRequests - requests.data.closedRequests),
        resolvedRequests: requests.data.resolvedRequests
      }),
      error: () => this.error.set('Unable to load agent and request summaries.')
    });
  }

  loadUsers(page: number) {
    if (!this.permissions.isSupportAdmin() || (this.adding && !this.canManage())) return;
    const role = this.adding ? 'ORGANIZATION_MEMBER' : 'IT_SUPPORT_AGENT';
    const status = this.adding ? 'ACTIVE' : this.agentStatus === 'ACTIVE' ? 'ACTIVE' : this.agentStatus === 'INACTIVE' ? 'DEACTIVATED' : undefined;
    this.users.set([]);
    this.error.set('');
    this.loading.set(true);
    this.directory.getUsers({role, status, page, size: 20}).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({data}) => {
        this.page = page;
        this.pages = data.totalPages;
        this.users.set(data.content.filter(user => user.orgRole === role && (status ? user.status === status : user.status === 'ACTIVE' || user.status === 'DEACTIVATED')));
      },
      error: () => this.error.set('Unable to load users.')
    });
  }

  changeRole(user: UserSummary) {
    if (!this.canManage() || this.loading() || !this.users().includes(user) ||
        user.orgRole !== (this.adding ? 'ORGANIZATION_MEMBER' : 'IT_SUPPORT_AGENT')) return;
    const orgRole = this.adding ? 'IT_SUPPORT_AGENT' : 'ORGANIZATION_MEMBER';
    if (!confirm('Change ' + user.fullName + ' from ' + user.orgRole + ' to ' + orgRole + '?')) return;
    this.loading.set(true);
    this.access.assignOrgRole(user.id, {orgRole}).subscribe({
      next: () => { this.adding = false; this.loadUsers(0); this.loadAgentSummary(); },
      error: () => { this.loading.set(false); this.error.set('Unable to change the agent role.'); }
    });
  }
}
