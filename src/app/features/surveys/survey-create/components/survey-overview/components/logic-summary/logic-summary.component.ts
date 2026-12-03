import { Component, input } from '@angular/core';

import { LogicSummary } from '@/features/surveys/models/survey-overview.interface';

@Component({
    selector: 'app-logic-summary',
    standalone: true,
    imports: [],
    templateUrl: './logic-summary.component.html',
})
export class LogicSummaryComponent {
    readonly logic = input.required<LogicSummary>();
}
