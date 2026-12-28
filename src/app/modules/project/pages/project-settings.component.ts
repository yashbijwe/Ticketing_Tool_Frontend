import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Department } from '../../organization/models/department.model';
import { ProjectDetail, TicketPriority, UpdateProjectRequest } from '../models/project.model';
import { DepartmentService } from '../../organization/services/department.service';
import { ProjectService } from '../services/project.service';
import { UserService } from '../../user/services/user.service';

interface UserOption { id: string; fullName: string; email: string; status: string; }
const dateRangeValidator: ValidatorFn = control => {
  const start = control.get('startDate')?.value;
  const end = control.get('targetEndDate')?.value;
  return start && end && start > end ? { invalidDateRange: true } satisfies ValidationErrors : null;
};

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './project-settings.component.html',
  styleUrl: './project-settings.component.scss'
})
export class ProjectSettingsComponent implements OnInit {
  readonly project = signal<ProjectDetail | null>(null);
  readonly departments = signal<Department[]>([]);
  readonly activeUsers = signal<UserOption[]>([]);
  readonly projectId: string;
  readonly saving = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly form;

  constructor(fb: FormBuilder, route: ActivatedRoute, private projects: ProjectService, private departmentsApi: DepartmentService, private usersApi: UserService) {
    this.projectId = route.snapshot.paramMap.get('projectId') || '';
    this.form = fb.nonNullable.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      description: ['', Validators.maxLength(1000)],
      departmentId: [''],
      leadUserId: ['', Validators.required],
      defaultPriority: ['MEDIUM' as TicketPriority, Validators.required],
      startDate: [''],
      targetEndDate: [''],
    }, { validators: dateRangeValidator });
  }

  ngOnInit(): void {
    this.projects.getProject(this.projectId).subscribe({
      next: response => { const project = response.data; this.project.set(project); this.form.patchValue({ name: project.name, description: project.description || '', departmentId: project.departmentId || '', leadUserId: project.leadUserId, defaultPriority: project.defaultPriority, startDate: project.startDate || '', targetEndDate: project.targetEndDate || '' }); },
      error: error => this.error.set(error?.error?.message || 'Unable to load project settings.'),
    });
    this.departmentsApi.getDepartments().subscribe({ next: response => this.departments.set(response.data || []) });
    this.usersApi.getUsers({ status: 'ACTIVE', size: 100, sort: 'fullName,asc' }).subscribe({ next: response => this.activeUsers.set(response.data?.content || []) });
  }

  save(): void {
    if (this.form.invalid || this.saving()) return;
    this.saving.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const request: UpdateProjectRequest = { ...value, description: value.description || undefined, departmentId: value.departmentId || undefined, startDate: value.startDate || undefined, targetEndDate: value.targetEndDate || undefined };
    this.projects.update(this.projectId, request).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.project.set(response.data); this.notice.set('Project settings saved.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to save project settings.'),
    });
  }

  toggleArchive(project: ProjectDetail): void {
    const archiving = project.status !== 'ARCHIVED';
    if (!confirm(`${archiving ? 'Archive' : 'Restore'} ${project.name}?`)) return;
    this.saving.set(true);
    const operation = archiving ? this.projects.archive(this.projectId) : this.projects.restore(this.projectId);
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.project.set(response.data); this.notice.set(archiving ? 'Project archived.' : 'Project restored.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to change project status.'),
    });
  }
}
