import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { finalize } from 'rxjs';
import { PlatformAuditSummary } from '../models/platform.model';
import { PlatformService } from '../services/platform.service';

@Component({
  standalone: true,
  imports: [CommonModule],
  templateUrl: './platform-dashboard.component.html',
})
export class PlatformDashboardComponent implements OnInit {
  readonly summary = signal<PlatformAuditSummary | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly organizationCreated = signal(history.state?.organizationCreated === true);
  constructor(private platform: PlatformService) {}
  ngOnInit(): void {
    this.loading.set(true);
    this.platform.getAuditSummary().pipe(finalize(() => this.loading.set(false))).subscribe({
      next: response => this.summary.set(response.data),
      error: error => this.error.set(error?.error?.message || 'Unable to load platform summary.'),
    });
  }
}
