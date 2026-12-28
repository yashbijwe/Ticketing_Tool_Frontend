import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuditLog } from '../../audit/models/audit.model';
import { ProjectCard } from '../../project/models/project.model';
import { SupportRequestDetail, SupportStatus } from '../models/support.model';
import { AuditService } from '../../audit/services/audit.service';
import { ItSupportService } from '../services/it-support.service';
import { ProjectService } from '../../project/services/project.service';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface AgentOption { id: string; fullName: string; email: string; }

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './support-detail.component.html',
  styleUrl: './support-detail.component.scss'
})
export class SupportDetailComponent implements OnInit {
  readonly request = signal<SupportRequestDetail | null>(null);
  readonly activity = signal<AuditLog[]>([]);
  readonly activityError = signal('');
  readonly agents = signal<AgentOption[]>([]);
  readonly projects = signal<ProjectCard[]>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly requestId: string;
  readonly assignForm;
  readonly commentForm;
  readonly statusForm;
  readonly editableStatuses: SupportStatus[] = ['OPEN', 'IN_PROGRESS', 'WAITING_FOR_USER', 'ESCALATED', 'RESOLVED'];
  readonly resolveForm;
  readonly escalateForm;

  constructor(
    fb: FormBuilder,
    route: ActivatedRoute,
    private support: ItSupportService,
    private audit: AuditService,
    private users: UserService,
    private projectService: ProjectService,
    readonly permissions: PermissionStore,
  ) {
    this.requestId = route.snapshot.paramMap.get('requestId') || '';
    this.commentForm = fb.nonNullable.group({ body: ['', [Validators.required, Validators.maxLength(10000)]], internalNote: [false] });
    this.statusForm = fb.nonNullable.group({ status: ['' as SupportStatus | '', Validators.required], note: ['', Validators.maxLength(2000)] });
    this.assignForm = fb.nonNullable.group({ agentUserId: [''] });
    this.resolveForm = fb.nonNullable.group({ resolutionNotes: ['', [Validators.required, Validators.maxLength(10000)]], rootCauseCategory: ['', Validators.maxLength(120)] });
    this.escalateForm = fb.nonNullable.group({ targetProjectId: ['', Validators.required] });
  }

  ngOnInit(): void {
    this.load();
    if (this.permissions.canManageSupport('SUPPORT_ASSIGN_AGENT')) this.users.getUsers({ role: 'IT_SUPPORT_AGENT', status: 'ACTIVE', size: 100 }).subscribe({
      next: response => this.agents.set(response.data?.content || []),
      error: () => this.error.set('Unable to load support agents.')
    });
    if (this.permissions.canManageSupport('SUPPORT_ESCALATE')) this.projectService.getProjects({ size: 100 }).subscribe({ next: response => this.projects.set((response.data?.content || []).filter(project => this.permissions.hasProjectPermission(project.id, 'PROJECT_VIEW'))) });
  }

  canComment(item: SupportRequestDetail): boolean {
    return item.status !== 'CLOSED' && this.permissions.canViewSupportRequest(item.requester.id, item.assignedAgent?.id);
  }

  canClose(item: SupportRequestDetail): boolean {
    return item.status === 'RESOLVED' && this.canWorkRequest() &&
      this.permissions.hasOrganizationPermission('SUPPORT_RESOLVE_CLOSE');
  }
  canViewLinkedTicket(item: SupportRequestDetail): boolean {
    return !!item.linkedTicket && this.permissions.hasProjectPermission(item.linkedTicket.projectId, 'TICKET_VIEW');
  }
  canWorkRequest(): boolean {
    const item = this.request();
    return !!item && this.permissions.canWorkSupportRequest(item.assignedAgent?.id);
  }

  canAssign(): boolean { return this.permissions.isSupportAdmin() && this.request()?.status !== 'CLOSED' && this.canWorkRequest() && this.permissions.canManageSupport('SUPPORT_ASSIGN_AGENT'); }
  canResolve(): boolean { return this.canWorkRequest() && !['CLOSED', 'RESOLVED'].includes(this.request()!.status); }
  canEscalate(): boolean { return !['CLOSED', 'ESCALATED'].includes(this.request()?.status ?? '') && this.canWorkRequest() && this.permissions.canManageSupport('SUPPORT_ESCALATE'); }

  load(): void {
    this.loading.set(true);
    this.support.getRequest(this.requestId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => { this.showRequest(response.data); this.assignForm.patchValue({ agentUserId: response.data.assignedAgent?.id || '' }); },
      error: error => this.error.set(error?.error?.message || 'Unable to load support request.'),
    });
  }

  private showRequest(request: SupportRequestDetail): void {
    if (request.organizationId !== this.permissions.effective()?.organizationId ||
        !this.permissions.canViewSupportRequest(request.requester?.id, request.assignedAgent?.id)) {
      this.request.set(null);
      this.error.set('You cannot view this support request.');
      return;
    }
    this.request.set(this.permissions.canWorkSupportRequest(request.assignedAgent?.id) ? request : {
      ...request, comments: (request.comments || []).filter(comment => !comment.internalNote)
    });
    if (!this.permissions.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')) return;
    this.activityError.set('');
    this.audit.getEntityActivity('SUPPORT_REQUEST', this.requestId).subscribe({
      next: response => this.activity.set(response.data || []),
      error: error => this.activityError.set(error?.error?.message || 'Unable to load request activity.'),
    });
  }

  canUpdateStatus(item: SupportRequestDetail): boolean {
    return this.canWorkRequest() &&
      item.status !== 'CLOSED' && item.status !== 'ESCALATED' && item.status !== 'RESOLVED';
  }

  canAddInternalNote(): boolean {
    return this.canWorkRequest() &&
      this.permissions.hasOrganizationPermission('SUPPORT_ADD_INTERNAL_NOTE');
  }

  postComment(): void {
    const item = this.request();
    const value = this.commentForm.getRawValue();
    const body = value.body.trim();
    if (!item || !this.canComment(item) || !body || this.commentForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.support.addComment(this.requestId, { body, internalNote: this.canAddInternalNote() && value.internalNote })
      .pipe(finalize(() => this.saving.set(false))).subscribe({
        next: response => { this.showRequest(response.data); this.commentForm.reset(); },
        error: error => this.error.set(error?.error?.message || 'Unable to post the comment.'),
      });
  }

  updateStatus(): void {
    const item = this.request();
    const { status, note } = this.statusForm.getRawValue();
    if (!item || !this.canUpdateStatus(item) || !status || !this.editableStatuses.includes(status) || this.statusForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.support.updateStatus(this.requestId, { status, note: note.trim() || undefined })
      .pipe(finalize(() => this.saving.set(false))).subscribe({
        next: response => { this.showRequest(response.data); this.statusForm.reset(); this.notice.set('Status updated.'); },
        error: error => this.error.set(error?.error?.message || 'Unable to update the status.'),
      });
  }

  assign(): void {
    if (!this.canAssign() || this.saving()) return;
    if (!this.permissions.isSupportAdmin() && !this.assignForm.controls.agentUserId.value) return;
    this.saving.set(true);
    this.error.set('');
    this.support.assign(this.requestId, { agentUserId: this.assignForm.controls.agentUserId.value || null }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.showRequest(response.data); this.notice.set('Assignment updated.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to assign this request.'),
    });
  }

  resolve(): void {
    if (!this.canResolve() || this.resolveForm.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    const value = this.resolveForm.getRawValue();
    this.support.resolve(this.requestId, { resolutionNotes: value.resolutionNotes, rootCauseCategory: value.rootCauseCategory || undefined }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.showRequest(response.data); this.notice.set('Resolution recorded.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to resolve this request.'),
    });
  }

  close(): void {
    const request = this.request();
    if (!request || !this.canClose(request) || this.saving() || !confirm('Close this resolved request?')) return;
    this.saving.set(true);
    this.support.close(this.requestId).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.showRequest(response.data); this.notice.set('Request closed.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to close this request.'),
    });
  }

  escalate(): void {
    const projectId = this.escalateForm.controls.targetProjectId.value;
    if (!this.canEscalate() || !this.permissions.hasProjectPermission(projectId, 'PROJECT_VIEW') || this.saving()) return;
    this.saving.set(true);
    this.support.escalate(this.requestId, projectId).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.showRequest(response.data); this.notice.set('Request escalated to a project ticket.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to escalate this request.'),
    });
  }
}
