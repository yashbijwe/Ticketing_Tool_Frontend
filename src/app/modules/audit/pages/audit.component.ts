import { DatePipe, JsonPipe } from '@angular/common';
import { Component, DestroyRef, OnInit, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormBuilder, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { AuditLog } from '../models/audit.model';
import { AuditService } from '../services/audit.service';

@Component({
  standalone: true,
  imports: [DatePipe, JsonPipe, ReactiveFormsModule, RouterLink],
  templateUrl: './audit.component.html',
  styleUrl: './audit.component.scss',
})
export class AuditComponent implements OnInit {
  private readonly audit = inject(AuditService);
  private readonly destroyRef = inject(DestroyRef);
  readonly id = inject(ActivatedRoute).snapshot.paramMap.get('auditLogId');
  readonly filters = inject(FormBuilder).nonNullable.group({
    search: '', entityType: '', entityKey: '', entityId: '', actorUserId: '', action: '', from: '', to: '',
  });
  readonly entries = signal<AuditLog[]>([]);
  readonly entry = signal<AuditLog | null>(null);
  readonly page = signal(0);
  readonly totalPages = signal(0);
  readonly hasFilters = signal(false);
  readonly loading = signal(false);
  readonly error = signal('');
  private query: Record<string, string | undefined> = {};

  actionLabel(action: string): string {
    return action.replaceAll('_', ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
  }

  auditDetails(record: AuditLog): string {
    const oldValue = Object.entries(record.oldValues || {}).find(([, value]) => value != null)?.[1];
    const newValue = Object.entries(record.newValues || {}).find(([, value]) => value != null)?.[1];
    if (oldValue === undefined || newValue === undefined) return record.summary;
    return `${this.displayValue(oldValue)} → ${this.displayValue(newValue)}`;
  }

  exportPage(): void {
    const columns = ['When', 'User', 'Action', 'Item', 'Details'];
    const rows = this.entries().map(record => [
      record.createdAt,
      record.actor?.fullName || 'System',
      this.actionLabel(record.action),
      record.entityKey || record.entityType,
      this.auditDetails(record),
    ]);
    const escape = (value: string) => `"${value.replaceAll('"', '""')}"`;
    const csv = [columns, ...rows].map(row => row.map(escape).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `activity-audit-page-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  private displayValue(value: unknown): string {
    return typeof value === 'string' ? value : JSON.stringify(value) ?? String(value);
  }

  initials(name: string | null | undefined): string {
    return (name || 'System').split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join('').toUpperCase();
  }

  ngOnInit(): void {
    if (!this.id) { this.load(0); return; }
    this.loading.set(true);
    this.audit.getAuditLog(this.id).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
      next: response => this.entry.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load the audit record.'),
    });
  }

  search(): void {
    if (this.loading()) return;
    const { from, to, ...filters } = this.filters.getRawValue();
    if (from && to && from > to) { this.error.set('The end date must be on or after the start date.'); return; }
    const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
    if ([filters.entityId, filters.actorUserId].map(value => value.trim()).some(value => value && !uuid.test(value))) {
      this.error.set('Enter a valid UUID for the entity ID or actor user ID.');
      return;
    }
    this.query = {
      ...Object.fromEntries(Object.entries(filters).map(([key, value]) => [key, value.trim() || undefined])),
      fromTimestamp: from ? new Date(`${from}T00:00:00`).toISOString() : undefined,
      toTimestamp: to ? new Date(`${to}T23:59:59.999`).toISOString() : undefined,
    };
    this.hasFilters.set(Object.values(this.query).some(Boolean));
    this.load(0);
  }

  reset(): void {
    if (this.loading()) return;
    this.filters.reset();
    this.query = {};
    this.hasFilters.set(false);
    this.load(0);
  }

  load(page: number): void {
    if (page < 0 || this.loading()) return;
    this.loading.set(true);
    this.error.set('');
    this.audit.getAuditLogs({ ...this.query, page, size: 20 }).pipe(takeUntilDestroyed(this.destroyRef), finalize(() => this.loading.set(false))).subscribe({
      next: response => {
        const data = response?.data;
        if (response?.success === false || !Array.isArray(data?.content) || !Number.isInteger(data.totalPages)) {
          this.entries.set([]);
          this.totalPages.set(0);
          this.error.set("The audit log returned an unexpected response.");
          return;
        }
        this.entries.set(data.content);
        this.page.set(data.pageNumber ?? page);
        this.totalPages.set(data.totalPages);
      },
      error: error => { this.entries.set([]); this.totalPages.set(0); this.error.set(error?.error?.message || 'Unable to load the audit log.'); },
    });
  }
}
