import { Injectable } from '@angular/core';
import { HttpService } from '@/core/services/http.service';
import { Observable } from 'rxjs';
import { API_CONFIG } from '@/core/config/api.config';

export interface DomainPayload {
  title: string;
  weight?: number;
  order?: number;
  parent_id?: number | null;
  pricing_logic?: string;
  questions?: DomainQuestion[];
}

export interface DomainQuestion {
  id?: number;
  text: string;
  description?: string;
  hint?: string;
  type: string;
  is_scored: boolean;
  max_score?: number;
  order?: number;
  meta_data?: Record<string, unknown>;
  logic_rules?: Record<string, unknown>[];
}

@Injectable({
  providedIn: 'root',
})
export class DomainService extends HttpService {
  private getBaseUrl(surveyId: string | number): string {
    return `${API_CONFIG.ENDPOINTS.SURVEYS.DOMAINS}/${surveyId}`;
  }

  createDomain(surveyId: string | number, data: DomainPayload): Observable<unknown> {
    return this.post<unknown>(this.getBaseUrl(surveyId), data);
  }

  updateDomain(domainId: number, data: Partial<DomainPayload[]>): Observable<unknown> {
    return this.http.put<unknown>(`${API_CONFIG.BASE_URL}${this.getBaseUrl(domainId)}`, data);
  }

  deleteDomain(domainId: number): Observable<unknown> {
    return this.http.delete<unknown>(`${API_CONFIG.BASE_URL}${this.getBaseUrl(domainId)}`);
  }
}
