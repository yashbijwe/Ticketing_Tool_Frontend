import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AuthStore } from '../../../core/services/auth-store.service';
import { UserService } from '../../user/services/user.service';
import { SupportAgentDetailComponent } from './support-agent-detail.component';
import { ItSupportService } from '../services/it-support.service';

describe('SupportAgentDetailComponent', () => {
  it('loads the selected role-scoped agent and assigned requests', () => {
    const agent = {
      id: 'agent-42',
      fullName: 'Alex Agent',
      email: 'alex@example.test',
      jobTitle: 'Support specialist',
      departmentId: 'dept-1',
      departmentName: 'Technology',
      orgRole: 'IT_SUPPORT_AGENT' as const,
      status: 'ACTIVE' as const,
      lastLoginAt: null,
    };
    const request = {
      id: 'request-9',
      requestNumber: 'IT-009',
      subject: 'Laptop setup',
      category: 'HARDWARE',
      status: 'IN_PROGRESS',
      priority: 'HIGH',
      requester: { id: 'requester-1', fullName: 'Requester', email: 'requester@example.test' },
      assignedAgent: { id: agent.id, fullName: agent.fullName, email: agent.email },
      affectedDepartmentId: null,
      affectedDepartmentName: null,
      slaDueAt: null,
      slaBreached: false,
      linkedTicketId: null,
      linkedTicketKey: null,
      commentsCount: 0,
      createdAt: '2026-12-29T10:00:00Z',
      updatedAt: '2026-12-29T10:00:00Z',
    };
    const getUsers = vi.fn(() => of({ data: { content: [agent], totalPages: 1, totalElements: 1 } }));
    const getRequests = vi.fn(() => of({ data: { content: [request], totalPages: 1, totalElements: 1 } }));
    TestBed.configureTestingModule({
      imports: [SupportAgentDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => agent.id } } } },
        { provide: UserService, useValue: { getUsers } },
        { provide: ItSupportService, useValue: { getRequests } },
        { provide: AuthStore, useValue: { session: () => ({ organizationId: 'org-1', organizationName: 'Example Org' }) } },
      ],
    });

    const fixture = TestBed.createComponent(SupportAgentDetailComponent);
    fixture.detectChanges();

    expect(getUsers).toHaveBeenCalledWith({ role: 'IT_SUPPORT_AGENT', page: 0, size: 20 });
    expect(getRequests).toHaveBeenCalledWith({ assignedAgentId: agent.id, page: 0, size: 20 });
    expect(fixture.nativeElement.textContent).toContain(agent.fullName);
    expect(fixture.nativeElement.textContent).toContain(agent.email);
    expect(fixture.nativeElement.textContent).not.toContain('Agent ID');
    expect(fixture.nativeElement.textContent).not.toContain('Organization ID');
    expect(fixture.nativeElement.textContent).toContain('Example Org');
    expect(fixture.nativeElement.textContent).toContain(request.requestNumber);
    expect(fixture.nativeElement.querySelector('.back')?.getAttribute('href')).toBe('/it-support/agents');
  });

  it('does not show a different user even when returned by the directory', () => {
    const getUsers = vi.fn(() => of({ data: {
      content: [{ id: 'other', fullName: 'Other User', email: 'other@example.test', orgRole: 'ORGANIZATION_MEMBER' }],
      totalPages: 1,
      totalElements: 1,
    } }));
    TestBed.configureTestingModule({
      imports: [SupportAgentDetailComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { paramMap: { get: () => 'other' } } } },
        { provide: UserService, useValue: { getUsers } },
        { provide: ItSupportService, useValue: { getRequests: vi.fn() } },
        { provide: AuthStore, useValue: { session: () => ({ organizationId: 'org-1' }) } },
      ],
    });

    const fixture = TestBed.createComponent(SupportAgentDetailComponent);
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('[role="alert"]')?.textContent).toContain('could not be found');
    expect(fixture.nativeElement.textContent).not.toContain('Other User');
  });
});
