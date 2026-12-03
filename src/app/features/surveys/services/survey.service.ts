import { HttpService, QueryParamsType } from '@/core/services/http.service';
import { Injectable, Signal } from '@angular/core';
import { Observable } from 'rxjs';
import { API_CONFIG } from '@/core/config/api.config';
import { HttpResourceRef } from '@angular/common/http';
import { SurveyOverviewResponse } from '../models/survey-overview.interface';
import { TableRow } from '@shared/components/b-data-table/b-data-table.component';

export interface SurveyListResponse {
  data: TableRow[];
  total: number;
  last_page?: number;
}

export interface SurveyResponse {
  id?: number | string;
  title?: string;
  name?: string;
  message?: string;
  weighting_type?: 'manual' | 'question_count' | 'non_graded';
  domains?: Record<string, unknown>[];
  preliminary_questions?: Record<string, unknown>[];
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class SurveyService extends HttpService {
  getSurveys(params: Signal<QueryParamsType>): HttpResourceRef<SurveyListResponse | undefined> {
    return this.get<SurveyListResponse>(API_CONFIG.ENDPOINTS.SURVEYS.BASE, params);
  }

  duplicateSurvey(id: string | number): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(`${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${id}/duplicate`, {});
  }

  toggleSurvey(id: string | number): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(`${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${id}/toggle`, {});
  }
  createSurvey(data: Record<string, unknown>): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(API_CONFIG.ENDPOINTS.SURVEYS.BASE, data);
  }

  updateSurvey(id: string | number, data: Record<string, unknown>): Observable<SurveyResponse> {
    return this.http.put<SurveyResponse>(
      `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${id}`,
      data,
    );
  }

  getSurveyById(
    id: string | number | Signal<string | null>,
  ): HttpResourceRef<SurveyResponse | undefined> {
    return this.get<SurveyResponse>(() => {
      const actualId = typeof id === 'function' ? id() : id;
      return actualId ? `${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${actualId}` : '';
    });
  }

  fetchSurveyById(id: string | number): Observable<SurveyResponse> {
    return this.http.get<SurveyResponse>(
      `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${id}`,
    );
  }

  getSurveyOverview(id: string | number): HttpResourceRef<SurveyOverviewResponse | undefined> {
    return this.get<SurveyOverviewResponse>(`${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${id}/overview`);
  }

  getCategories(): Observable<unknown> {
    return this.http.get<unknown>(`${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.DIVISIONS}`);
  }

  toggleDomainNa(id: string | number): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(`${API_CONFIG.ENDPOINTS.SURVEYS.DOMAINS}/${id}/toggle-na`, {});
  }

  toggleAsksDepartment(id: string | number): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(
      `${API_CONFIG.ENDPOINTS.SURVEYS.DOMAINS}/${id}/toggle-asks-department`,
      {},
    );
  }

  duplicateDomain(id: string | number): Observable<SurveyResponse> {
    return this.post<SurveyResponse>(`${API_CONFIG.ENDPOINTS.SURVEYS.DOMAINS}/${id}/duplicate`, {});
  }
}
