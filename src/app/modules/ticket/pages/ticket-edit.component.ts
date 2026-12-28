import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { ProjectMember } from '../../project/models/project.model';
import { TicketDetail, TicketType, UpdateTicketRequest } from '../models/ticket.model';
import { ProjectMemberService } from '../../project/services/project-member.service';
import { TicketService } from '../services/ticket.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './ticket-edit.component.html',
  styleUrl: './ticket-edit.component.scss'
})
export class TicketEditComponent implements OnInit {
  readonly ticketId: string;
  readonly ticket = signal<TicketDetail | null>(null);
  readonly members = signal<ProjectMember[]>([]);
  readonly parentTickets = signal<Array<{id:string;ticketKey:string;title:string}>>([]);
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly error = signal('');
  readonly ticketTypes: TicketType[] = ['EPIC', 'STORY', 'TASK', 'SUBTASK', 'BUG', 'TECHNICAL_TASK'];
  readonly form;

  constructor(fb: FormBuilder, route: ActivatedRoute, private tickets: TicketService, private projectMembers: ProjectMemberService, private router: Router, private permissions: PermissionStore) {
    this.ticketId = route.snapshot.paramMap.get('ticketId') || '';
    this.form = fb.nonNullable.group({
      type: ['TASK' as TicketType, Validators.required],
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(250)]],
      description: ['', Validators.maxLength(20000)],
      priority: ['MEDIUM' as TicketDetail['priority'], Validators.required],
      assigneeUserId: [''],
      parentTicketId: [''],
      storyPoints: [''],
      dueDate: [''],
      labels: [''],
    });
  }

  ngOnInit(): void {
    this.loading.set(true);
    this.tickets.getTicket(this.ticketId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const ticket = response.data;
        this.ticket.set(ticket);
        this.form.patchValue({ type: ticket.type, title: ticket.title, description: ticket.description || '', priority: ticket.priority, assigneeUserId: ticket.assignee?.id || '', parentTicketId: ticket.parentTicket?.id || '', storyPoints: ticket.storyPoints == null ? '' : String(ticket.storyPoints), dueDate: ticket.dueDate || '', labels: ticket.labels.join(', ') });
        if (this.canAssign()) this.projectMembers.getMembers(ticket.projectId).subscribe({ next: members => this.members.set(members.data || []) });
        this.tickets.getTickets({ projectId: ticket.projectId, size: 100 }).subscribe({ next: result => this.parentTickets.set((result.data?.content || []).filter(item => item.id !== ticket.id).map(item => ({ id: item.id, ticketKey: item.ticketKey, title: item.title }))) });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load ticket.'),
    });
  }

  typeLabel(type: string): string { return type.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }

  canAssign(): boolean {
    const ticket = this.ticket();
    return !!ticket && this.permissions.hasProjectPermission(ticket.projectId, 'TICKET_ASSIGN');
  }

  save(): void {
    const ticket = this.ticket();
    if (!ticket || !this.permissions.hasProjectPermission(ticket.projectId, 'TICKET_EDIT') || this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const request: UpdateTicketRequest = {
      type: value.type,
      title: value.title,
      description: value.description || undefined,
      priority: value.priority,
      assigneeUserId: this.canAssign() ? value.assigneeUserId || undefined : ticket.assignee?.id,
      parentTicketId: value.parentTicketId || undefined,
      storyPoints: value.storyPoints === '' ? undefined : Number(value.storyPoints),
      dueDate: value.dueDate || undefined,
      labels: value.labels.split(',').map(label => label.trim()).filter(Boolean),
    };
    this.tickets.update(this.ticketId, request).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => void this.router.navigate(['/tickets', this.ticketId]),
      error: error => this.error.set(error?.error?.message || 'Unable to save ticket changes.'),
    });
  }
}
