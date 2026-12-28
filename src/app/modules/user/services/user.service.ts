import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse, PageResponse } from '../../../core/models/api.model';
import {
  ChangeUserStatusRequest,
  UpdateUserProfileRequest,
  UserDetail,
  UserDirectoryStats,
  UserSummary,
} from '../models/user.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class UserService {
  constructor(private http: HttpClient) {}
  getMe() {
    return this.http.get<ApiResponse<UserDetail>>(apiUrl('/users/me'));
  }
  getStats() {
    return this.http.get<ApiResponse<UserDirectoryStats>>(apiUrl('/users/stats'));
  }
  getUsers(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<PageResponse<UserSummary>>>(apiUrl('/users'), {
      params: apiParams(query),
    });
  }
  getUser(id: string) {
    return this.http.get<ApiResponse<UserDetail>>(apiUrl(`/users/${encodeURIComponent(id)}`));
  }
  updateUser(id: string, body: UpdateUserProfileRequest) {
    return this.http.put<ApiResponse<UserDetail>>(apiUrl(`/users/${encodeURIComponent(id)}`), body);
  }
  updateStatus(id: string, body: ChangeUserStatusRequest) {
    return this.http.patch<ApiResponse<UserDetail>>(
      apiUrl(`/users/${encodeURIComponent(id)}/status`),
      body,
    );
  }
}
