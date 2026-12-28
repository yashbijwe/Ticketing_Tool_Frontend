import { ComponentFixture, TestBed } from '@angular/core/testing';
import { computed, signal } from '@angular/core';
import { provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { DashboardService } from '../services/dashboard.service';
import { TicketCollaborationService } from '../../ticket/services/ticket-collaboration.service';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { DashboardComponent } from './dashboard.component';

describe('DashboardComponent', () => {
  let fixture: ComponentFixture<DashboardComponent>;
  let selectedProject: ReturnType<typeof signal<any>>;
  let dashboard: { getMyWork: ReturnType<typeof vi.fn> };
  let permissions: {
    activeProject: ReturnType<typeof computed>;
    hasProjectPermission: ReturnType<typeof vi.fn>;
    hasOrganizationPermission: ReturnType<typeof vi.fn>;
    canSubmitSupport: ReturnType<typeof vi.fn>;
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
    permissions = {
      activeProject: computed(() => selectedProject()),
      hasProjectPermission: vi.fn(() => true),
      hasOrganizationPermission: vi.fn(() => false),
      canSubmitSupport: vi.fn(() => true),
    };

    await TestBed.configureTestingModule({
      imports: [DashboardComponent],
      providers: [
        provideRouter([]),
        { provide: DashboardService, useValue: dashboard },
        { provide: TicketCollaborationService, useValue: { getActivity: vi.fn() } },
        { provide: PermissionStore, useValue: permissions },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(DashboardComponent);
    fixture.detectChanges();
  });

  it('hides the project-selection notice and gives IT support requests full width in organization context', () => {
    expect(fixture.nativeElement.textContent).not.toContain('Select a project/role');
    expect(fixture.nativeElement.textContent).not.toContain('NXT-1');
    expect(fixture.nativeElement.textContent).not.toContain('APX-1');
    expect(fixture.nativeElement.querySelector('.dashboard-grid')?.classList.contains('support-only')).toBe(true);
    expect(fixture.nativeElement.textContent).toContain('My IT Support Requests');
    expect(fixture.nativeElement.textContent).toContain('SUP-001');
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
  });
});
