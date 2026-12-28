import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlatformService } from '../services/platform.service';
import { finalize } from 'rxjs';

interface PlatformAuditSummary {
  totalOrganizations: number;
  activeOrganizations: number;
  totalPlatformUsers: number;
  activeTemplatesCount: number;
  recentOnboardings: Array<{ organizationId:string; organizationName:string; primaryDomain:string; onboardedBy:string; onboardedAt:string }>;
}

@Component({
  standalone: true,
  imports: [CommonModule],
  templateUrl: './platform-audit.component.html'})
export class PlatformAuditComponent implements OnInit {
  readonly summary = signal<PlatformAuditSummary|null>(null);
  readonly error = signal('');
  readonly loading = signal(false);
  constructor(private platform: PlatformService) {}
  ngOnInit(): void { this.load(); }
  load(): void {
    this.loading.set(true);
    this.platform.getAuditSummary().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.summary.set(response.data as PlatformAuditSummary),
      error: error => this.error.set(error?.error?.message || 'Unable to load platform audit summary.')
    });
  }
}
