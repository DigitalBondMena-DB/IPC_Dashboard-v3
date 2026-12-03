import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';

import { LucideAngularModule, Pencil, Trash2 } from 'lucide-angular';
import { PreliminaryQuestion } from '../../preliminary-questions.state';

@Component({
  selector: 'app-preliminary-questions-confirm',
  standalone: true,
  imports: [LucideAngularModule],
  templateUrl: './preliminary-questions-confirm.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PreliminaryQuestionsConfirmComponent {
  readonly questions = input.required<PreliminaryQuestion[]>();

  readonly editClick = output<number>();
  readonly removeClick = output<number>();

  readonly trashIcon = Trash2;
  readonly editIcon = Pencil;
}
