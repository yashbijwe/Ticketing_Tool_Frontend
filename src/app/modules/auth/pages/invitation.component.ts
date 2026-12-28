import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { InvitationService } from '../services/invitation.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './invitation.component.html',
  styleUrl: './invitation.component.scss'
})
export class InvitationComponent {
  readonly mode: 'accept' | 'decline';
  readonly loading = signal(false);
  readonly error = signal('');
  readonly success = signal('');
  readonly form;

  constructor(fb: FormBuilder, route: ActivatedRoute, private invitations: InvitationService, private router: Router) {
    this.mode = route.snapshot.data['mode'] === 'decline' ? 'decline' : 'accept';
    this.form = fb.nonNullable.group({
      token: [route.snapshot.queryParamMap.get('token') || '', Validators.required],
      fullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      password: ['', [Validators.minLength(8), Validators.maxLength(100)]],
      jobTitle: ['', Validators.maxLength(100)],
    });
  }

  accept(): void {
    if (this.form.invalid || this.loading()) {
      this.form.markAllAsTouched();
      return;
    }
    this.loading.set(true);
    this.error.set('');
    const { token, fullName, password, jobTitle } = this.form.getRawValue();
    this.invitations.accept({ token, fullName, password: password || undefined, jobTitle: jobTitle || undefined })
      .pipe(finalize(() => this.loading.set(false)))
      .subscribe({
        next: () => this.success.set('Invitation accepted. You can now sign in.'),
        error: error => this.error.set(error?.error?.message || 'Unable to accept this invitation.'),
      });
  }

  decline(): void {
    const token = this.form.controls.token.value;
    if (!token || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.invitations.decline(token).pipe(finalize(() => this.loading.set(false))).subscribe({
      next: () => this.success.set('Invitation declined.'),
      error: error => this.error.set(error?.error?.message || 'Unable to decline this invitation.'),
    });
  }
}
