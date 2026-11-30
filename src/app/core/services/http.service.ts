import { HttpClient, HttpParams, httpResource, HttpResourceRef } from '@angular/common/http';
import { inject, Injectable, Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '../config/api.config';

export type QueryParamsType =
  | HttpParams
  | Record<string, string | number | boolean | readonly (string | number | boolean)[]>;

@Injectable({
  providedIn: 'root',
})
export class HttpService {
  public http = inject(HttpClient);

  private hasFile(data: unknown): boolean {
    if (!data || typeof data !== 'object') return false;
    const record = data as Record<string, unknown>;
    for (const key in record) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        if (record[key] instanceof File || record[key] instanceof Blob) return true;
      }
    }
    return false;
  }

  private processData(data: unknown): unknown {
    if (!this.hasFile(data) || !data || typeof data !== 'object') return data;

    const formData = new FormData();
    const record = data as Record<string, unknown>;
    for (const key in record) {
      if (Object.prototype.hasOwnProperty.call(record, key)) {
        const val = record[key];
        if (Array.isArray(val)) {
          val.forEach((item, index) => {
            formData.append(`${key}[${index}]`, item as string | Blob);
          });
        } else if (val !== null && val !== undefined) {
          formData.append(key, val as string | Blob);
        }
      }
    }
    return formData;
  }

  post<T>(endpoint: string, data: unknown): Observable<T> {
    return this.http.post<T>(API_CONFIG.BASE_URL + endpoint, this.processData(data));
  }

  put<T>(endpoint: string, data: unknown): Observable<T> {
    const processed = this.processData(data);
    if (processed instanceof FormData) {
      processed.append('_method', 'PUT');
      return this.http.post<T>(API_CONFIG.BASE_URL + endpoint, processed);
    }
    return this.http.put<T>(API_CONFIG.BASE_URL + endpoint, processed);
  }
  delete<T>(endpoint: string): Observable<T> {
    return this.http.delete<T>(API_CONFIG.BASE_URL + endpoint);
  }
  get<T>(
    endpoint: string | (() => string | undefined) | undefined,
    params?: Signal<QueryParamsType>,
  ): HttpResourceRef<T | undefined> {
    return httpResource<T>(() => {
      const currentParams = params ? params() : {};
      const actualEndpoint = typeof endpoint === 'function' ? endpoint() : endpoint;

      if (!actualEndpoint) return undefined;

      return {
        url: API_CONFIG.BASE_URL + actualEndpoint,
        method: 'GET',
        params: currentParams,
      };
    });
  }
}
