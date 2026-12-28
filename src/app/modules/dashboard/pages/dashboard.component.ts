import { Component, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { DashboardService } from '../services/dashboard.service';
import { TicketCollaborationService } from '../../ticket/services/ticket-collaboration.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface FocusTicket { id:string; ticketKey:string; projectId:string; projectKey:string; projectName:string; title:string; status:string; priority:string; dueDate:string|null; overdue:boolean; updatedAt:string }
interface WorkData {
  kpis: { totalAssignedOpenTickets:number; inProgressTickets:number; dueNextSevenDays:number; overdueTickets:number };
  focusTickets: FocusTicket[];
  upcomingDeadlines: Array<{ticketId:string;ticketKey:string;title:string;dueDate:string;daysRemaining:number}>;
  myProjects: Array<{projectId:string;projectKey:string;name:string;myRole:string;myOpenTicketsCount:number}>;
  openSupportRequests: Array<{id:string;requestNumber:string;subject:string;category:string;status:string;createdAt:string}>;
}
interface RecentActivity { id:string; ticketId:string; actorFullName:string; actionType:string; fieldName?:string; oldValue?:string; newValue?:string; createdAt:string }

@Component({
  standalone:true,
  imports:[CommonModule,RouterLink],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss'
})
export class DashboardComponent {
  readonly data = signal<WorkData|null>(null);
  readonly error = signal('');
  readonly filter = signal('All');
  readonly recentActivity = signal<RecentActivity[]>([]);
  readonly filters = ['All','Due this week','High priority'];
  readonly inProjectContext = computed(() => this.permissions.activeProject() !== null);
  readonly ticketCreateQueryParams = computed(() => {
    const projectId = this.permissions.activeProject()?.projectId;
    return projectId ? { projectId } : {};
  });

  constructor(private dashboard:DashboardService, private collaboration:TicketCollaborationService, readonly permissions:PermissionStore) {
    effect(onCleanup => {
      const projectId = this.permissions.activeProject()?.projectId;
      this.data.set(null);
      this.error.set('');
      const request = this.dashboard.getMyWork(projectId ? { projectId } : {}).subscribe({
        next: response => this.data.set(response.data as WorkData),
        error: error => this.error.set(error?.error?.message || 'Unable to load dashboard')
      });
      onCleanup(() => request.unsubscribe());
    });
    effect(onCleanup => {
      this.recentActivity.set([]);
      if (!this.permissions.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')) return;
      const request = this.loadRecentActivity(this.authorizedTickets());
      onCleanup(() => request?.unsubscribe());
    });
  }

  readonly canViewTickets = computed(() => {
    const projectId = this.permissions.activeProject()?.projectId;
    return projectId
      ? this.permissions.hasProjectPermission(projectId, 'TICKET_VIEW')
      : false;
  });
  readonly canCreateTickets = computed(() => {
    const projectId = this.permissions.activeProject()?.projectId;
    return projectId
      ? this.permissions.hasProjectPermission(projectId, 'TICKET_CREATE')
      : false;
  });
  readonly authorizedTickets = computed(() => {
    const activeProjectId = this.permissions.activeProject()?.projectId;
    return activeProjectId
      ? (this.data()?.focusTickets ?? []).filter(ticket =>
          ticket.projectId === activeProjectId &&
          this.permissions.hasProjectPermission(ticket.projectId, 'TICKET_VIEW'))
      : [];
  });

  readonly filteredTickets = computed(() => {
    const tickets = this.authorizedTickets();
    if (this.filter() === 'High priority') return tickets.filter(ticket => ticket.priority === 'HIGH' || ticket.priority === 'CRITICAL');
    if (this.filter() === 'Due this week') return tickets.filter(ticket => this.data()?.upcomingDeadlines.some(deadline => deadline.ticketId === ticket.id));
    return tickets;
  });

  private loadRecentActivity(tickets:FocusTicket[]) {
    const requests = tickets.slice(0,5).map(ticket => this.collaboration.getActivity(ticket.id).pipe(catchError(() => of({ data: [] }))));
    if (!requests.length) { this.recentActivity.set([]); return; }
    return forkJoin(requests).subscribe({
      next: responses => {
        const items = responses.flatMap((response, index) => {
          const raw = response.data as unknown;
          const activities = Array.isArray(raw) ? raw as RecentActivity[] : [];
          return activities;
        }).sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
        this.recentActivity.set(items.slice(0,8));
      },
      error: () => this.recentActivity.set([])
    });
  }
}
