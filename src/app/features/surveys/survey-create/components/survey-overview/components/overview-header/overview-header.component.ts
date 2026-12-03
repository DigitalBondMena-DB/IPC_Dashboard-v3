import { Component, input } from '@angular/core';

import { SurveyOverview } from '@/features/surveys/models/survey-overview.interface';
import { LucideAngularModule, View } from "lucide-angular";

@Component({
    selector: 'app-overview-header',
    standalone: true,
    imports: [LucideAngularModule],
    templateUrl: './overview-header.component.html',
})
export class OverviewHeaderComponent {
    readonly overview = input.required<SurveyOverview>();
    readonly viewIcon = View;
}
