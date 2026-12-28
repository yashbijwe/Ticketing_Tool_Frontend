import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { EMPTY, expand, finalize, reduce, switchMap } from 'rxjs';
import { UserSummary } from '../../user/models/user.model';
import { Department, DepartmentRequest } from '../models/department.model';
import { DepartmentService } from '../services/department.service';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface UserOption { id: string; fullName: string; email: string; status: string; }

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './departments.component.html',
  styleUrl: './departments.component.scss'
})
export class DepartmentsComponent implements OnInit {
  readonly directory = signal<UserSummary[]>([]);
  readonly membersLoading = signal(false);
  readonly departments = signal<Department[]>([]);
  readonly activeUsers = signal<UserOption[]>([]);
  readonly department = signal<Department | null>(null);
  readonly departmentId: string;
  readonly search = signal('');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly editingId = signal<string | null>(null);
  readonly error = signal('');
  readonly removal = signal<Department | null>(null);
  readonly removalError = signal('');
  readonly notice = signal('');
  readonly form;

  constructor(
    fb: FormBuilder,
    route: ActivatedRoute,
    private departmentsApi: DepartmentService,
    private usersApi: UserService,
    readonly permissions: PermissionStore,
  ) {
    this.departmentId = route.snapshot.paramMap.get('departmentId') || '';
    this.form = fb.nonNullable.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      description: ['', Validators.maxLength(500)],
      headUserId: [''],
    });
  }

  ngOnInit(): void {
    if (this.departmentId) {
      this.loadDetail();
      this.loadMembers();
      if (this.canManageMembers()) this.loadList();
    }
    else this.loadList();
    if (this.canManage() && (!this.departmentId || !this.canManageMembers())) {
      this.usersApi.getUsers({ status: 'ACTIVE', size: 100, sort: 'fullName,asc' }).subscribe({
        next: response => this.activeUsers.set((response.data?.content || []) as UserOption[]),
      });
    }
  }

  canManage(): boolean { return this.permissions.hasOrganizationPermission('ORG_MANAGE_TEAMS'); }

  initials(name: string | null | undefined): string {
    return (name || 'Unassigned').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  canManageMembers(): boolean { return this.permissions.hasOrganizationPermission('ORG_MANAGE_USERS'); }
  members(): UserSummary[] { return this.directory().filter(user => user.departmentId === this.departmentId); }
  eligibleUsers(): UserSummary[] { return this.directory().filter(user => user.status === "ACTIVE" && user.departmentId !== this.departmentId); }
  departmentOptions(): Department[] { return this.departments().filter(item => item.id !== this.departmentId); }

  private loadMembers(): void {
    this.membersLoading.set(true);
    const query = this.canManageMembers() ? {} : { departmentId: this.departmentId };
    const page = (index: number) => this.usersApi.getUsers({ ...query, page: index, size: 100, sort: "fullName,asc" });
    page(0).pipe(
      expand(({ data }) => data.pageNumber + 1 < data.totalPages ? page(data.pageNumber + 1) : EMPTY),
      reduce((users, { data }) => users.concat(data.content), [] as UserSummary[]),
      finalize(() => this.membersLoading.set(false)),
    ).subscribe({
      next: users => { this.directory.set(users); if (this.canManageMembers()) this.activeUsers.set(users.filter(user => user.status === "ACTIVE")); },
      error: error => this.error.set(error?.error?.message || "Unable to load department members."),
    });
  }

  addMember(userId: string): void {
    const user = this.eligibleUsers().find(candidate => candidate.id === userId);
    if (user && this.department()) this.changeMembership(user, this.department());
  }

  transferMember(user: UserSummary, departmentId: string): void {
    const destination = this.departmentOptions().find(item => item.id === departmentId);
    if (destination) this.changeMembership(user, destination);
  }

  changeMembership(user: UserSummary, destination: Department | null): void {
    if (!this.canManageMembers() || this.saving()) return;
    const message = destination
      ? "Move " + user.fullName + " from " + (user.departmentName || "no department") + " to " + destination.name + "?"
      : "Remove " + user.fullName + " from this department?";
    if (!confirm(message)) return;
    this.saving.set(true);
    this.error.set("");
    this.notice.set("");
    this.usersApi.getUser(user.id).pipe(
      switchMap(({ data }) => {
        if (data.departmentId !== user.departmentId) throw new Error("The employee department changed. Review the updated membership and try again.");
        return this.usersApi.updateUser(user.id, { fullName: data.fullName, jobTitle: data.jobTitle || undefined,
          phoneNumber: data.phoneNumber || undefined, departmentId: destination?.id ?? null });
      }),
      finalize(() => this.saving.set(false)),
    ).subscribe({
      next: ({ data }) => {
        this.directory.update(users => users.map(item => item.id === user.id ? data : item));
        this.notice.set(destination ? "Employee department updated." : "Employee removed from the department.");
        this.loadDetail();
        this.loadMembers();
      },
      error: error => {
        this.error.set(error?.error?.message || error?.message || "Unable to update department membership.");
        this.loadMembers();
      },
    });
  }

  filteredDepartments(): Department[] {
    const query = this.search().trim().toLowerCase();
    return query ? this.departments().filter(item => `${item.name} ${item.description || ''}`.toLowerCase().includes(query)) : this.departments();
  }

  setSearch(event: Event): void { this.search.set((event.target as HTMLInputElement).value); }

  loadList(): void {
    this.loading.set(true);
    this.error.set('');
    this.departmentsApi.getDepartments({ search: this.search() || undefined }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.departments.set(response.data || []),
      error: error => this.error.set(error?.error?.message || 'Unable to load departments.'),
    });
  }

  loadDetail(): void {
    this.loading.set(true);
    this.departmentsApi.getDepartment(this.departmentId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.department.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load department details.'),
    });
  }

  beginCreate(): void {
    this.editingId.set(null);
    this.form.reset({ name: '', description: '', headUserId: '' });
    this.editing.set(true);
    this.error.set('');
  }

  beginEdit(item: Department): void {
    this.editingId.set(item.id);
    this.form.reset({ name: item.name, description: item.description || '', headUserId: item.headUserId || '' });
    this.editing.set(true);
    this.error.set('');
  }

  cancelEdit(): void { this.editing.set(false); this.editingId.set(null); }

  save(): void {
    if (!this.canManage() || this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    const value = this.form.getRawValue();
    const request: DepartmentRequest = { ...value, headUserId: value.headUserId || null };
    const id = this.editingId();
    const operation = id ? this.departmentsApi.update(id, request) : this.departmentsApi.create(request);
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => { this.cancelEdit(); this.notice.set(id ? 'Department updated.' : 'Department created.'); if (this.departmentId) this.loadDetail(); else this.loadList(); },
      error: error => this.error.set(error?.error?.message || 'Unable to save department.'),
    });
  }

  remove(item: Department, dialog: HTMLDialogElement): void {
    if (!this.canManage() || item.teamsCount > 0 || this.saving()) return;
    this.saving.set(true);
    this.removalError.set('');
    this.notice.set('');
    this.departmentsApi.delete(item.id).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => {
        dialog.close();
        this.notice.set('Department removed.');
        this.loadList();
      },
      error: error => {
        this.removalError.set(error?.error?.message || 'Unable to remove department.');
      },
    });
  }
}
