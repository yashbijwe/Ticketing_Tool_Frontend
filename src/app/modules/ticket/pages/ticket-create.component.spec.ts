import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { vi } from 'vitest';
import { OrganizationService } from '../../organization/services/organization.service';
import { ProjectMemberService } from '../../project/services/project-member.service';
import { ProjectService } from '../../project/services/project.service';
import { TicketCollaborationService } from '../services/ticket-collaboration.service';
import { TicketService } from '../services/ticket.service';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { TicketCreateComponent } from './ticket-create.component';

describe('TicketCreateComponent', () => {
  let fixture: ComponentFixture<TicketCreateComponent>;
  let grants: Set<string>;
  let createTicket: ReturnType<typeof vi.fn>;

  beforeEach(async () => {
    grants = new Set(['TICKET_CREATE']);
    createTicket = vi.fn(() => of({ data: { id: 'ticket-1' } }));
    await TestBed.configureTestingModule({
      imports: [TicketCreateComponent],
      providers: [
        provideRouter([]),
        { provide: ActivatedRoute, useValue: { snapshot: { queryParamMap: new URLSearchParams('projectId=project-1') } } },
        { provide: PermissionStore, useValue: {
          projectRoles: () => ({ 'project-1': { projectId: 'project-1' } }),
          hasProjectPermission: (_projectId: string, permission: string) => grants.has(permission),
        } },
        {
          provide: ProjectService,
          useValue: { getProjects: () => of({ data: { content: [
            { id: 'project-1', name: 'Northwind', projectKey: 'NORTH' },
            { id: 'project-unassigned', name: 'Other project', projectKey: 'OTHER' },
          ] } }) },
        },
        { provide: OrganizationService, useValue: { get: () => of({ data: { settings: { maxAttachmentMb: 10 } } }) } },
        { provide: ProjectMemberService, useValue: { getMembers: () => of({ data: [] }) } },
        { provide: TicketService, useValue: { create: createTicket, getTickets: () => of({ data: { content: [] } }) } },
        { provide: TicketCollaborationService, useValue: { uploadAttachment: () => of({ data: null }) } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(TicketCreateComponent);
    fixture.detectChanges();
  });

  function fillRequiredFields(): void {
    fixture.componentInstance.form.patchValue({ type: 'TASK', title: 'Prepare release notes' });
  }

  it('only offers projects where the user is a member and has TICKET_CREATE', () => {
    expect(fixture.componentInstance.projects().map(project => project.id)).toEqual(['project-1']);
  });

  it('creates a ticket and keeps the success message when the user cannot view ticket details', () => {
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fillRequiredFields();

    fixture.componentInstance.submit();

    expect(createTicket).toHaveBeenCalledWith(expect.objectContaining({ projectId: 'project-1', type: 'TASK' }));
    expect(fixture.componentInstance.createdTicketId()).toBe('ticket-1');
    expect(fixture.componentInstance.canViewCreatedTicket()).toBe(false);
    expect(navigate).not.toHaveBeenCalled();
  });

  it('opens the ticket list when the user also has ticket view permission', () => {
    grants.add('TICKET_VIEW');
    const router = TestBed.inject(Router);
    const navigate = vi.spyOn(router, 'navigate').mockResolvedValue(true);
    fillRequiredFields();

    fixture.componentInstance.submit();

    expect(navigate).toHaveBeenCalledWith(['/tickets']);
  });
});