import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { ApiResponse } from '../models/api.model';
import { OrganizationRole } from '../../modules/user/models/user.model';
import { EffectivePermissions, RoleMatrix } from '../models/access-control.model';
import { ProjectRole } from '../../modules/project/models/project.model';
import { apiUrl, apiParams } from './api-request';

@Injectable({providedIn:'root'}) export class AccessControlService { constructor(private http:HttpClient){} getRoles(){return this.http.get<ApiResponse<RoleMatrix>>(apiUrl('/access-control/roles'))} updateOrgRolePermissions(role:string,body:{permissions:string[]}){return this.http.put<ApiResponse<RoleMatrix>>(apiUrl(`/access-control/roles/organization/${encodeURIComponent(role)}/permissions`),body)} assignOrgRole(userId:string,body:{orgRole:OrganizationRole}){return this.http.put<ApiResponse<unknown>>(apiUrl(`/access-control/users/${encodeURIComponent(userId)}/organization-role`),body)} assignProjectRole(projectId:string,body:{userId:string;projectRole:ProjectRole}){return this.http.put<ApiResponse<unknown>>(apiUrl(`/access-control/projects/${encodeURIComponent(projectId)}/members/role`),body)} removeProjectMember(projectId:string,userId:string){return this.http.delete<ApiResponse<unknown>>(apiUrl(`/access-control/projects/${encodeURIComponent(projectId)}/members/${encodeURIComponent(userId)}`))} getEffectivePermissions(userId:string, projectId?:string){return this.http.get<ApiResponse<EffectivePermissions>>(apiUrl(`/access-control/users/${encodeURIComponent(userId)}/effective-permissions`),{params:apiParams({projectId})})} }
