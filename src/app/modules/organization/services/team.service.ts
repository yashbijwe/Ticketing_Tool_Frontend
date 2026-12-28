import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import { AddTeamMemberRequest, Team, TeamRequest } from '../models/team.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class TeamService {
  constructor(private http: HttpClient) {}
  getTeams(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<Team[]>>(apiUrl('/teams'), { params: apiParams(query) });
  }
  getTeam(id: string) {
    return this.http.get<ApiResponse<Team>>(apiUrl(`/teams/${encodeURIComponent(id)}`));
  }
  create(body: TeamRequest) {
    return this.http.post<ApiResponse<Team>>(apiUrl('/teams'), body);
  }
  update(id: string, body: TeamRequest) {
    return this.http.put<ApiResponse<Team>>(apiUrl(`/teams/${encodeURIComponent(id)}`), body);
  }
  addMember(id: string, body: AddTeamMemberRequest) {
    return this.http.post<ApiResponse<Team>>(
      apiUrl(`/teams/${encodeURIComponent(id)}/members`),
      body,
    );
  }
  removeMember(id: string, userId: string) {
    return this.http.delete<ApiResponse<Team>>(
      apiUrl(`/teams/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`),
    );
  }
}
