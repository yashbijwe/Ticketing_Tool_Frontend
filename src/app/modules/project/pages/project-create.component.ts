import { PROJECT_ROLES, isProjectRole } from '../models/project.model';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Department } from '../../organization/models/department.model';
import { CreateProjectRequest, ProjectMemberRequest, ProjectRole, ProjectTemplate, TicketPriority } from '../models/project.model';
import { DepartmentService } from '../../organization/services/department.service';
import { PlatformService } from '../../platform/services/platform.service';
import { ProjectService } from '../services/project.service';
import { UserService } from '../../user/services/user.service';

interface UserOption { id: string; fullName: string; email: string; status: string; }

const dateRangeValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const start = control.get('startDate')?.value;
  const end = control.get('targetEndDate')?.value;
  return start && end && start > end ? { invalidDateRange: true } : null;
};

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './project-create.component.html',
  styleUrl: './project-create.component.scss'
})
export class ProjectCreateComponent implements OnInit {
  readonly templates = signal<ProjectTemplate[]>([]);
  readonly departments = signal<Department[]>([]);
  readonly activeUsers = signal<UserOption[]>([]);
  readonly initialMembers = signal<ProjectMemberRequest[]>([]);
  readonly memberUserId = signal('');
  readonly memberRole = signal<Exclude<ProjectRole, 'STAKEHOLDER'>>('DEVELOPER');
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly projectRoles: ProjectRole[] = [...PROJECT_ROLES];
  readonly form;

  constructor(
    fb: FormBuilder,
    private router: Router,
    private projects: ProjectService,
    private platform: PlatformService,
    private departmentsApi: DepartmentService,
    private usersApi: UserService,
    readonly permissions: PermissionStore,
  ) {
    this.form = fb.nonNullable.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      projectKey: ['', [Validators.required, Validators.pattern(/^[A-Z][A-Z0-9]{1,9}$/)]],
      description: ['', Validators.maxLength(1000)],
      departmentId: [''],
      templateId: [''],
      leadUserId: ['', Validators.required],
      defaultPriority: ['MEDIUM' as TicketPriority, Validators.required],
      startDate: [''],
      targetEndDate: [''],
    }, { validators: dateRangeValidator });
  }

  ngOnInit(): void {
    this.platform.getTemplates().subscribe({
      next: response => {
        this.templates.set(response.data || []);
        const templateId = this.form.controls.templateId.value;
        if (!templateId) this.memberRole.set('DEVELOPER');
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load project templates.')
    });
    this.departmentsApi.getDepartments().subscribe({ next: response => this.departments.set(response.data || []) });
    this.usersApi.getUsers({ status: 'ACTIVE', size: 100, sort: 'fullName,asc' }).subscribe({ next: response => this.activeUsers.set(response.data?.content || []) });
  }

  normalizeKey(event: Event): void {
    const input = event.target as HTMLInputElement;
    const normalized = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 10);
    input.value = normalized;
    this.form.controls.projectKey.setValue(normalized);
  }

  availableMembers(): UserOption[] {
    const selected = new Set(this.initialMembers().map(member => member.userId));
    const leadUserId = this.form.controls.leadUserId.value;
    return this.activeUsers().filter(user => !selected.has(user.id) && user.id !== leadUserId);
  }

  userName(userId: string): string {
    const user = this.activeUsers().find(item => item.id === userId);
    return user ? `${user.fullName} · ${user.email}` : userId;
  }

  roleLabel(role: string): string { return role.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }

  addInitialMember(): void {
    const userId = this.memberUserId();
    if (!userId || userId === this.form.controls.leadUserId.value || this.initialMembers().some(member => member.userId === userId)) return;
    this.initialMembers.update(members => [...members, { userId, projectRole: this.memberRole() }]);
    this.memberUserId.set('');
  }

  removeInitialMember(userId: string): void { this.initialMembers.update(members => members.filter(member => member.userId !== userId)); }

  onTemplateChange(): void {
    const template = this.templates().find(item => item.id === this.form.controls.templateId.value);
    if (!template?.defaultRoles?.length) {
      this.projectRoles.splice(0, this.projectRoles.length, ...PROJECT_ROLES);
      this.memberRole.set('DEVELOPER');
      return;
    }
    const eligibleRoles = template.defaultRoles.filter(isProjectRole);
    this.projectRoles.splice(0, this.projectRoles.length, ...eligibleRoles);
    if (!eligibleRoles.includes(this.memberRole())) this.memberRole.set(eligibleRoles[0] || 'DEVELOPER');
  }

  submit(): void {
    if (this.initialMembers().some(member => !this.projectRoles.includes(member.projectRole))) {
      this.error.set('Remove members with roles unavailable in this template before creating the project.');
      return;
    }
    if (!this.permissions.canCreateProject() || this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    const request: CreateProjectRequest = {
      ...value,
      description: value.description || undefined,
      departmentId: value.departmentId || undefined,
      templateId: value.templateId || undefined,
      startDate: value.startDate || undefined,
      targetEndDate: value.targetEndDate || undefined,
      initialMembers: this.initialMembers().filter(member => member.userId !== value.leadUserId),
    };
    this.projects.create(request).pipe(finalize(() => this.submitting.set(false))).subscribe({
      next: response => {
        this.permissions.reload().subscribe({
          next: () => void this.router.navigate(this.permissions.hasProjectPermission(response.data.id, 'PROJECT_VIEW')
            ? ['/projects', response.data.id] : ['/projects']),
          error: () => void this.router.navigate(['/my-work']),
        });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to create project.'),
    });
  }
}
