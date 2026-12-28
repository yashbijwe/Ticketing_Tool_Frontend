import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../../../core/models/api.model';
import { AcceptInvitationRequest } from '../../../core/models/auth.model';
import { InviteUserRequest } from '../../user/models/user.model';
import { apiUrl } from '../../../core/services/api-request';

@Injectable({ providedIn: 'root' })
export class InvitationService {
  constructor(private http: HttpClient) {}
  create(body: InviteUserRequest) {
    return this.http.post<ApiResponse<unknown>>(apiUrl('/invitations'), body);
  }
  accept(body: AcceptInvitationRequest) {
    return this.http.post<ApiResponse<unknown>>(apiUrl('/invitations/accept'), body);
  }
  decline(token: string) {
    return this.http.post<ApiResponse<unknown>>(
      apiUrl('/invitations/decline'),
      {},
      { params: { token } },
    );
  }
  getResendableInvitation(userId: string) {
    return this.http.get<ApiResponse<string | null>>(
      apiUrl(`/invitations/users/${encodeURIComponent(userId)}/resendable`),
    );
  }
  resend(id: string) {
    return this.http.post<ApiResponse<unknown>>(
      apiUrl(`/invitations/${encodeURIComponent(id)}/resend`),
      {},
    );
  }
}
