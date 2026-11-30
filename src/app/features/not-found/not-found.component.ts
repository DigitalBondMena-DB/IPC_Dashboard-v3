import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CommonModule, Location } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { ArrowLeft, FileQuestionMark, House, LogIn, LucideAngularModule } from 'lucide-angular';
import { AuthService } from '@/core/services/auth.service';
import { MainLayoutComponent } from '@/core/layout/main-layout/main-layout.component';
import { SurveyLayoutComponent } from '@/core/layout/survey-layout/survey-layout.component';
import { ReportsLayoutComponent } from '@/features/reports/layout/reports-layout.component';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [CommonModule, RouterLink, LucideAngularModule],
  templateUrl: './not-found.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'block w-full',
  },
})
export class NotFoundComponent {
  private readonly authService = inject(AuthService);
  private readonly router = inject(Router);
  private readonly location = inject(Location);

  private readonly mainLayout = inject(MainLayoutComponent, { optional: true });
  private readonly surveyLayout = inject(SurveyLayoutComponent, { optional: true });
  private readonly reportsLayout = inject(ReportsLayoutComponent, { optional: true });

  readonly notFoundIcon = FileQuestionMark;
  readonly arrowLeftIcon = ArrowLeft;
  readonly homeIcon = House;
  readonly loginIcon = LogIn;

  readonly isAuthenticated = this.authService.isAuthenticated;
  readonly isStandalone = !(this.mainLayout || this.surveyLayout || this.reportsLayout);

  readonly homeRoute = computed(() => (this.isAuthenticated() ? '/dashboard' : '/login'));
  readonly homeLabel = computed(() =>
    this.isAuthenticated() ? 'Back to Dashboard' : 'Go to Login',
  );

  goBack(): void {
    if (window.history.length > 1) {
      this.location.back();
    } else {
      this.router.navigate([this.homeRoute()]);
    }
  }
}
