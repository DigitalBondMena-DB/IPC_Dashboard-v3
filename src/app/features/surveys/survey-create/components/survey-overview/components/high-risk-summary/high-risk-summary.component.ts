import { Component, input } from '@angular/core';

import { LucideAngularModule, TriangleAlert } from 'lucide-angular';
import { HighRiskSummary } from '@/features/surveys/models/survey-overview.interface';

@Component({
  selector: 'app-high-risk-summary',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './high-risk-summary.component.html',
})
export class HighRiskSummaryComponent {
  readonly summary = input.required<HighRiskSummary>();

  readonly alertIcon = TriangleAlert;
}
