import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { finalize } from 'rxjs';
import { TicketActivity, TicketDetail, TicketStatus } from '../models/ticket.model';
import { OrganizationService } from '../../organization/services/organization.service';
import { TicketCollaborationService } from '../services/ticket-collaboration.service';
import { TicketService } from '../services/ticket.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

const allowedTransitions: Record<TicketStatus, TicketStatus[]> = {
  OPEN: ['ASSIGNED', 'IN_PROGRESS', 'CLOSED'],
  ASSIGNED: ['OPEN', 'IN_PROGRESS', 'CLOSED'],
  IN_PROGRESS: ['OPEN', 'IN_REVIEW', 'RESOLVED', 'CLOSED'],
  IN_REVIEW: ['IN_PROGRESS', 'RESOLVED', 'CLOSED'],
  RESOLVED: ['IN_PROGRESS', 'CLOSED'],
  CLOSED: ['OPEN'],
};

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './ticket-detail.component.html',
  styleUrl: './ticket-detail.component.scss'
})
export class TicketDetailComponent implements OnInit {
  readonly ticket = signal<TicketDetail | null>(null);
  readonly comments = signal<TicketDetail['comments']>([]);
  readonly attachments = signal<TicketDetail['attachments']>([]);
  readonly activities = signal<TicketActivity[]>([]);
  readonly error = signal('');
  readonly notice = signal('');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly ticketId: string;
  readonly targetStatus = signal<TicketStatus | ''>('');
  readonly nextStatuses = signal<TicketStatus[]>([]);
  readonly editingCommentId = signal<string | null>(null);
  editedCommentText = '';
  commentText = '';
  private uploadLimitMb: number | null = null;

  constructor(
    route: ActivatedRoute,
    private router: Router,
    private ticketService: TicketService,
    private collaboration: TicketCollaborationService,
    private organizationService: OrganizationService,
    readonly permission: PermissionStore,
  ) { this.ticketId = route.snapshot.paramMap.get('ticketId') || ''; }

  ngOnInit(): void { this.load(); }

  hasPermission(code: string): boolean {
    const projectId = this.ticket()?.projectId;
    return !!projectId && this.permission.hasProjectPermission(projectId, code);
  }

  setTransitions(status: TicketStatus): void {
    this.nextStatuses.set(allowedTransitions[status]);
    this.targetStatus.set('');
  }

  typeLabel(type: string): string { return type.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }

  isCurrentAssignee(ticket: TicketDetail): boolean {
    return ticket.assignee?.id === this.permission.effective()?.userId;
  }

  canAddComment(ticket: TicketDetail): boolean {
    return this.hasPermission('TICKET_VIEW') || this.isCurrentAssignee(ticket);
  }

  canChangeStatus(ticket: TicketDetail): boolean {
    return this.hasPermission('TICKET_CHANGE_STATUS') || this.isCurrentAssignee(ticket);
  }

  load(): void {
    this.loading.set(true);
    this.ticketService.getTicket(this.ticketId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const ticket = response.data;
        if (!this.permission.hasProjectPermission(ticket.projectId, 'TICKET_VIEW')) {
          this.ticket.set(null);
          this.error.set('Access denied. You cannot view this ticket.');
          return;
        }
        this.ticket.set(ticket);
        this.comments.set(ticket.comments || []);
        this.collaboration.getComments(this.ticketId).subscribe({
          next: comments => this.comments.set(comments.data || []),
          error: error => this.error.set(error?.error?.message || 'Unable to refresh ticket comments.'),
        });
        this.attachments.set(ticket.attachments || []);
        this.activities.set(this.permission.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG') ? ticket.activities || [] : []);
        this.setTransitions(ticket.status);
        this.organizationService.get().subscribe({ next: organization => this.uploadLimitMb = organization.data.settings?.maxAttachmentMb ?? null });
        if (this.permission.hasOrganizationPermission('ORG_VIEW_AUDIT_LOG')) this.collaboration.getActivity(this.ticketId).subscribe({
          next: activities => this.activities.set(activities.data || []),
          error: error => this.error.set(error?.error?.message || 'Unable to load ticket activity.'),
        });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load ticket.'),
    });
  }

  isCommentAuthor(authorId: string): boolean {
    return this.hasPermission('TICKET_EDIT') && this.permission.effective()?.userId === authorId;
  }

  canEditComment(authorId: string): boolean {
    const ticket = this.ticket();
    if (!ticket) return false;
    return this.isCommentAuthor(authorId) ||
      (this.permission.projectRoles()[ticket.projectId]?.projectRole === 'PROJECT_ADMIN' &&
        this.hasPermission('TICKET_EDIT'));
  }

  canDeleteComment(authorId: string): boolean {
    const ticket = this.ticket();
    return !!ticket && this.hasPermission('TICKET_EDIT') && (this.isCommentAuthor(authorId) ||
      this.permission.projectRoles()[ticket.projectId]?.projectRole === 'PROJECT_ADMIN');
  }

  editComment(id: string, body: string): void {
    this.editedCommentText = body;
    this.editingCommentId.set(id);
  }

  saveComment(id: string): void {
    const comment = this.comments().find(item => item.id === id);
    const body = this.editedCommentText.trim();
    if (!comment || !this.canEditComment(comment.authorId) || !body || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    this.collaboration.updateComment(this.ticketId, id, { body }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.editingCommentId.set(null); this.load(); },
      error: error => this.error.set(error?.error?.message || 'Unable to edit comment.'),
    });
  }

  deleteComment(id: string, authorId: string): void {
    if (!this.canDeleteComment(authorId) || this.saving() || !confirm('Delete this comment?')) return;
    this.saving.set(true);
    this.error.set('');
    this.collaboration.deleteComment(this.ticketId, id).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => this.load(),
      error: error => this.error.set(error?.error?.message || 'Unable to delete comment.'),
    });
  }

  addComment(): void {
    const body = this.commentText.trim();
    const ticket = this.ticket();
    if (!ticket || !this.canAddComment(ticket) || !body || this.saving()) return;
    this.saving.set(true);
    this.collaboration.addComment(this.ticketId, { body, internalNote: false }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.commentText = ''; this.load(); },
      error: error => this.error.set(error?.error?.message || 'Unable to add comment.'),
    });
  }

  upload(event: Event): void {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (!file || !this.hasPermission('TICKET_EDIT')) return;
    if (this.uploadLimitMb && file.size > this.uploadLimitMb * 1024 * 1024) {
      this.error.set(`File exceeds the organization limit of ${this.uploadLimitMb} MB.`);
      input.value = '';
      return;
    }
    this.error.set('');
    this.collaboration.uploadAttachment(this.ticketId, file).subscribe({ next: () => this.load(), error: error => this.error.set(error?.error?.message || 'Unable to upload attachment.') });
    input.value = '';
  }

  toggleWatch(): void {
    const operation = this.ticket()?.watchedByCurrentUser ? this.collaboration.unwatch(this.ticketId) : this.collaboration.watch(this.ticketId);
    operation.subscribe({ next: () => this.load(), error: error => this.error.set(error?.error?.message || 'Unable to update watch status.') });
  }

  removeAttachment(attachmentId: string): void {
    if (!this.hasPermission('TICKET_EDIT') || !confirm('Remove this attachment?')) return;
    this.collaboration.deleteAttachment(this.ticketId, attachmentId).subscribe({ next: () => this.load(), error: error => this.error.set(error?.error?.message || 'Unable to remove attachment.') });
  }

  changeStatus(): void {
    const ticket = this.ticket();
    const status = this.targetStatus();
    if (!ticket || !status || !this.canChangeStatus(ticket) || this.saving()) return;
    this.saving.set(true);
    this.ticketService.updateStatus(this.ticketId, { status }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.ticket.set(response.data); this.setTransitions(response.data.status); this.load(); },
      error: error => this.error.set(error?.error?.message || 'Unable to change ticket status.'),
    });
  }

  deleteTicket(): void {
    const projectId = this.ticket()?.projectId;
    if (!projectId || !this.permission.canDeleteTicket(projectId) || !confirm(`Delete ${this.ticket()?.ticketKey}?`)) return;
    this.ticketService.delete(this.ticketId).subscribe({ next: () => void this.router.navigate(['/tickets']), error: error => this.error.set(error?.error?.message || 'Unable to delete ticket.') });
  }
}
