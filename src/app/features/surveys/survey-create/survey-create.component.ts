import { Component, DestroyRef, inject, signal, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterOutlet, Router, ActivatedRoute, NavigationEnd } from '@angular/router';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { filter } from 'rxjs';
import { SurveyStepsComponent } from './components/survey-steps/survey-steps.component';
import { LucideAngularModule, ChevronLeft, Check } from 'lucide-angular';
import { BPageHeaderComponent } from '@/shared/components/b-page-header/b-page-header.component';
import { SurveyService } from '../services/survey.service';
import { SurveyWizardDataService } from '../services/survey-wizard-data.service';
import { MessageService } from 'primeng/api';

@Component({
  selector: 'app-survey-create',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    SurveyStepsComponent,
    LucideAngularModule,
    BPageHeaderComponent,
  ],
  template: `
    <div class="h-full flex flex-col">
      <div class="bg-white">
        <app-b-page-header
          [title]="isPreview() ? 'Preview Survey' : 'Manage Survey'"
          [createButtonLabel]="isPublishing() ? 'Publishing...' : 'Publish'"
          [createButtonIcon]="checkIcon"
          (createClick)="publishSurvey()"
          [showCreateButton]="!isPreview() && currentStep() === 4"
        />
      </div>

      <div class="bg-[#F5F7FA] mt-9 flex-1 flex flex-col overflow-hidden border border-gray-100">
        <app-survey-steps
          [currentStep]="currentStep()"
          [syncStatus]="wizardData.syncStatus()"
          [isRefreshing]="wizardData.isRefreshing()"
          [disabled]="isFlushingStep() || isPublishing()"
          [isPreview]="isPreview()"
          (stepClick)="navigateToStep($event)"
        />

        <div class="flex-1 overflow-y-auto px-4 pb-8 custom-scrollbar">
          <router-outlet />
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        height: 100%;
      }
    `,
  ],
})
export class SurveyCreateComponent implements OnInit {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly surveyService = inject(SurveyService);
  private readonly messageService = inject(MessageService);
  readonly wizardData = inject(SurveyWizardDataService);

  readonly chevronLeftIcon = ChevronLeft;
  readonly checkIcon = Check;

  id = signal<string | null>(this.route.snapshot.paramMap.get('id'));
  readonly isPreview = signal<boolean>(!!this.route.snapshot.data['isPreview']);
  surveyData = this.wizardData.surveyData;

  currentStep = signal(0);
  isFlushingStep = signal(false);
  isPublishing = signal(false);

  constructor() {
    this.wizardData.setPreviewMode(this.isPreview());
    this.wizardData.setActiveSurveyId(this.id());

    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const nextId = params.get('id');
      this.id.set(nextId);
      this.wizardData.setActiveSurveyId(nextId);
    });

    this.destroyRef.onDestroy(() => {
      queueMicrotask(() => {
        const url = this.router.url;
        if (
          !url.includes('/survey/create') &&
          !url.includes('/survey/edit') &&
          !url.includes('/survey/preview')
        ) {
          this.wizardData.resetSession();
        }
      });
    });
  }

  ngOnInit(): void {
    this.checkRoute();
    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.checkRoute();
      });
  }

  checkRoute(): void {
    const url = this.router.url;
    if (url.includes('setup')) {
      this.currentStep.set(0);
    } else if (url.includes('preliminary-questions')) {
      this.currentStep.set(1);
    } else if (url.includes('structure')) {
      this.currentStep.set(2);
    } else if (url.includes('conditional-logic')) {
      this.currentStep.set(3);
    } else if (url.includes('overview')) {
      this.currentStep.set(4);
    }
  }

  async navigateToStep(index: number): Promise<void> {
    if (!this.isPreview() && index > this.currentStep()) return;
    if (this.isFlushingStep()) return;

    const surveyId = this.id();
    const routes = [
      'setup',
      'preliminary-questions',
      'structure',
      'conditional-logic',
      'overview',
    ];
    const targetRoute = routes[index];

    if (this.isPreview() && surveyId) {
      await this.router.navigate(['/survey', 'preview', surveyId, targetRoute]);
      return;
    }

    this.isFlushingStep.set(true);
    try {
      const canLeave = await this.wizardData.flushPendingChanges();
      if (!canLeave) return;

      if (surveyId) {
        await this.router.navigate(['/survey', 'edit', surveyId, targetRoute]);
      } else {
        await this.router.navigate(['/survey', 'create', targetRoute]);
      }
    } finally {
      this.isFlushingStep.set(false);
    }
  }

  goBack() {
    this.router.navigate(['/survey']);
  }

  async publishSurvey() {
    const surveyId = this.id();
    if (this.isPublishing() || !surveyId) return;

    this.isPublishing.set(true);
    const canLeave = await this.wizardData.flushPendingChanges();
    if (!canLeave) {
      this.isPublishing.set(false);
      return;
    }

    if (!this.wizardData.isActive()) {
      this.wizardData.beginSave();
      this.surveyService.toggleSurvey(surveyId).subscribe({
        next: (res) => {
          this.wizardData.patchSurveyFields({ is_active: true });
          this.wizardData.endSave(true);
          this.isPublishing.set(false);
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: res?.message || 'Survey published successfully',
          });
          this.router.navigate(['/survey']);
        },
        error: (err: { error?: { message?: string } }) => {
          this.wizardData.endSave(false);
          this.isPublishing.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: err?.error?.message || 'Failed to publish survey',
          });
        },
      });
    } else {
      this.isPublishing.set(false);
      this.router.navigate(['/survey']);
    }
  }
}
