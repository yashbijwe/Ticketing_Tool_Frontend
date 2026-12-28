import { PermissionStore } from '../../../core/services/permission-store.service';
import { Component, signal } from '@angular/core';
import { ReactiveFormsModule, FormBuilder, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { PlatformService } from '../services/platform.service';
import { OrganizationCreationRequest } from '../../organization/models/organization.model';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './platform-organizations.component.html',
  styleUrl: './platform-organizations.component.scss'
})
export class PlatformOrganizationsComponent {
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly form;

  constructor(fb: FormBuilder, private platform: PlatformService, private permissions: PermissionStore, private router: Router) {
    this.form = fb.nonNullable.group({
      organizationName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      primaryDomain: ['', [Validators.required, Validators.maxLength(100)]],
      description: ['', Validators.maxLength(500)],
      adminFullName: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(100)]],
      adminEmail: ['', [Validators.required, Validators.email]],
    });
  }

  canCreate(): boolean { return this.permissions.hasPlatformPermission('PLATFORM_ONBOARD_ORG'); }
  cancel(): void { void this.router.navigate(['/platform/dashboard']); }

  submit(): void {
    if (!this.canCreate() || this.form.invalid || this.submitting()) return;
    this.submitting.set(true);
    this.error.set('');
    const formValue = this.form.getRawValue();
    const request: OrganizationCreationRequest = {
      organizationName: formValue.organizationName,
      primaryDomain: formValue.primaryDomain,
      description: formValue.description,
      adminFullName: formValue.adminFullName,
      adminEmail: formValue.adminEmail,
    };
    this.platform.createOrganization(request).subscribe({
      next: () => {
        this.submitting.set(false);
        void this.router.navigate(['/platform/dashboard'], {
          replaceUrl: true,
          state: { organizationCreated: true },
        });
      },
      error: error => {
        this.submitting.set(false);
        this.error.set(error?.error?.message || 'Unable to create organization.');
      }
    });
  }
}
