import { Component, OnInit, inject, signal } from '@angular/core';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { finalize } from 'rxjs';
import { PlatformService } from '../services/platform.service';
import { PermissionStore } from '../../../core/services/permission-store.service';

@Component({
  standalone: true,
  imports: [ReactiveFormsModule],
  templateUrl: './platform-defaults.component.html',
  styleUrl: './platform-defaults.component.scss',
})
export class PlatformDefaultsComponent implements OnInit {
  private readonly platform = inject(PlatformService);
  private readonly permissions = inject(PermissionStore);
  readonly canManage = () => this.permissions.hasPlatformPermission('PLATFORM_MANAGE_DEFAULTS');
  readonly form = inject(FormBuilder).nonNullable.group({
    defaultTicketPrefix: ['', [Validators.required, Validators.pattern(/^[A-Z]{2,5}$/)]],
    defaultSupportPrefix: ['', [Validators.required, Validators.pattern(/^[A-Z]{2,5}$/)]],
    defaultMaxAttachmentMb: [0, [Validators.required, Validators.min(1), Validators.max(100), Validators.pattern(/^\d+$/)]],
    defaultSupportSlaHours: [0, [Validators.required, Validators.min(1), Validators.max(168), Validators.pattern(/^\d+$/)]],
    defaultTimezone: ['', [Validators.required, Validators.maxLength(60)]],
  });
  readonly loading = signal(false);
  readonly saving = signal(false);
  readonly ready = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  ngOnInit(): void { this.load(); }

  load(): void {
    if (this.loading() || !this.canManage()) return;
    this.loading.set(true);
    this.error.set('');
    this.platform.getDefaults().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: ({ data }) => { this.form.reset(data); this.ready.set(true); },
      error: error => this.error.set(error?.error?.message || 'Unable to load platform defaults.'),
    });
  }

  save(): void {
    if (!this.canManage() || !this.ready() || this.saving() || this.form.invalid) return;
    const defaults = this.form.getRawValue();
    defaults.defaultTimezone = defaults.defaultTimezone.trim();
    if (!defaults.defaultTimezone) { this.error.set('Enter a timezone.'); return; }
    this.saving.set(true);
    this.error.set('');
    this.notice.set('');
    this.platform.updateDefaults(defaults).pipe(finalize(() => this.saving.set(false))).subscribe({
      next: () => this.notice.set('Platform defaults saved.'),
      error: error => this.error.set(error?.error?.message || 'Unable to save platform defaults.'),
    });
  }
}
