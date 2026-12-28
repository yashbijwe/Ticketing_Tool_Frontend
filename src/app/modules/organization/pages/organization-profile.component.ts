import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { OrganizationDetail, OrganizationSettings, UpdateOrganizationSettingsRequest } from '../models/organization.model';
import { OrganizationService } from '../services/organization.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule],
  templateUrl: './organization-profile.component.html',
  styleUrl: './organization-profile.component.scss'
})
export class OrganizationProfileComponent implements OnInit {
  readonly organization = signal<OrganizationDetail | null>(null);
  readonly loading = signal(false);
  readonly savingProfile = signal(false);
  readonly savingSettings = signal(false);
  readonly error = signal('');
  readonly notice = signal('');
  readonly profileForm;
  readonly settingsForm;

  constructor(fb: FormBuilder, private organizations: OrganizationService, readonly permissions: PermissionStore) {
    this.profileForm = fb.nonNullable.group({
      name: ['', [Validators.required, Validators.minLength(2), Validators.maxLength(120)]],
      description: ['', Validators.maxLength(500)],
      logoUrl: ['', Validators.maxLength(500)],
    });
    this.settingsForm = fb.nonNullable.group({
      timezone: ['', [Validators.required, Validators.maxLength(60)]],
      dateFormat: ['', [Validators.required, Validators.maxLength(30)]],
      ticketPrefix: ['', [Validators.required, Validators.pattern(/^[A-Z]{2,5}$/)]],
      supportPrefix: ['', [Validators.required, Validators.pattern(/^[A-Z]{2,5}$/)]],
      defaultPriority: ['MEDIUM' as OrganizationSettings['defaultPriority'], Validators.required],
      maxAttachmentMb: [25, [Validators.required, Validators.min(1), Validators.max(100)]],
      reopenResolvedOnReply: [false],
      m365SsoEnabled: [false],
      notifyOnTicketAssigned: [false],
      notifyOnStatusChanged: [false],
      notifyOnCommentAndMention: [false],
      dailySummaryEmailEnabled: [false],
    });
  }

  ngOnInit(): void { this.load(); }

  canEdit(): boolean { return this.permissions.hasOrganizationPermission('ORG_EDIT_SETTINGS'); }

  initials(name: string): string {
    return name.split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  load(): void {
    this.loading.set(true);
    this.error.set('');
    this.organizations.get().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const org = response.data;
        this.organization.set(org);
        this.profileForm.patchValue({ name: org.name, description: org.description || '', logoUrl: org.logoUrl || '' });
        if (org.settings) this.settingsForm.patchValue(org.settings);
      },
      error: error => this.error.set(error?.error?.message || 'Unable to load organization details.'),
    });
  }

  saveProfile(): void {
    if (!this.canEdit() || this.profileForm.invalid || this.savingProfile()) return;
    this.savingProfile.set(true);
    this.notice.set('');
    this.organizations.patch(this.profileForm.getRawValue()).pipe(finalize(() => this.savingProfile.set(false))).subscribe({
      next: response => { this.organization.set(response.data); this.notice.set('Organization profile saved.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to save organization profile.'),
    });
  }

  saveSettings(): void {
    if (!this.canEdit() || this.settingsForm.invalid || this.savingSettings()) return;
    this.savingSettings.set(true);
    this.notice.set('');
    const request = this.settingsForm.getRawValue() as UpdateOrganizationSettingsRequest;
    this.organizations.updateSettings(request).pipe(finalize(() => this.savingSettings.set(false))).subscribe({
      next: response => { this.organization.set(response.data); this.notice.set('Workspace settings saved.'); },
      error: error => this.error.set(error?.error?.message || 'Unable to save workspace settings.'),
    });
  }
}
