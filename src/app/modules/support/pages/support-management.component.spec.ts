import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { AccessControlService } from '../../../core/services/access-control.service';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { UserService } from '../../user/services/user.service';
import { ItSupportService } from '../services/it-support.service';
import { SupportManagementComponent } from './support-management.component';

describe('SupportManagementComponent', () => {
  it('links each agent view action to that agent detail page', () => {
    const agent = {
      id: 'agent-42',
      fullName: 'Alex Agent',
      email: 'alex@example.test',
      jobTitle: 'Support specialist',
      departmentId: null,
      departmentName: null,
      orgRole: 'IT_SUPPORT_AGENT' as const,
      status: 'ACTIVE' as const,
      lastLoginAt: null,
    };
    TestBed.configureTestingModule({
      imports: [SupportManagementComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { data: { supportView: 'agents' } } } },
        { provide: PermissionStore, useValue: {
          supportLinks: () => [{ path: 'agents', label: 'Manage Agents' }],
          isSupportAdmin: () => true,
          organizationPermissions: () => [],
        } },
        { provide: UserService, useValue: {
          getUsers: vi.fn(() => of({ data: { content: [agent], totalPages: 1, totalElements: 1 } })),
        } },
        { provide: ItSupportService, useValue: {
          getStats: vi.fn(() => of({ data: { totalRequests: 0, resolvedRequests: 0, closedRequests: 0 } })),
        } },
        { provide: AccessControlService, useValue: { assignOrgRole: vi.fn() } },
      ],
    });

    const fixture = TestBed.createComponent(SupportManagementComponent);
    fixture.detectChanges();

    const viewLink = fixture.nativeElement.querySelector('.agent-view') as HTMLAnchorElement;
    expect(viewLink.getAttribute('href')).toBe('/it-support/agents/agent-42');
    expect(viewLink.getAttribute('title')).toBe('View Agent Details');
    expect(viewLink.getAttribute('aria-label')).toBe('View Agent Details for Alex Agent');
    expect(viewLink.querySelector('svg')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('.agent-row')?.textContent).toContain('alex@example.test');
  });
});
