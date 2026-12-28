import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { UserDetail } from '../../user/models/user.model';
import { UserService } from '../../user/services/user.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './profile.component.html',
  styleUrl: './profile.component.scss'
})
export class ProfileComponent implements OnInit {
  readonly profile = signal<UserDetail | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  constructor(private users: UserService, readonly permissions: PermissionStore) {}
  ngOnInit(): void {
    this.loading.set(true);
    this.users.getMe().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.profile.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load your profile.'),
    });
  }
  initials(name: string): string { return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase(); }
  displayRole(organizationRole: string | null): string {
    const projectRole = this.permissions.activeProject()?.assignedRoleCode;
    return projectRole ? this.roleLabel(projectRole) : organizationRole ? this.roleLabel(organizationRole) : 'No role assigned';
  }
  roleLabel(role: string): string { return role.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase()); }
}
