import { Routes } from '@angular/router';
import { ReportsLayoutComponent } from './layout/reports-layout.component';

export default [
  {
    path: '',
    component: ReportsLayoutComponent,
    children: [
      {
        path: '',
        redirectTo: 'overview',
        pathMatch: 'full',
      },
      {
        path: 'overview',
        loadComponent: () =>
          import('@features/reports/pages/overview/overview.component').then(
            (m) => m.OverviewComponent,
          ),
      },
      {
        path: 'filter-results',
        loadComponent: () =>
          import('@features/reports/pages/filter-results/filter-results.component').then(
            (m) => m.FilterResultsComponent,
          ),
      },
      {
        path: 'not-found',
        loadComponent: () =>
          import('@features/not-found/not-found.component').then((m) => m.NotFoundComponent),
      },
      {
        path: '**',
        loadComponent: () =>
          import('@features/not-found/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
] as Routes;
