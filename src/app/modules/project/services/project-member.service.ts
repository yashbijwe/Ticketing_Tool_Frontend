import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import {
  ProjectMember,
  ProjectMemberRequest,
  UpdateProjectMemberRoleRequest,
} from '../models/project.model';
import { apiUrl } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class ProjectMemberService {
  constructor(private http: HttpClient) {}
  getMembers(projectId: string) {
    return this.http.get<ApiResponse<ProjectMember[]>>(
      apiUrl(`/projects/${encodeURIComponent(projectId)}/members`),
    );
  }
  addMember(projectId: string, body: ProjectMemberRequest) {
    return this.http.post<ApiResponse<ProjectMember>>(
      apiUrl(`/projects/${encodeURIComponent(projectId)}/members`),
      body,
    );
  }
  updateRole(projectId: string, userId: string, body: UpdateProjectMemberRoleRequest) {
    return this.http.patch<ApiResponse<ProjectMember>>(
      apiUrl(
        `/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}/role`,
      ),
      body,
    );
  }
  removeMember(projectId: string, userId: string) {
    return this.http.delete<ApiResponse<unknown>>(
      apiUrl(`/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`),
    );
  }
}
