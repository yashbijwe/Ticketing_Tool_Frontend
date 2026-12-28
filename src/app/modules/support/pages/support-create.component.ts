import { PermissionStore } from '../../../core/services/permission-store.service';
import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { finalize } from 'rxjs';
import { RouterLink } from '@angular/router';
import { Department } from '../../organization/models/department.model';
import { SUPPORT_CATEGORIES, SupportPriority, SupportRequestSummary } from '../models/support.model';
import { DepartmentService } from '../../organization/services/department.service';
import { ItSupportService } from '../services/it-support.service';

@Component({
  standalone: true,
  imports: [CommonModule, ReactiveFormsModule, RouterLink],
  templateUrl: './support-create.component.html',
  styleUrl: './support-create.component.scss'
})
export class SupportCreateComponent implements OnInit {
  readonly categories = SUPPORT_CATEGORIES;
  readonly departments = signal<Department[]>([]);
  readonly openRequests = signal<SupportRequestSummary[]>([]);
  readonly submitting = signal(false);
  readonly error = signal('');
  readonly form;

  constructor(private permissions: PermissionStore, fb: FormBuilder, private support: ItSupportService, private departmentsApi: DepartmentService, private router: Router) {
    this.form = fb.nonNullable.group({
      subject: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(250)]],
      description: ['', [Validators.required, Validators.maxLength(20000)]],
      category: ['', [Validators.required, Validators.maxLength(60)]],
      priority: ['MEDIUM' as SupportPriority, Validators.required],
      affectedDepartmentId: [''],
      assetTag: ['', Validators.maxLength(100)],
    });
  }

  ngOnInit(): void {
    this.departmentsApi.getDepartments().subscribe({ next: response => this.departments.set(response.data || []) });
    const requesterId = this.permissions.effective()?.userId;
    if (requesterId) {
      this.support.getRequests({ requesterId, page: 0, size: 20 }).subscribe({
        next: response => this.openRequests.set((response.data.content || [])
          .filter(request => request.status !== 'RESOLVED' && request.status !== 'CLOSED')
          .slice(0, 3)),
      });
    }
  }

  categoryLabel(category: string): string {
    return category.charAt(0) + category.slice(1).toLowerCase();
  }

  categoryDescription(category: string): string {
    const descriptions: Record<string, string> = {
      HARDWARE: 'Laptop, monitor, accessories',
      SOFTWARE: 'Install or fix an application',
      ACCESS: 'Drives, systems, VPN',
      NETWORK: 'Wi-Fi, internet, VPN issues',
      EMAIL: 'Outlook and Teams',
      OTHER: 'Anything else',
    };
    return descriptions[category] || '';
  }

  statusLabel(status: string): string {
    return status.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
  }

  submit(): void {
    if (!this.permissions.canSubmitSupport()) { this.error.set('Access denied.'); return; }
    if (this.form.invalid || this.submitting()) {
      this.form.markAllAsTouched();
      return;
    }
    this.submitting.set(true);
    this.error.set('');
    const value = this.form.getRawValue();
    this.support.create({
      subject: value.subject,
      description: value.description,
      category: value.category,
      priority: value.priority,
      affectedDepartmentId: value.affectedDepartmentId || undefined,
      assetTag: value.assetTag || undefined,
    }).pipe(finalize(() => this.submitting.set(false))).subscribe({
      next: response => void this.router.navigate(['/it-support', response.data.id]),
      error: error => this.error.set(error?.error?.message || 'Unable to raise the support request.'),
    });
  }

  cancel(): void { void this.router.navigate(['/it-support']); }
}
