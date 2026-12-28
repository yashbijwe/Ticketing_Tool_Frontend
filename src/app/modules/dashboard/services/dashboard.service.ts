import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import { ProjectAnalytics } from '../models/dashboard.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class DashboardService {
  constructor(private http: HttpClient) {}
  getMyWork(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<unknown>>(apiUrl('/dashboard/me'), {
      params: apiParams(query),
    });
  }
  getProject(projectId: string, query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<ProjectAnalytics>>(
      apiUrl(`/dashboard/projects/${encodeURIComponent(projectId)}`),
      { params: apiParams(query) },
    );
  }
}
