import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse, PageResponse } from '../../../core/models/api.model';
import {
  AssignTicketRequest,
  ChangeTicketStatusRequest,
  CreateTicketRequest,
  TicketDetail,
  TicketSummary,
  UpdateTicketRequest,
} from '../models/ticket.model';
import { apiUrl, apiParams } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class TicketService {
  constructor(private http: HttpClient) {}
  getTickets(query: Record<string, string | number | boolean | undefined> = {}) {
    return this.http.get<ApiResponse<PageResponse<TicketSummary>>>(apiUrl('/tickets'), {
      params: apiParams(query),
    });
  }
  getTicket(id: string) {
    return this.http.get<ApiResponse<TicketDetail>>(apiUrl(`/tickets/${encodeURIComponent(id)}`));
  }
  getTicketByKey(key: string) {
    return this.http.get<ApiResponse<TicketDetail>>(
      apiUrl(`/tickets/key/${encodeURIComponent(key)}`),
    );
  }
  create(body: CreateTicketRequest) {
    return this.http.post<ApiResponse<TicketDetail>>(apiUrl('/tickets'), body);
  }
  update(id: string, body: UpdateTicketRequest) {
    return this.http.put<ApiResponse<TicketDetail>>(
      apiUrl(`/tickets/${encodeURIComponent(id)}`),
      body,
    );
  }
  updateStatus(id: string, body: ChangeTicketStatusRequest) {
    return this.http.patch<ApiResponse<TicketDetail>>(
      apiUrl(`/tickets/${encodeURIComponent(id)}/status`),
      body,
    );
  }
  assign(id: string, body: AssignTicketRequest) {
    return this.http.patch<ApiResponse<TicketDetail>>(
      apiUrl(`/tickets/${encodeURIComponent(id)}/assign`),
      body,
    );
  }
  delete(id: string) {
    return this.http.delete<ApiResponse<unknown>>(apiUrl(`/tickets/${encodeURIComponent(id)}`));
  }
}
