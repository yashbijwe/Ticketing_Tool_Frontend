import { Component, isDevMode, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthStore } from '../../../core/services/auth-store.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './password.component.html'
})
export class PasswordComponent {
  readonly message = signal('');
  readonly error = signal('');
  readonly loading = signal(false);
  readonly resetToken = signal('');
  readonly mode: 'forgot' | 'reset' | 'change';
  readonly heading: string;
  readonly buttonLabel: string;
  readonly form;

  constructor(fb: FormBuilder, route: ActivatedRoute, private auth: AuthStore) {
    this.mode = route.snapshot.data['mode'] || 'forgot';
    this.heading = this.mode === 'change' ? 'Change password' : this.mode === 'forgot' ? 'Reset your password' : 'Set a new password';
    this.buttonLabel = this.mode === 'forgot' ? 'Send reset instructions' : this.mode === 'change' ? 'Change password' : 'Reset password';
    this.resetToken.set(route.snapshot.queryParamMap.get('token') || '');
    this.form = fb.nonNullable.group({
      email: [{ value: '', disabled: this.mode !== 'forgot' }, [Validators.required, Validators.email]],
      token: [{ value: this.resetToken(), disabled: this.mode !== 'reset' }, Validators.required],
      currentPassword: [{ value: '', disabled: this.mode !== 'change' }, Validators.required],
      newPassword: [{ value: '', disabled: this.mode === 'forgot' }, [Validators.required, Validators.minLength(8), Validators.maxLength(100)]],
    });
  }

  submit(): void {
    if (this.form.invalid || this.loading()) { this.form.markAllAsTouched(); return; }
    this.loading.set(true);
    this.error.set('');
    this.message.set('');
    if (this.mode === 'forgot') {
      this.auth.forgotPassword({ email: this.form.controls.email.value }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => {
          this.message.set(response.data?.message || response.message || 'If an active account exists, reset instructions have been issued.');
          this.resetToken.set(isDevMode() ? response.data?.devResetToken || '' : '');
        },
        error: error => this.error.set(error?.error?.message || 'Unable to request a password reset.'),
      });
    } else if (this.mode === 'reset') {
      this.auth.resetPassword({ token: this.form.controls.token.value, newPassword: this.form.controls.newPassword.value }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.message.set(response.message || 'Password reset successfully. Sign in with your new password.'),
        error: error => this.error.set(error?.error?.message || 'Unable to reset the password.'),
      });
    } else {
      this.auth.changePassword({ currentPassword: this.form.controls.currentPassword.value, newPassword: this.form.controls.newPassword.value }).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.message.set(response.message || 'Password changed successfully.'),
        error: error => this.error.set(error?.error?.message || 'Unable to change the password.'),
      });
    }
  }
}
