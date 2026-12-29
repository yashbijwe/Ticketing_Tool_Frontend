import { CommonModule } from '@angular/common';
import { Component, OnInit, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize, Observable, of, switchMap } from 'rxjs';
import { AuthStore } from '../../../core/services/auth-store.service';
import { SupportRequestSummary } from '../models/support.model';
import { ItSupportService } from '../services/it-support.service';
import { UserSummary } from '../../user/models/user.model';
import { UserService } from '../../user/services/user.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './support-agent-detail.component.html',
  host: { class: 'block w-full' },
})
export class SupportAgentDetailComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly directory = inject(UserService);
  private readonly support = inject(ItSupportService);
  private readonly auth = inject(AuthStore);
  readonly agent = signal<UserSummary | null>(null);
  readonly requests = signal<SupportRequestSummary[]>([]);
  readonly requestCount = signal(0);
  readonly requestPage = signal(0);
  readonly requestPages = signal(1);
  readonly loading = signal(false);
  readonly requestsLoading = signal(false);
  readonly error = signal('');
  readonly requestsError = signal('');
  readonly agentId = this.route.snapshot.paramMap.get('agentId') ?? '';
  readonly organization = this.auth.session();

  ngOnInit(): void {
    if (!this.agentId) {
      this.error.set('No support agent was selected.');
      return;
    }

    this.loading.set(true);
    this.findAgent(this.agentId, 0)
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: agent => {
          if (!agent) {
            this.error.set('The selected IT Support Agent could not be found.');
            return;
          }
          this.agent.set(agent);
          this.loadAssignedRequests();
        },
        error: error => this.error.set(error?.error?.message || 'Unable to load agent details.'),
      });
  }

  private findAgent(agentId: string, page: number): Observable<UserSummary | null> {
    return this.directory.getUsers({ role: 'IT_SUPPORT_AGENT', page, size: 20 }).pipe(
      switchMap(({ data }) => {
        const agent = data.content.find(user => user.id === agentId && user.orgRole === 'IT_SUPPORT_AGENT');
        if (agent || page + 1 >= data.totalPages) return of(agent ?? null);
        return this.findAgent(agentId, page + 1);
      }),
    );
  }

  loadAssignedRequests(page = 0): void {
    if (!this.agent()) return;
    this.requestsLoading.set(true);
    this.requestsError.set('');
    this.support.getRequests({ assignedAgentId: this.agentId, page, size: 20 })
      .pipe(finalize(() => this.requestsLoading.set(false)))
      .subscribe({
        next: ({ data }) => {
          this.requests.set(data.content);
          this.requestCount.set(data.totalElements);
          this.requestPage.set(page);
          this.requestPages.set(Math.max(data.totalPages, 1));
        },
        error: error => this.requestsError.set(error?.error?.message || 'Unable to load assigned support requests.'),
      });
  }

  statusLabel(status: string): string {
    return status === 'DEACTIVATED' ? 'Inactive' : status === 'ACTIVE' ? 'Active' :
      status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
  }
}
