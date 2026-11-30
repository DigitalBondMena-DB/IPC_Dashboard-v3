import { HttpService } from '@/core/services/http.service';
import { HttpResourceRef } from '@angular/common/http';
import { Injectable, Signal, computed } from '@angular/core';
import { Observable } from 'rxjs';
import { TableRow } from '@shared/components/b-data-table/b-data-table.component';

export interface EntityListResponse {
  data: TableRow[];
  total: number;
  last_page?: number;
}

@Injectable({
  providedIn: 'root',
})
export class EntityManagementService extends HttpService {
  getEntities(
    endpoint: string | (() => string | undefined),
    entityType: string | (() => string | undefined) | undefined,
    params: Signal<Record<string, string | number>>,
    parentType?: string | (() => string | undefined) | undefined,
  ): HttpResourceRef<EntityListResponse | undefined> {
    const mergedParams = computed(() => {
      const p = { ...params() };
      const type = typeof entityType === 'function' ? entityType() : entityType;
      const pType = typeof parentType === 'function' ? parentType() : parentType;

      if (type) {
        p['type'] = type;
      }
      if (pType) {
        p['parent_type'] = pType;
      }
      return p;
    });

    return this.get<EntityListResponse>(endpoint, mergedParams);
  }

  getEntityById(
    endpoint: string | (() => string | undefined),
    entityType: string | (() => string | undefined) | undefined,
    id: string | (() => string | null | undefined),
  ): HttpResourceRef<Record<string, unknown> | undefined> {
    const params = computed(() => {
      const p: Record<string, string> = {};
      const type = typeof entityType === 'function' ? entityType() : entityType;
      if (type) {
        p['type'] = type;
      }
      return p;
    });

    const fullEndpoint = () => {
      const e = typeof endpoint === 'function' ? endpoint() : endpoint;
      const i = typeof id === 'function' ? id() : id;
      if (!e || !i) return undefined;
      return `${e}/${i}`;
    };

    return this.get<Record<string, unknown>>(fullEndpoint, params);
  }

  createEntity(
    endpoint: string,
    entityType: string | undefined,
    data: Record<string, unknown>,
  ): Observable<unknown> {
    const body = { ...data };
    if (entityType) {
      body['type'] = entityType;
    }
    return this.post<unknown>(endpoint, body);
  }

  updateEntity(
    endpoint: string,
    entityType: string | undefined,
    id: string,
    data: Record<string, unknown>,
  ): Observable<unknown> {
    const body = { ...data };
    if (entityType) {
      body['type'] = entityType;
    }
    return this.put<unknown>(`${endpoint}/${id}`, body);
  }

  toggleEntity(endpoint: string, entityType: string | undefined, id: string): Observable<unknown> {
    const body: Record<string, unknown> = {};
    if (entityType) {
      body['type'] = entityType;
    }
    return this.post<unknown>(`${endpoint}/${id}/toggle`, body);
  }
}
