import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { ActivatedRoute, provideRouter } from '@angular/router';
import { Department } from '../models/department.model';
import { Team } from '../models/team.model';
import { PermissionStore } from '../../../core/services/permission-store.service';
import { TeamsComponent } from './teams.component';

describe('Team creation members', () => {
  const department: Department = {
    id: 'department-1',
    name: 'Engineering',
    description: null,
    headUserId: null,
    headFullName: null,
    teamsCount: 0,
    membersCount: 0,
    createdAt: '',
    updatedAt: '',
  };
  const users = [
    { id: 'user-1', fullName: 'Alex Smith', email: 'alex@example.com', status: 'ACTIVE' },
    { id: 'user-2', fullName: 'Jordan Lee', email: 'jordan@example.com', status: 'ACTIVE' },
  ];

  function setup() {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: ActivatedRoute, useValue: { snapshot: {
          paramMap: { get: () => null },
          queryParamMap: { get: () => null },
        } } },
        { provide: PermissionStore, useValue: { hasOrganizationPermission: () => true } },
      ],
    });
    const fixture = TestBed.createComponent(TeamsComponent);
    const http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    http.expectOne('/api/v1/departments').flush({ data: [department] });
    http.expectOne(request => request.url === '/api/v1/users' && request.params.get('status') === 'ACTIVE')
      .flush({ data: { content: users, totalElements: users.length, totalPages: 1 } });
    http.expectOne('/api/v1/teams').flush({ data: [] });
    fixture.detectChanges();
    return { fixture, http };
  }

  function prepareTeam(component: TeamsComponent) {
    component.beginCreate();
    component.form.setValue({
      name: 'Platform',
      description: '',
      departmentId: department.id,
      leadUserId: '',
    });
    return component;
  }

  function createdTeam(): Team {
    return {
      id: 'team-1',
      name: 'Platform',
      description: '',
      departmentId: department.id,
      departmentName: department.name,
      leadUserId: null,
      leadFullName: null,
      membersCount: 0,
      members: [],
      createdAt: '',
      updatedAt: '',
    };
  }

  it('creates a team with unique selected active members', () => {
    const { fixture, http } = setup();
    const component = prepareTeam(fixture.componentInstance);

    component.toggleMember('user-1');
    component.toggleMember('user-2');
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.member-chip').length).toBe(2);
    expect(fixture.nativeElement.querySelector('.member-count')?.textContent).toContain('2 selected');
    (fixture.nativeElement.querySelector('.member-chip button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelectorAll('.member-chip').length).toBe(1);
    component.toggleMember('user-1');
    component.memberSearch.set('alex');
    fixture.detectChanges();
    expect(component.filteredMemberOptions().map(user => user.id)).toEqual(['user-1']);
    expect([...component.selectedMemberIds()].sort()).toEqual(['user-1', 'user-2']);

    component.save();
    const createRequest = http.expectOne({ method: 'POST', url: '/api/v1/teams' });
    expect([...createRequest.request.body.initialMemberIds].sort()).toEqual(['user-1', 'user-2']);
    createRequest.flush({ data: createdTeam() });
    http.expectOne('/api/v1/teams').flush({ data: [] });
    expect(component.notice()).toBe('Team created.');
    http.verify();
  });

  it('creates a team when no members are selected', () => {
    const { fixture, http } = setup();
    const component = prepareTeam(fixture.componentInstance);

    component.save();
    const createRequest = http.expectOne({ method: 'POST', url: '/api/v1/teams' });
    expect(createRequest.request.body.initialMemberIds).toEqual([]);
    createRequest.flush({ data: createdTeam() });
    http.expectOne('/api/v1/teams').flush({ data: [] });
    expect(component.notice()).toBe('Team created.');
    http.verify();
  });

  it('keeps the picker open inside, toggles it from its label, and closes it outside without losing selections', () => {
    const { fixture, http } = setup();
    const component = prepareTeam(fixture.componentInstance);
    fixture.detectChanges();

    const label = fixture.nativeElement.querySelector('#member-picker-label') as HTMLLabelElement;
    label.click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(true);

    const option = fixture.nativeElement.querySelector('.member-option') as HTMLButtonElement;
    option.click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(true);
    expect(component.selectedMemberIds()).toContain('user-1');

    const search = fixture.nativeElement.querySelector('#member-search') as HTMLInputElement;
    search.focus();
    search.value = 'alex';
    search.dispatchEvent(new Event('input', { bubbles: true }));
    search.click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(true);

    label.click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(false);
    expect(component.selectedMemberIds()).toContain('user-1');

    label.click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(true);
    (fixture.nativeElement.querySelector('textarea') as HTMLTextAreaElement).click();
    fixture.detectChanges();
    expect(component.memberPickerOpen()).toBe(false);
    expect(component.selectedMemberIds()).toContain('user-1');
    expect(fixture.nativeElement.querySelector('.actions .primary')).not.toBeNull();
    http.verify();
  });
});
