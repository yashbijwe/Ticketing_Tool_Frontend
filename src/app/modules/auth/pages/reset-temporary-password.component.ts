import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { AbstractControl, FormBuilder, ReactiveFormsModule, ValidationErrors, ValidatorFn, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { AuthStore } from '../../../core/services/auth-store.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

const passwordPolicy = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,100}$/;

const passwordPairValidator: ValidatorFn = (control: AbstractControl): ValidationErrors | null => {
  const currentPassword = control.get('currentPassword')?.value;
  const newPassword = control.get('newPassword')?.value;
  const confirmPassword = control.get('confirmPassword')?.value;
  const errors: ValidationErrors = {};
  if (newPassword && currentPassword === newPassword) errors['sameAsTemporaryPassword'] = true;
  if (confirmPassword && newPassword !== confirmPassword) errors['passwordMismatch'] = true;
  return Object.keys(errors).length ? errors : null;
};

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './reset-temporary-password.component.html',
  styleUrl: './reset-temporary-password.component.scss'
})
export class ResetTemporaryPasswordComponent {
  readonly loading = signal(false);
  readonly error = signal('');
  readonly showCurrent = signal(false);
  readonly showNew = signal(false);
  readonly showConfirm = signal(false);
  readonly form;

  constructor(
    fb: FormBuilder,
    private auth: AuthStore,
    private permissions: PermissionStore,
    private router: Router,
  ) {
    this.form = fb.nonNullable.group({
      currentPassword: ['', Validators.required],
      newPassword: ['', [Validators.required, Validators.pattern(passwordPolicy)]],
      confirmPassword: ['', Validators.required],
    }, { validators: passwordPairValidator });
  }

  fieldInvalid(name: 'currentPassword' | 'newPassword' | 'confirmPassword'): boolean {
    const control = this.form.controls[name];
    return control.invalid && control.touched;
  }

  hasMinimumLength(): boolean { return this.form.controls.newPassword.value.length >= 8; }
  hasUppercase(): boolean { return /[A-Z]/.test(this.form.controls.newPassword.value); }
  hasLowercase(): boolean { return /[a-z]/.test(this.form.controls.newPassword.value); }
  hasNumber(): boolean { return /\d/.test(this.form.controls.newPassword.value); }
  hasSpecialCharacter(): boolean { return /[^A-Za-z0-9]/.test(this.form.controls.newPassword.value); }

  submit(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    const { currentPassword, newPassword } = this.form.getRawValue();
    this.auth.changePassword({ currentPassword, newPassword }).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => {
        this.permissions.clear();
        this.auth.clearSession();
        void this.router.navigate(['/login'], { queryParams: { passwordChanged: 'true' } });
      },
      error: error => this.error.set(error?.error?.message || 'Unable to change your password. Verify your current password and try again.'),
    });
  }

  logout(): void {
    this.permissions.clear();
    this.auth.clearSession();
    void this.router.navigate(['/login']);
  }
}