import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse, PageResponse } from '../../../core/models/api.model';
import { AuditLog } from '../models/audit.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class AuditService {
  constructor(private http: HttpClient) {}
  getAuditLogs(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<PageResponse<AuditLog>>>(apiUrl('/audit-logs'), {
      params: apiParams(query),
    });
  }
  getAuditLog(id: string) {
    return this.http.get<ApiResponse<AuditLog>>(apiUrl(`/audit-logs/${encodeURIComponent(id)}`));
  }
  getEntityActivity(entityType: string, entityId: string) {
    return this.http.get<ApiResponse<AuditLog[]>>(
      apiUrl(
        `/audit-logs/entities/${encodeURIComponent(entityType)}/${encodeURIComponent(entityId)}`,
      ),
    );
  }
}
