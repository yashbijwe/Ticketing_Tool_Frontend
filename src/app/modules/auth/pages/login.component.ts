import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthStore } from '../../../core/services/auth-store.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss'
})
export class LoginComponent {
  readonly showPassword = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly passwordChanged = signal(false);
  readonly form;
  constructor(fb: FormBuilder, route: ActivatedRoute, private auth: AuthStore, private router: Router) {
    this.passwordChanged.set(route.snapshot.queryParamMap.get('passwordChanged') === 'true');
    this.form = fb.nonNullable.group({ email: ['', [Validators.required, Validators.email]], password: ['', Validators.required] });
  }
  submit(): void {
    if (this.form.invalid) return;
    this.loading.set(true); this.error.set('');
    this.auth.login(this.form.getRawValue()).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        const session = this.auth.session();
        if (session?.mustResetPassword) {
          void this.router.navigate(['/reset-temporary-password']);
          return;
        }
        void this.router.navigate([session?.orgRole === 'PLATFORM_ADMIN' ? '/platform/dashboard' : '/my-work']);
      },
      error: error => this.error.set(error?.error?.message || 'Unable to sign in. Check your email and password.')
    });
  }
}
