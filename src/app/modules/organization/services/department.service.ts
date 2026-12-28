import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import { Department, DepartmentRequest } from '../models/department.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class DepartmentService {
  constructor(private http: HttpClient) {}
  getDepartments(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<Department[]>>(apiUrl('/departments'), {
      params: apiParams(query),
    });
  }
  getDepartment(id: string) {
    return this.http.get<ApiResponse<Department>>(apiUrl(`/departments/${encodeURIComponent(id)}`));
  }
  create(body: DepartmentRequest) {
    return this.http.post<ApiResponse<Department>>(apiUrl('/departments'), body);
  }
  update(id: string, body: DepartmentRequest) {
    return this.http.put<ApiResponse<Department>>(
      apiUrl(`/departments/${encodeURIComponent(id)}`),
      body,
    );
  }
  delete(id: string) {
    return this.http.delete<ApiResponse<unknown>>(apiUrl(`/departments/${encodeURIComponent(id)}`));
  }
}
