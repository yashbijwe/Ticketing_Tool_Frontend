import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { PageResponse } from '../../../core/models/api.model';
import { ProjectCard, ProjectStatus } from '../models/project.model';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { ProjectService } from '../services/project.service';

@Component({
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './projects-list.component.html',
  styleUrl: './projects-list.component.scss'
})
export class ProjectsListComponent implements OnInit {
  readonly statuses: ProjectStatus[] = ['PLANNING', 'ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED'];
  readonly projects = signal<ProjectCard[]>([]);
  readonly view = signal<'grid' | 'table'>('grid');
  readonly openMenu = signal('');
  readonly loading = signal(false);
  readonly error = signal('');
  readonly page = signal(0);
  readonly totalPages = signal(1);
  readonly totalElements = signal(0);
  search = '';
  statusFilter = '';
  visibilityFilter = '';
  leadFilter = '';

  constructor(private projectService: ProjectService, readonly permissions: PermissionStore, private router: Router) {}

  ngOnInit(): void { this.load(); }

  visibleProjects(): ProjectCard[] {
    let list = this.projects();
    if (this.statusFilter) list = list.filter(project => project.status === this.statusFilter);
    if (this.visibilityFilter === 'ACTIVE') list = list.filter(project => project.status !== 'ARCHIVED');
    if (this.visibilityFilter === 'ARCHIVED') list = list.filter(project => project.status === 'ARCHIVED');
    if (this.leadFilter) list = list.filter(project => project.leadFullName === this.leadFilter);
    return list;
  }

  load(): void {
    this.error.set('');
    this.loading.set(true);
    const active = this.permissions.activeProject();
    if (active) {
      this.projects.set([]);
      this.page.set(0);
      this.totalPages.set(1);
      this.totalElements.set(0);
      const query = this.search.trim().toLowerCase();
      this.projectService.getProject(active.projectId).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: ({ data }) => {
          if (data.id !== active.projectId || !this.permissions.hasProjectPermission(data.id, 'PROJECT_VIEW')) return;
          if (![data.name, data.projectKey, data.description].some(value => value?.toLowerCase().includes(query))) return;
          this.projects.set([data]);
          this.totalElements.set(1);
        },
        error: error => this.error.set(error?.error?.message || 'Unable to load the selected project.')
      });
      return;
    }
    this.projectService.getProjects({ search: this.search || undefined, page: this.page(), size: 20 }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.setPage(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load projects.')
    });
  }

  private setPage(data: PageResponse<ProjectCard>): void {
    this.projects.set(data?.content || []);
    this.totalPages.set(Math.max(data?.totalPages || 1, 1));
    this.totalElements.set(data?.totalElements || 0);
  }

  availableLeads(): string[] {
    return [...new Set(this.projects().map(project => project.leadFullName).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  }
  applyFilters(): void { this.page.set(0); this.load(); }
  changePage(delta: number): void { this.page.update(value => Math.max(0, value + delta)); this.load(); }
  statusLabel(status: string): string { return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }
  projectProgress(project: ProjectCard): number { return project.totalTicketsCount ? Math.round(project.openTicketsCount / project.totalTicketsCount * 100) : 0; }
  projectLink(project: ProjectCard): string[] {
    if (this.permissions.hasProjectPermission(project.id, 'PROJECT_VIEW')) return ['/projects', project.id];
    if (this.permissions.hasProjectPermission(project.id, 'PROJECT_MANAGE_MEMBERS')) return ['/projects', project.id, 'members'];
    if (this.permissions.hasProjectPermission(project.id, 'PROJECT_EDIT_SETTINGS')) return ['/projects', project.id, 'settings'];
    return ['/projects'];
  }
  projectMenuAllowed(project: ProjectCard): boolean { return this.permissions.hasProjectPermission(project.id, 'PROJECT_VIEW') || this.permissions.projectSettingsAllowed(project.id) || this.permissions.hasProjectPermission(project.id, 'PROJECT_MANAGE_MEMBERS'); }

  openProject(project: ProjectCard, event: Event, destination: 'dashboard' | 'settings' | 'members' = 'dashboard'): void {
    event.preventDefault();
    let target = destination;
    if (target === 'dashboard' && !this.permissions.hasProjectPermission(project.id, 'PROJECT_VIEW')) {
      target = this.permissions.hasProjectPermission(project.id, 'PROJECT_MANAGE_MEMBERS')
        ? 'members'
        : this.permissions.hasProjectPermission(project.id, 'PROJECT_EDIT_SETTINGS') ? 'settings' : 'dashboard';
    }
    const requiredPermission = target === 'dashboard' ? 'PROJECT_VIEW'
      : target === 'members' ? 'PROJECT_MANAGE_MEMBERS' : 'PROJECT_EDIT_SETTINGS';
    if (!this.permissions.hasProjectPermission(project.id, requiredPermission)) {
      this.error.set('You do not have permission to open this project workspace.');
      return;
    }
    const path = target === 'dashboard' ? ['/projects', project.id] : ['/projects', project.id, target];
    this.permissions.activateProject(project.id).subscribe({
      next: () => { void this.router.navigate(path); },
      error: error => this.error.set(error?.message || 'Unable to open this project.'),
    });
  }

  archive(project: ProjectCard): void {
    if (!this.permissions.projectSettingsAllowed(project.id) || !confirm(`Archive ${project.name}?`)) return;
    this.projectService.archive(project.id).subscribe({ next: () => this.load(), error: error => this.error.set(error?.error?.message || 'Unable to archive project.') });
  }

  restore(project: ProjectCard): void {
    if (!this.permissions.projectSettingsAllowed(project.id) || !confirm(`Restore ${project.name}?`)) return;
    this.projectService.restore(project.id).subscribe({ next: () => this.load(), error: error => this.error.set(error?.error?.message || 'Unable to restore project.') });
  }
}
