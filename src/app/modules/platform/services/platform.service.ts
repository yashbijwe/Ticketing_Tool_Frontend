import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import { OrganizationCreationRequest } from '../../organization/models/organization.model';
import { ProjectTemplate } from '../../project/models/project.model';
import { PlatformAuditSummary, PlatformDefaults } from '../models/platform.model';
import { apiUrl } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class PlatformService {
  constructor(private http: HttpClient) {}
  createOrganization(body: OrganizationCreationRequest) {
    return this.http.post<ApiResponse<unknown>>(apiUrl('/platform/organizations'), body);
  }
  getTemplates() {
    return this.http.get<ApiResponse<ProjectTemplate[]>>(apiUrl('/platform/templates'));
  }
  getTemplate(code: string) {
    return this.http.get<ApiResponse<ProjectTemplate>>(
      apiUrl(`/platform/templates/${encodeURIComponent(code)}`),
    );
  }
  getDefaults() {
    return this.http.get<ApiResponse<PlatformDefaults>>(apiUrl('/platform/defaults'));
  }
  updateDefaults(body: PlatformDefaults) {
    return this.http.put<ApiResponse<unknown>>(apiUrl('/platform/defaults'), body);
  }
  getAuditSummary() {
    return this.http.get<ApiResponse<PlatformAuditSummary>>(apiUrl('/platform/audit-summary'));
  }
}
