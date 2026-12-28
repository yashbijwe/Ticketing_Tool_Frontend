import { Component, HostListener, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { Department } from '../models/department.model';
import { Team, TeamRequest } from '../models/team.model';
import { DepartmentService } from '../services/department.service';
import { TeamService } from '../services/team.service';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

interface UserOption { id: string; fullName: string; email: string; status: string; }

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './teams.component.html',
  styleUrl: './teams.component.scss'
})
export class TeamsComponent implements OnInit {
  readonly teams = signal<Team[]>([]);
  readonly departments = signal<Department[]>([]);
  readonly activeUsers = signal<UserOption[]>([]);
  readonly selectedMemberIds = signal<string[]>([]);
  readonly memberSearch = signal('');
  readonly memberPickerOpen = signal(false);
  readonly team = signal<Team | null>(null);
  readonly teamId: string;
  readonly search = signal('');
  readonly departmentFilter = signal('');
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly editing = signal(false);
  readonly changingDepartment = signal(false);
  readonly originalTeam = signal<Team | null>(null);
  readonly editingId = signal<string | null>(null);
  readonly error = signal('');
  readonly notice = signal('');
  readonly form;
  readonly memberForm;

  constructor(
    fb: FormBuilder,
    route: ActivatedRoute,
    private teamsApi: TeamService,
    private departmentsApi: DepartmentService,
    private usersApi: UserService,
    readonly permissions: PermissionStore,
  ) {
    this.teamId = route.snapshot.paramMap.get('teamId') || '';
    this.departmentFilter.set(route.snapshot.queryParamMap.get('departmentId') || '');
    this.form = fb.nonNullable.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      description: ['', Validators.maxLength(500)],
      departmentId: ['', Validators.required],
      leadUserId: [''],
    });
    this.memberForm = fb.nonNullable.group({ userId: ['', Validators.required], teamLead: [false] });
  }

  ngOnInit(): void {
    this.departmentsApi.getDepartments().subscribe({ next: response => this.departments.set(response.data || []) });
    if (this.canManage()) {
      this.usersApi.getUsers({ status: 'ACTIVE', size: 100, sort: 'fullName,asc' }).subscribe({
        next: response => this.activeUsers.set((response.data?.content || []) as UserOption[]),
      });
    }
    if (this.teamId) this.loadDetail();
    else this.loadList();
  }

  canManage(): boolean { return this.permissions.hasOrganizationPermission('ORG_MANAGE_TEAMS'); }

  @HostListener('document:click', ['$event'])
  closeMemberPickerOnOutsideClick(event: MouseEvent): void {
    const target = event.target;
    if (!(target instanceof Element) || !target.closest('.member-picker')) {
      this.memberPickerOpen.set(false);
    }
  }

  toggleMemberPicker(): void {
    this.memberPickerOpen.update(open => !open);
  }

  availableUsers(): UserOption[] {
    const existing = new Set(this.team()?.members.map(member => member.userId) || []);
    return this.activeUsers().filter(user => !existing.has(user.id));
  }

  filteredMemberOptions(): UserOption[] {
    const query = this.memberSearch().trim().toLowerCase();
    return this.activeUsers().filter(user =>
      user.status === 'ACTIVE' &&
      (!query || `${user.fullName} ${user.email}`.toLowerCase().includes(query))
    );
  }

  selectedMembers(): UserOption[] {
    const usersById = new Map(this.activeUsers().map(user => [user.id, user]));
    return this.selectedMemberIds()
      .map(id => usersById.get(id))
      .filter((user): user is UserOption => !!user);
  }

  setMemberSearch(event: Event): void {
    this.memberSearch.set((event.target as HTMLInputElement).value);
    this.memberPickerOpen.set(true);
  }

  toggleMember(userId: string): void {
    const user = this.activeUsers().find(item => item.id === userId && item.status === 'ACTIVE');
    if (!user) return;
    this.selectedMemberIds.update(ids => ids.includes(userId)
      ? ids.filter(id => id !== userId)
      : [...ids, userId]);
  }

  removeSelectedMember(userId: string): void {
    this.selectedMemberIds.update(ids => ids.filter(id => id !== userId));
  }

  filteredTeams(): Team[] {
    const search = this.search().trim().toLowerCase();
    return this.teams().filter(team =>
      (!this.departmentFilter() || team.departmentId === this.departmentFilter())
      && (!search || `${team.name} ${team.description || ''} ${team.departmentName}`.toLowerCase().includes(search))
    );
  }

  setSearch(event: Event): void { this.search.set((event.target as HTMLInputElement).value); }
  setDepartmentFilter(event: Event): void { this.departmentFilter.set((event.target as HTMLSelectElement).value); }

  loadList(): void {
    this.loading.set(true);
    this.error.set('');
    this.teamsApi.getTeams({ search: this.search() || undefined, departmentId: this.departmentFilter() || undefined }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.teams.set(response.data || []),
      error: error => this.error.set(error?.error?.message || 'Unable to load teams.'),
    });
  }

  loadDetail(): void {
    this.loading.set(true);
    this.teamsApi.getTeam(this.teamId).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.team.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load team details.'),
    });
  }

  beginCreate(): void {
    this.changingDepartment.set(false);
    this.originalTeam.set(null);
    this.editingId.set(null);
    this.selectedMemberIds.set([]);
    this.memberSearch.set('');
    this.memberPickerOpen.set(false);
    this.form.reset({ name: '', description: '', departmentId: '', leadUserId: '' });
    this.editing.set(true);
    this.error.set('');
  }

  beginEdit(team: Team, departmentOnly = false): void {
    if (!this.canManage() || this.saving()) return;
    this.selectedMemberIds.set([]);
    this.memberSearch.set('');
    this.memberPickerOpen.set(false);
    this.changingDepartment.set(departmentOnly);
    this.originalTeam.set(team);
    this.editingId.set(team.id);
    this.form.reset({ name: team.name, description: team.description || '', departmentId: team.departmentId, leadUserId: team.leadUserId || '' });
    this.editing.set(true);
    this.error.set('');
  }

  retainedLead(): Team | null {
    const team = this.originalTeam();
    return team?.leadUserId && !this.activeUsers().some(user => user.id === team.leadUserId) ? team : null;
  }

  save(): void {
    if (!this.canManage() || this.form.invalid || this.saving()) {
      this.form.markAllAsTouched();
      return;
    }
    const value = this.form.getRawValue();
    const team = this.originalTeam();
    const department = this.departments().find(item => item.id === value.departmentId);
    if (!department || (this.changingDepartment() && team?.departmentId === department.id)) return;
    if (team && team.departmentId !== department.id &&
        !confirm("Move " + team.name + " from " + team.departmentName + " to " + department.name + "?")) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    const id = this.editingId();
    const request: TeamRequest = {
      ...value,
      leadUserId: value.leadUserId || null,
      ...(!id ? { initialMemberIds: [...new Set(this.selectedMemberIds())] } : {}),
    };
    const operation = id ? this.teamsApi.update(id, request) : this.teamsApi.create(request);
    operation.pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => {
        this.editing.set(false);
        this.selectedMemberIds.set([]);
        this.memberSearch.set('');
        this.memberPickerOpen.set(false);
        this.notice.set(id ? 'Team updated.' : 'Team created.');
        if (this.teamId) this.team.set(response.data);
        else this.loadList();
      },
      error: error => this.error.set(error?.error?.message || 'Unable to save team.'),
    });
  }

  addMember(): void {
    const { userId, teamLead } = this.memberForm.getRawValue();
    if (!this.canManage() || !this.teamId || this.saving() || !this.availableUsers().some(user => user.id === userId)) return;
    this.saving.set(true);
    this.error.set('');
    this.teamsApi.addMember(this.teamId, { userId, teamLead }).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.team.set(response.data); this.notice.set('Team member added.'); this.memberForm.reset({ userId: '', teamLead: false }); },
      error: error => this.error.set(error?.error?.message || 'Unable to add this user to the team.'),
    });
  }

  removeMember(userId: string, fullName: string): void {
    if (!this.canManage() || this.saving() || !this.team()?.members.some(member => member.userId === userId) || !confirm(`Remove ${fullName} from this team?`)) return;
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.teamsApi.removeMember(this.teamId, userId).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: response => { this.team.set(response.data); this.notice.set('Team member removed.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to remove team member.'),
    });
  }
}
