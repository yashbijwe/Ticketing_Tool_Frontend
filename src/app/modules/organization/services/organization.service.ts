import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import {
  OrganizationDetail,
  UpdateOrganizationRequest,
  UpdateOrganizationSettingsRequest,
} from '../models/organization.model';
import { apiUrl } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class OrganizationService {
  constructor(private http: HttpClient) {}
  get() {
    return this.http.get<ApiResponse<OrganizationDetail>>(apiUrl('/organization'));
  }
  patch(body: UpdateOrganizationRequest) {
    return this.http.patch<ApiResponse<OrganizationDetail>>(apiUrl('/organization'), body);
  }
  updateSettings(body: UpdateOrganizationSettingsRequest) {
    return this.http.put<ApiResponse<OrganizationDetail>>(apiUrl('/organization/settings'), body);
  }
}
