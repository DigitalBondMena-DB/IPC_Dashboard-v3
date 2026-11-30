import { API_CONFIG } from '@/core/config/api.config';
import { HttpService, QueryParamsType } from '@/core/services/http.service';
import { HttpResourceRef } from '@angular/common/http';
import { computed, Injectable, Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { TableRow } from '@shared/components/b-data-table/b-data-table.component';

export interface UserListResponse {
  data: TableRow[];
  total: number;
  last_page?: number;
}

export interface IUser {
  id: number;
  username: string;
  email: string;
  phone: string;
  entity_id: number;
  entity_name?: string;
  updated_at: string;
  updated_by: string;
  is_active: boolean;
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class UserManagementService extends HttpService {
  getUsers(
    endpoint: string,
    userType: string,
    params: Signal<Record<string, string | number>>,
  ): HttpResourceRef<UserListResponse | undefined> {
    const mergedParams = computed((): QueryParamsType => {
      if (userType === API_CONFIG.ENDPOINTS.USERS.TYPE.SUPER_ADMIN) {
        return { ...params(), is_super_admin: true };
      }
      return { ...params(), entity_type: userType };
    });
    return this.get<UserListResponse>(endpoint, mergedParams);
  }

  getUserById(endpoint: string, userType: string, id: string): HttpResourceRef<IUser | undefined> {
    const params = computed(() => ({
      type: userType,
    }));
    return this.get<IUser>(`${endpoint}/${id}`, params);
  }

  createUser(
    endpoint: string,
    userType: string,
    data: Record<string, unknown>,
  ): Observable<unknown> {
    return this.post<unknown>(endpoint, {
      ...data,
      type: userType,
    });
  }

  updateUser(
    endpoint: string,
    userType: string,
    id: string,
    data: Record<string, unknown>,
  ): Observable<unknown> {
    return this.put<unknown>(`${endpoint}/${id}`, {
      ...data,
      type: userType,
    });
  }

  toggleUser(endpoint: string, id: string): Observable<{ message?: string }> {
    return this.post<{ message?: string }>(`${endpoint}/${id}/toggle`, {});
  }
}
