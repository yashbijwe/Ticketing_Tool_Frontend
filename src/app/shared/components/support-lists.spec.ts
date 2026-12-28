import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of, throwError } from 'rxjs';
import { vi } from 'vitest';
import { ItSupportService } from '../../modules/support/services/it-support.service';
import { PermissionStore } from '../../core/services/permission-store.service';
import { TicketService } from '../../modules/ticket/services/ticket.service';
import { WorkspaceListComponent } from './workspace-list.component';

describe('Support lists', () => {
  it('binds all support dashboard metric values from the stats response', () => {
    const stats = {
      totalRequests: 12,
      openRequests: 3,
      inProgressRequests: 4,
      waitingOnUserRequests: 2,
      unassignedRequests: 1,
      escalatedRequests: 2,
      resolvedRequests: 5,
      closedRequests: 6,
      resolvedTodayCount: 1,
      averageResolutionHours: 1.4,
    };
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(),
      {provide: ActivatedRoute, useValue: {snapshot: {data: {title: 'IT Support', supportView: 'dashboard'}}}},
      {provide: ItSupportService, useValue: {
        getRequests: vi.fn(() => of({data: {content: [], totalPages: 1, totalElements: 0}})),
        getStats: vi.fn(() => of({data: stats})),
      }},
      {provide: PermissionStore, useValue: {
        effective: () => ({userId: 'admin', organizationRole: 'IT_SUPPORT_ADMIN'}),
        supportLinks: () => [{path: 'dashboard', label: 'Support Dashboard'}],
        canSubmitSupport: () => true,
        isSupportAdmin: () => true,
        canViewSupportRequest: () => true,
      }},
    ]});
    const fixture = TestBed.createComponent(WorkspaceListComponent);
    fixture.componentInstance.ngOnInit();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('h1')?.textContent.trim()).toBe('IT Support requests');
    expect(fixture.nativeElement.querySelector('header nav')).toBeNull();
    expect(fixture.nativeElement.querySelector('h2')?.textContent.trim()).not.toBe('Support Dashboard');
    expect(fixture.nativeElement.querySelector('header a.primary')).toBeNull();
    const text = fixture.nativeElement.textContent;
    expect(text).toContain('New');
    expect(text).toContain('In progress');
    expect(text).toContain('Waiting on user');
    expect(text).toContain('Resolved today');
    expect(text).not.toContain('My requests');
    const metrics = [...fixture.nativeElement.querySelectorAll('.support-metrics article')];
    expect(metrics).toHaveLength(4);
    expect(metrics.map(metric => metric.querySelector('strong')?.textContent)).toEqual(['3', '2', '4', '1']);
  });

  it.each([
    ['mine', 'requesterId', 'Own request'],
    ['assigned', 'assignedAgentId', 'Assigned request'],
    ['dashboard', 'assignedAgentId', 'Assigned request'],
  ])('limits %s to the requested scope even with a combined API page', (supportView, filter, expected) => {
    const content = [
      { id: 'one', subject: 'Own request', requester: {id: 'me'} },
      { id: 'two', subject: 'Assigned request', requester: {id: 'other'}, assignedAgent: {id: 'me'} },
      { id: 'three', subject: 'Unrelated request', requester: {id: 'other'} },
    ];
    const getRequests = vi.fn(() => of({data: {content, totalPages: 1, totalElements: 3}}));
    const getStats = vi.fn();
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(),
      {provide: ActivatedRoute, useValue: {snapshot: {data: {title: 'IT Support', supportView}}}},
      {provide: ItSupportService, useValue: {getRequests, getStats}},
      {provide: PermissionStore, useValue: {
        effective: () => ({userId: 'me'}),
        supportLinks: () => [{path: supportView, label: supportView}],
        canSubmitSupport: () => true,
        canViewAllSupport: () => false,
        isSupportAdmin: () => false,
        canViewSupportRequest: (owner: string, agent?: string) => owner === 'me' || agent === 'me',
      }},
    ]});
    const fixture = TestBed.createComponent(WorkspaceListComponent);
    fixture.componentInstance.ngOnInit();
    expect(getRequests).toHaveBeenCalledWith(expect.objectContaining({[filter]: 'me'}));
    expect(getStats).not.toHaveBeenCalled();
    expect(fixture.componentInstance.rows().map(row => row.subject)).toEqual([expected]);
    expect(fixture.componentInstance.totalElements()).toBe(1);
  });

  it('shows ticket details returned by ticket key lookup', () => {
    const getTicketByKey = vi.fn(() => of({data: {
      id: 'ticket-1', ticketKey: 'PROJ-101', title: 'Login issue', status: 'OPEN',
      priority: 'HIGH', assignee: {id: 'agent-1', fullName: 'Agent One', email: 'agent@example.com'},
    }}));
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(),
      {provide: ActivatedRoute, useValue: {snapshot: {data: {title: 'Tickets', supportView: ''}}}},
      {provide: TicketService, useValue: {
        getTickets: vi.fn(() => of({data: {content: [], totalPages: 1, totalElements: 0}})),
        getTicketByKey,
      }},
      {provide: PermissionStore, useValue: {
        effective: () => ({userId: 'user-1'}),
        supportLinks: () => [],
        activeProject: () => null,
        hasProjectPermission: () => true,
        hasAnyProjectPermission: () => false,
      }},
    ]});
    const fixture = TestBed.createComponent(WorkspaceListComponent);
    fixture.componentInstance.ticketKeySearch = 'proj-101';
    fixture.componentInstance.searchByTicketKey();
    fixture.detectChanges();

    expect(getTicketByKey).toHaveBeenCalledWith('PROJ-101');
    expect(fixture.nativeElement.querySelector('.ticket-key-result')?.textContent).toContain('PROJ-101');
    expect(fixture.nativeElement.querySelector('.ticket-key-result')?.textContent).toContain('Login issue');
    expect(fixture.nativeElement.querySelector('.ticket-key-result')?.textContent).toContain('Agent One');
  });

  it('shows the not-found message for a missing ticket key', () => {
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(),
      {provide: ActivatedRoute, useValue: {snapshot: {data: {title: 'Tickets', supportView: ''}}}},
      {provide: TicketService, useValue: {
        getTickets: vi.fn(() => of({data: {content: [], totalPages: 1, totalElements: 0}})),
        getTicketByKey: vi.fn(() => throwError(() => ({status: 404}))),
      }},
      {provide: PermissionStore, useValue: {
        effective: () => ({userId: 'user-1'}),
        supportLinks: () => [],
        activeProject: () => null,
        hasProjectPermission: () => true,
        hasAnyProjectPermission: () => false,
      }},
    ]});
    const fixture = TestBed.createComponent(WorkspaceListComponent);
    fixture.componentInstance.ticketKeySearch = 'INVALID-404';
    fixture.componentInstance.searchByTicketKey();
    fixture.detectChanges();

    expect(fixture.nativeElement.querySelector('.key-search-error')?.textContent).toContain('No ticket found with this key.');
  });

  it('shows all organization requests in IT Support Requests for an authorized Organization Admin', () => {
    const content = [
      { id: 'one', subject: 'Admin request', requester: {id: 'admin'} },
      { id: 'two', subject: 'Employee request', requester: {id: 'employee'} },
    ];
    const getRequests = vi.fn(() => of({data: {content, totalPages: 1, totalElements: 2}}));
    TestBed.configureTestingModule({providers: [
      provideRouter([]), provideHttpClient(),
      {provide: ActivatedRoute, useValue: {snapshot: {data: {title: 'IT Support', supportView: 'mine'}}}},
      {provide: ItSupportService, useValue: {getRequests, getStats: vi.fn()}},
      {provide: PermissionStore, useValue: {
        effective: () => ({userId: 'admin', organizationRole: 'ORG_ADMIN'}),
        supportLinks: () => [{path: 'mine', label: 'IT Support Requests'}],
        canSubmitSupport: () => true,
        canViewAllSupport: () => true,
        isSupportAdmin: () => false,
        canViewSupportRequest: () => true,
      }},
    ]});
    const fixture = TestBed.createComponent(WorkspaceListComponent);
    fixture.componentInstance.ngOnInit();
    expect(getRequests).toHaveBeenCalledWith(expect.not.objectContaining({requesterId: expect.anything()}));
    expect(fixture.componentInstance.rows().map(row => row.subject)).toEqual(['Admin request', 'Employee request']);
    expect(fixture.componentInstance.totalElements()).toBe(2);
  });
});
