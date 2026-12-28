import { Component, OnInit, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { finalize } from 'rxjs';
import { ProjectTemplate } from '../../project/models/project.model';
import { PlatformService } from '../services/platform.service';

@Component({
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './platform-templates.component.html',
  styleUrl: './platform-templates.component.scss'
})
export class PlatformTemplatesComponent implements OnInit {
  readonly templates = signal<ProjectTemplate[]>([]);
  readonly template = signal<ProjectTemplate | null>(null);
  readonly loading = signal(false);
  readonly error = signal('');
  private readonly templateCode: string;
  constructor(route: ActivatedRoute, private platform: PlatformService) { this.templateCode = route.snapshot.paramMap.get('templateCode') || ''; }
  ngOnInit(): void {
    this.loading.set(true);
    if (this.templateCode) {
      this.platform.getTemplate(this.templateCode).pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.template.set(response.data),
        error: error => this.error.set(error?.error?.message || 'Unable to load this template.'),
      });
    } else {
      this.platform.getTemplates().pipe(finalize(() => this.loading.set(false))).subscribe({
        next: response => this.templates.set(response.data),
        error: error => this.error.set(error?.error?.message || 'Unable to load project templates.'),
      });
    }
  }
}
