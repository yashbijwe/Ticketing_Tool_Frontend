import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { DashboardService } from '../services/dashboard.service';
import { TicketCollaborationService } from '../../ticket/services/ticket-collaboration.service';
import { ItSupportService } from '../../support/services/it-support.service';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let selectedProject: ReturnType<typeof signal<any>>;
  let dashboard: { getMyWork: ReturnType<typeof vi.fn> };
  let support: { getRequests: ReturnType<typeof vi.fn> };
  let permissions: {
    activeProject: ReturnType<typeof computed>;
    effective: ReturnType<typeof computed>;
    hasProjectPermission: ReturnType<typeof vi.fn>;
    hasAnyProjectPermission: ReturnType<typeof vi.fn>;
    hasOrganizationPermission: ReturnType<typeof vi.fn>;
    canSubmitSupport: ReturnType<typeof vi.fn>;
    canWorkSupportQueue: ReturnType<typeof vi.fn>;
  };

  beforeEach(async () => {
    selectedProject = signal(null);
    dashboard = {
      getMyWork: vi.fn(() => of({
        data: {
          kpis: { totalAssignedOpenTickets: 1, inProgressTickets: 0, dueNextSevenDays: 0, overdueTickets: 0 },
          focusTickets: [
            { id: 'ticket-nextwave', ticketKey: 'NXT-1', projectId: 'nextwave', projectKey: 'NXT', projectName: 'NextWave', title: 'Assigned work', status: 'OPEN', priority: 'MEDIUM', dueDate: null, overdue: false, updatedAt: '' },
            { id: 'ticket-apex', ticketKey: 'APX-1', projectId: 'apex', projectKey: 'APX', projectName: 'Apex', title: 'Other role work', status: 'OPEN', priority: 'MEDIUM', dueDate: null, overdue: false, updatedAt: '' },
          ],
          upcomingDeadlines: [],
          myProjects: [],
          openSupportRequests: [{ id: 'support-1', requestNumber: 'SUP-001', subject: 'Laptop issue', category: 'SOFTWARE', status: 'OPEN', createdAt: '2026-12-15' }],
        }
      }))
    };
    support = { getRequests: vi.fn(() => of({ data: { content: [] } })) };
    permissions = {
      activeProject: computed(() => selectedProject()),
      effective: computed(() => ({ userId: 'member-1' })),
      hasProjectPermission: vi.fn(() => true),
      hasAnyProjectPermission: vi.fn(() => true),
      hasOrganizationPermission: vi.fn(() => false),
      canSubmitSupport: vi.fn(() => true),
      canWorkSupportQueue: vi.fn(() => false),
    };

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useValue: dashboard },
        { provide: TicketCollaborationService, useValue: { getActivity: vi.fn() } },
        { provide: ItSupportService, useValue: support },
        { provide: PermissionStore, useValue: permissions },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
  });

  it('shows authorized tickets across projects and IT support requests in organization context', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Select a project/role');
    expect(fixture.nativeElement.textContent).toContain('NXT-1');
    expect(fixture.nativeElement.textContent).toContain('APX-1');
    expect(fixture.nativeElement.querySelector('.dashboard-grid')?.classList.contains('support-only')).toBe(false);
    expect(fixture.nativeElement.textContent).toContain('My IT support requests');
    expect(fixture.nativeElement.textContent).toContain('SUP-001');
    expect(fixture.nativeElement.textContent).not.toContain('Raise IT request');
    expect(fixture.nativeElement.textContent).not.toContain('New ticket');
  });

  it('shows only tickets from the selected project role', () => {
    selectedProject.set({
      userId: 'vedant',
      organizationId: 'org',
      projectId: 'nextwave',
      projectName: 'NextWave',
      projectKey: 'NXT',
      assignedRoleId: 'developer',
      assignedRoleCode: 'DEVELOPER',
      effectiveProjectPermissions: ['TICKET_VIEW'],
    });
    fixture.detectChanges();

    expect(dashboard.getMyWork).toHaveBeenLastCalledWith({ projectId: 'nextwave' });
    expect(fixture.nativeElement.textContent).toContain('NXT-1');
    expect(fixture.nativeElement.textContent).not.toContain('APX-1');
    expect(fixture.nativeElement.textContent).not.toContain('New ticket');
  });

  it('shows assigned support requests to an IT support agent even if the dashboard request fails', () => {
    fixture.destroy();
    dashboard.getMyWork.mockReturnValue(throwError(() => ({ error: { message: 'Dashboard unavailable' } })));
    support.getRequests.mockReturnValue(of({ data: { content: [
      { id: 'support-assigned', requestNumber: 'REQ-088', subject: 'Laptop charger replacement', category: 'HARDWARE', status: 'IN_PROGRESS', createdAt: '2026-12-29' },
    ] } }));
    permissions.canWorkSupportQueue.mockReturnValue(true);
    permissions.hasAnyProjectPermission.mockReturnValue(false);

    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();

    expect(support.getRequests).toHaveBeenCalledWith({ assignedAgentId: 'member-1', page: 0, size: 20 });
    expect([...fixture.nativeElement.querySelector('.dashboard-grid').classList]).toContain('!grid-cols-1');
    expect([...fixture.nativeElement.querySelector('.right-column').classList]).toContain('grid-cols-1');
    expect([...fixture.nativeElement.querySelector('.right-column section').classList]).toContain('w-full');
    expect(fixture.nativeElement.textContent).toContain('Requests assigned to me');
    expect(fixture.nativeElement.textContent).toContain('REQ-088');
    expect(fixture.nativeElement.textContent).toContain('Laptop charger replacement');
    expect(fixture.nativeElement.textContent).toContain('Dashboard unavailable');
  });
});
