import { Injectable, Signal } from '@angular/core';
import { HttpService, QueryParamsType } from '@/core/services/http.service';
import { HttpResourceRef } from '@angular/common/http';
import { ReportOverviewResponse } from '../models/reports.model';
import { TableRow } from '@shared/components/b-data-table/b-data-table.component';

@Injectable({
  providedIn: 'root',
})
export class ReportsService extends HttpService {
  getOverview(params?: Signal<QueryParamsType>): HttpResourceRef<ReportOverviewResponse | undefined> {
    return this.get<ReportOverviewResponse>('reports/overview', params);
  }

  getOverviewDetails(
    params?: Signal<QueryParamsType>,
  ): HttpResourceRef<{
    data: TableRow[] | { recent_submissions?: TableRow[] };
    total: number;
  } | undefined> {
    return this.get<{
      data: TableRow[] | { recent_submissions?: TableRow[] };
      total: number;
    }>('reports/overview-details', params);
  }
}
