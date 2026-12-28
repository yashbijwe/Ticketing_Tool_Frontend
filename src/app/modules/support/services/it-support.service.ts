import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse, PageResponse } from '../../../core/models/api.model';
import {
  AddSupportCommentRequest,
  UpdateSupportStatusRequest,
  AssignSupportAgentRequest,
  CreateSupportRequest,
  ResolveSupportRequest,
  SupportQueueMetrics,
  SupportRequestDetail,
  SupportRequestSummary,
} from '../models/support.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class ItSupportService {
  constructor(private http: HttpClient) {}
  getStats() {
    return this.http.get<ApiResponse<SupportQueueMetrics>>(apiUrl('/it-support/stats'));
  }
  getRequests(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<PageResponse<SupportRequestSummary>>>(
      apiUrl('/it-support/requests'),
      { params: apiParams(query) },
    );
  }
  getRequest(id: string) {
    return this.http.get<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}`),
    );
  }
  create(body: CreateSupportRequest) {
    return this.http.post<ApiResponse<SupportRequestDetail>>(apiUrl('/it-support/requests'), body);
  }
  addComment(id: string, body: AddSupportCommentRequest) {
    return this.http.post<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/comments`),
      body,
    );
  }
  updateStatus(id: string, body: UpdateSupportStatusRequest) {
    return this.http.patch<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/status`),
      body,
    );
  }
  assign(id: string, body: AssignSupportAgentRequest) {
    return this.http.patch<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/assign`),
      body,
    );
  }
  resolve(id: string, body: ResolveSupportRequest) {
    return this.http.patch<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/resolve`),
      body,
    );
  }
  close(id: string) {
    return this.http.patch<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/close`),
      {},
    );
  }
  escalate(id: string, targetProjectId: string) {
    return this.http.post<ApiResponse<SupportRequestDetail>>(
      apiUrl(`/it-support/requests/${encodeURIComponent(id)}/escalate`),
      null,
      { params: { targetProjectId } },
    );
  }
}
