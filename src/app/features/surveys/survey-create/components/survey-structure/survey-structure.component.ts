import { Component, inject, OnInit } from '@angular/core';

import { RouterModule, Router } from '@angular/router';
import { SurveyStructureStateService } from './survey-structure.state';

@Component({
  selector: 'app-survey-structure',
  standalone: true,
  imports: [RouterModule],
  template: `
    <router-outlet />
  `,
  providers: [SurveyStructureStateService]
})
export class SurveyStructureComponent implements OnInit {
  private readonly state = inject(SurveyStructureStateService);
  private readonly router = inject(Router);

  ngOnInit() {
    if (!this.state.surveyId()) {
      this.router.navigate(['/survey/create/setup']);
    }
  }
}
