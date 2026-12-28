import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PageResponse } from '../../../core/models/api.model';
import { ProjectCard, ProjectMember, ProjectRole } from '../../project/models/project.model';
import { CreateTicketRequest, TicketDetail, TicketPriority, TicketType } from '../models/ticket.model';
import { OrganizationService } from '../../organization/services/organization.service';
import { ProjectMemberService } from '../../project/services/project-member.service';
import { ProjectService } from '../../project/services/project.service';
import { TicketCollaborationService } from '../services/ticket-collaboration.service';
import { TicketService } from '../services/ticket.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface ParentOption { id: string; ticketKey: string; title: string; type: TicketType; }

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './ticket-create.component.html',
  styleUrl: './ticket-create.component.scss'
})
export class TicketCreateComponent implements OnInit {
  readonly projects = signal<ProjectCard[]>([]);
  readonly members = signal<ProjectMember[]>([]);
  readonly parentTickets = signal<ParentOption[]>([]);
  readonly files = signal<File[]>([]);
  readonly fileDragging = signal(false);
  readonly maxAttachmentMb = signal<number | null>(null);
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly createdTicketId = signal('');
  readonly ticketTypes: TicketType[] = ['EPIC', 'STORY', 'TASK', 'SUBTASK', 'BUG', 'TECHNICAL_TASK'];
  readonly form;

  constructor(
    fb: FormBuilder,
    route: ActivatedRoute,
    private projectService: ProjectService,
    private memberService: ProjectMemberService,
    private ticketService: TicketService,
    private collaboration: TicketCollaborationService,
    private organizationService: OrganizationService,
    private router: Router,
    private permissions: PermissionStore,
  ) {
    this.form = fb.nonNullable.group({
      projectId: [route.snapshot.queryParamMap.get('projectId') || '', Validators.required],
      type: ['' as TicketType | '', Validators.required],
      title: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(250)]],
      description: ['', Validators.maxLength(20000)],
      priority: ['' as TicketPriority | ''],
      assigneeUserId: [''],
      parentTicketId: [''],
      storyPoints: [''],
      dueDate: [''],
      labels: [''],
    });
  }

  ngOnInit(): void {
    this.organizationService.get().subscribe({ next: response => this.maxAttachmentMb.set(response.data.settings?.maxAttachmentMb ?? null) });
    this.projectService.getProjects({ size: 100 }).subscribe({
      next: response => {
        const available = (response.data?.content || []).filter(project =>
          this.permissions.projectRoles()[project.id]?.projectId === project.id &&
          this.permissions.hasProjectPermission(project.id, 'TICKET_CREATE'));
        this.projects.set(available);
        const requestedProject = this.form.controls.projectId.value;
        if (requestedProject && available.some(project => project.id === requestedProject)) this.loadProjectFields();
        else {
          this.form.controls.projectId.setValue(available.length === 1 ? available[0].id : '');
          this.loadProjectFields();
        }
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load accessible projects.'),
    });
  }

  selectedProject(): ProjectCard | null { return this.projects().find(project => project.id === this.form.controls.projectId.value) || null; }
  typeLabel(type: string): string { return type.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }

  canAssign(): boolean {
    return this.permissions.hasProjectPermission(this.form.controls.projectId.value, 'TICKET_ASSIGN');
  }

  canViewCreatedTicket(): boolean {
    return this.permissions.hasProjectPermission(this.form.controls.projectId.value, 'TICKET_VIEW');
  }

  loadProjectFields(): void {
    const projectId = this.form.controls.projectId.value;
    this.form.patchValue({ assigneeUserId: '', parentTicketId: '' });
    this.members.set([]);
    this.parentTickets.set([]);
    if (!this.permissions.hasProjectPermission(projectId, 'TICKET_CREATE')) return;
    if (this.canAssign()) {
      this.memberService.getMembers(projectId).subscribe({
        next: response => {
          if (this.form.controls.projectId.value === projectId) this.members.set(response.data || []);
        },
        error: error => this.error.set(error?.error?.message || 'Unable to load project members.'),
      });
    }
    if (this.permissions.hasProjectPermission(projectId, 'TICKET_VIEW')) {
      this.ticketService.getTickets({ projectId, page: 0, size: 100 }).subscribe({
        next: response => {
          if (this.form.controls.projectId.value === projectId) {
            this.parentTickets.set((response.data?.content || []).map(({ id, ticketKey, title, type }) => ({ id, ticketKey, title, type })));
          }
        },
      });
    }
  }

  selectFiles(event: Event): void {
    const input = event.target as HTMLInputElement;
    this.addFiles(Array.from(input.files || []));
    input.value = '';
  }

  handleDragOver(event: DragEvent): void {
    event.preventDefault();
    this.fileDragging.set(true);
  }

  handleDragLeave(event: DragEvent): void {
    const target = event.currentTarget as HTMLElement | null;
    if (!target || !event.relatedTarget || !target.contains(event.relatedTarget as Node)) {
      this.fileDragging.set(false);
    }
  }

  handleDrop(event: DragEvent): void {
    event.preventDefault();
    this.fileDragging.set(false);
    this.addFiles(Array.from(event.dataTransfer?.files || []));
  }

  private addFiles(selected: File[]): void {
    const maxBytes = (this.maxAttachmentMb() || Number.MAX_SAFE_INTEGER) * 1024 * 1024;
    const accepted = selected.filter(file => file.size <= maxBytes);
    if (accepted.length !== selected.length) this.error.set(`A selected file exceeds the organization limit of ${this.maxAttachmentMb()} MB.`);
    this.files.update(files => [...files, ...accepted]);
  }

  removeFile(file: File): void { this.files.update(files => files.filter(item => item !== file)); }

  submit(): void {
    if (!this.permissions.hasProjectPermission(this.form.controls.projectId.value, 'TICKET_CREATE') || this.form.invalid || this.submitting()) { this.form.markAllAsTouched(); return; }
    this.submitting.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const request: CreateTicketRequest = {
      projectId: value.projectId,
      type: value.type as TicketType,
      title: value.title,
      description: value.description || undefined,
      priority: value.priority ? value.priority as TicketPriority : undefined,
      assigneeUserId: this.canAssign() ? value.assigneeUserId || undefined : undefined,
      parentTicketId: value.parentTicketId || undefined,
      storyPoints: value.storyPoints === '' ? undefined : Number(value.storyPoints),
      dueDate: value.dueDate || undefined,
      labels: value.labels.split(',').map(label => label.trim()).filter(Boolean),
    };
    this.ticketService.create(request).pipe(finalize(() => this.submitting.set(false))).subscribe({
      next: response => {
        const created: TicketDetail = response.data;
        this.createdTicketId.set(created.id);
        this.uploadNext(created.id, 0);
      },
      error: error => this.error.set(error?.error?.message || 'Unable to create ticket.'),
    });
  }

  private uploadNext(ticketId: string, index: number): void {
    if (index >= this.files().length) {
      if (this.canViewCreatedTicket()) void this.router.navigate(['/tickets']);
      return;
    }
    this.collaboration.uploadAttachment(ticketId, this.files()[index]).subscribe({
      next: () => this.uploadNext(ticketId, index + 1),
      error: error => this.error.set(`Ticket created, but attachment upload failed: ${error?.error?.message || 'Upload error'}`),
    });
  }
}
