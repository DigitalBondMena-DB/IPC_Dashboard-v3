import { Component, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { LucideAngularModule, Check, Loader2, AlertCircle } from 'lucide-angular';
import { WizardSyncStatus } from '../../../services/survey-wizard-data.service';

@Component({
  selector: 'app-survey-steps',
  standalone: true,
  imports: [CommonModule, LucideAngularModule],
  template: `
    <div class="flex items-center justify-between gap-4 w-full pb-2 mx-auto px-4">
      <div class="flex items-center justify-between flex-1 overflow-x-auto custom-scrollbar">
        @for (step of steps; track step.id; let i = $index) {
          <div
            class="flex items-center flex-1 last:flex-none group"
            [class.cursor-pointer]="isStepClickable(i)"
            [class.cursor-not-allowed]="!isStepClickable(i)"
            [attr.tabindex]="isStepClickable(i) ? 0 : -1"
            role="button"
            [attr.aria-disabled]="!isStepClickable(i)"
            (click)="onStepClick(i)"
            (keydown.enter)="onStepClick(i)"
          >
            <div class="flex items-center gap-1.25">
              <div
                class="flex items-center justify-center text-sm w-6 h-6 rounded-full border transition-colors duration-200"
                [class.bg-primary-500]="i <= currentStep()"
                [class.border-primary-500]="i <= currentStep()"
                [class.text-white]="i <= currentStep()"
                [class.bg-white]="i > currentStep()"
                [class.border-gray-300]="i > currentStep()"
                [class.border-primary-300]="i > currentStep() && canNavigateAll()"
                [class.text-gray-400]="i > currentStep() && !canNavigateAll()"
                [class.text-primary-500]="i > currentStep() && canNavigateAll()"
              >
                @if (i < currentStep()) {
                  <lucide-angular [img]="checkIcon" [size]="14" />
                } @else {
                  <span class="text-xs font-semibold">{{ step.id }}</span>
                }
              </div>
              <span
                class="whitespace-nowrap font-medium transition-colors text-sm"
                [class.text-primary-500]="i === currentStep()"
                [class.text-blue-500]="i < currentStep()"
                [class.text-gray-600]="i > currentStep() && canNavigateAll()"
                [class.group-hover:text-primary-500]="isStepClickable(i) && i !== currentStep()"
                [class.text-gray-400]="i > currentStep() && !canNavigateAll()"
              >
                {{ step.label }}
              </span>
            </div>

            @if (!$last) {
              <div
                class="flex-1 mx-4 h-px border-t border-dashed border-gray-300 w-[5px]"
                [class.border-primary-500]="i < currentStep()"
                [class.border-solid]="i < currentStep()"
              ></div>
            }
          </div>
        }
      </div>

      @if (syncStatus() !== 'idle' || isRefreshing()) {
        <div class="shrink-0 flex items-center" aria-live="polite">
          @if (syncStatus() === 'saving') {
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-600 border border-blue-100"
            >
              <lucide-angular [img]="loaderIcon" [size]="12" class="animate-spin" />
              Saving...
            </span>
          } @else if (isRefreshing()) {
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-gray-100 text-gray-600 border border-gray-200"
            >
              <lucide-angular [img]="loaderIcon" [size]="12" class="animate-spin" />
              Refreshing...
            </span>
          } @else if (syncStatus() === 'saved') {
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-green-50 text-green-600 border border-green-100"
            >
              <lucide-angular [img]="checkIcon" [size]="12" />
              Saved
            </span>
          } @else if (syncStatus() === 'error') {
            <span
              class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-red-50 text-red-600 border border-red-100"
            >
              <lucide-angular [img]="alertIcon" [size]="12" />
              Sync failed
            </span>
          }
        </div>
      }
    </div>
  `,
  styles: [
    `
      :host {
        display: block;
        width: 100%;
      }
    `,
  ],
})
export class SurveyStepsComponent {
  readonly checkIcon = Check;
  readonly loaderIcon = Loader2;
  readonly alertIcon = AlertCircle;

  currentStep = input<number>(0);
  canNavigateAll = input<boolean>(false);
  syncStatus = input<WizardSyncStatus>('idle');
  isRefreshing = input<boolean>(false);
  disabled = input<boolean>(false);
  stepClick = output<number>();

  steps = [
    { id: 1, label: 'Survey Setup' },
    { id: 2, label: 'Preliminary Questions' },
    { id: 3, label: 'Structure & Graded Questions' },
    { id: 4, label: 'Conditional Logic' },
    { id: 5, label: 'Review & Publish' },
  ];

  isStepClickable(index: number): boolean {
    if (this.disabled()) return false;
    return this.canNavigateAll() || index <= this.currentStep();
  }

  onStepClick(index: number) {
    if (this.isStepClickable(index)) {
      this.stepClick.emit(index);
    }
  }
}
