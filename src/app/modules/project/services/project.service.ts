import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse, PageResponse } from '../../../core/models/api.model';
import {
  CreateProjectRequest,
  ProjectCard,
  ProjectDetail,
  UpdateProjectRequest,
} from '../models/project.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class ProjectService {
  constructor(private http: HttpClient) {}
  getProjects(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<PageResponse<ProjectCard>>>(apiUrl('/projects'), {
      params: apiParams(query),
    });
  }
  getProject(id: string) {
    return this.http.get<ApiResponse<ProjectDetail>>(apiUrl(`/projects/${encodeURIComponent(id)}`));
  }
  create(body: CreateProjectRequest) {
    return this.http.post<ApiResponse<ProjectDetail>>(apiUrl('/projects'), body);
  }
  update(id: string, body: UpdateProjectRequest) {
    return this.http.put<ApiResponse<ProjectDetail>>(
      apiUrl(`/projects/${encodeURIComponent(id)}`),
      body,
    );
  }
  archive(id: string) {
    return this.http.patch<ApiResponse<ProjectDetail>>(
      apiUrl(`/projects/${encodeURIComponent(id)}/archive`),
      {},
    );
  }
  restore(id: string) {
    return this.http.patch<ApiResponse<ProjectDetail>>(
      apiUrl(`/projects/${encodeURIComponent(id)}/restore`),
      {},
    );
  }
}
