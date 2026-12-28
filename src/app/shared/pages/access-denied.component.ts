import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthStore } from '../../core/services/auth-store.service';

@Component({
  standalone: true,
  imports: [RouterLink],
  templateUrl: './access-denied.component.html',
  styleUrl: './access-denied.component.scss'
})
export class AccessDeniedComponent {
  constructor(private auth: AuthStore) {}
  homeRoute(): string { return this.auth.session()?.orgRole === 'PLATFORM_ADMIN' ? '/platform/dashboard' : '/my-work'; }
}
