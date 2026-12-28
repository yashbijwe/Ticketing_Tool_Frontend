import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import {
  AddTicketCommentRequest,
  TicketActivity,
  TicketDetail,
  UpdateTicketCommentRequest,
} from '../models/ticket.model';
import { apiUrl } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class TicketCollaborationService {
  constructor(private http: HttpClient) {}
  getComments(ticketId: string) {
    return this.http.get<ApiResponse<TicketDetail['comments']>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/comments`),
    );
  }
  addComment(ticketId: string, body: AddTicketCommentRequest) {
    return this.http.post<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/comments`),
      body,
    );
  }
  updateComment(ticketId: string, commentId: string, body: UpdateTicketCommentRequest) {
    return this.http.put<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/comments/${encodeURIComponent(commentId)}`),
      body,
    );
  }
  deleteComment(ticketId: string, commentId: string) {
    return this.http.delete<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/comments/${encodeURIComponent(commentId)}`),
    );
  }
  uploadAttachment(ticketId: string, file: File) {
    const form = new FormData();
    form.append('file', file);
    return this.http.post<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/attachments`),
      form,
    );
  }
  deleteAttachment(ticketId: string, attachmentId: string) {
    return this.http.delete<ApiResponse<unknown>>(
      apiUrl(
        `/tickets/${encodeURIComponent(ticketId)}/attachments/${encodeURIComponent(attachmentId)}`,
      ),
    );
  }
  watch(ticketId: string) {
    return this.http.post<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/watch`),
      {},
    );
  }
  unwatch(ticketId: string) {
    return this.http.delete<ApiResponse<unknown>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/watch`),
    );
  }
  getActivity(ticketId: string) {
    return this.http.get<ApiResponse<TicketActivity[]>>(
      apiUrl(`/tickets/${encodeURIComponent(ticketId)}/activity`),
    );
  }
}
