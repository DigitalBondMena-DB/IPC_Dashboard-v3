import { Component, inject, signal, computed, effect } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { BFormBuilderComponent } from '@/shared/components/b-form-builder/b-form-builder.component';
import { SurveyService } from '../../../services/survey.service';
import { IFormField } from '@/shared/models/form-field.model';
import { Validators } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { LucideAngularModule, Settings } from 'lucide-angular';
import { BaseIdComponent } from '@shared/base/base-id-component';
import { getCommonRelationalFields } from '@shared/config/common-fields.config';
import { FormCascadeUtil } from '@shared/utils/form-cascade.util';
import { SurveyWizardDataService } from '../../../services/survey-wizard-data.service';

@Component({
  selector: 'app-survey-setup',
  standalone: true,
  imports: [CommonModule, BFormBuilderComponent, LucideAngularModule],
  template: `
    <div class="mt-6 bg-white py-6 px-4 border border-[#E1E7EF] rounded-xl">
      <div class="flex items-center gap-3 mb-6">
        <div class="p-2 bg-blue-50 rounded-lg">
          <lucide-angular [img]="settingsIcon" [size]="20" class="text-blue-500" />
        </div>
        <div>
          <h2 class="text-lg font-bold text-black-400">Survey Setup</h2>
          <p class="text-sm text-gray-500">Set up basic survey parameters</p>
        </div>
      </div>

      @if (isLoading()) {
        <div
          class="grid grid-cols-1 lg:grid-cols-2 gap-x-8 gap-y-6 items-center animate-pulse"
          aria-busy="true"
          aria-label="Loading survey setup"
        >
          @for (field of fields(); track field.key) {
            <div [class]="field.colSpan || 'col-span-1'" class="space-y-2">
              <div class="h-4 w-28 bg-gray-200 rounded"></div>
              <div class="h-11 w-full bg-gray-100 rounded-xl border border-gray-200"></div>
            </div>
          }
          <div
            class="flex gap-4"
            [class]="
              fields().length % 2 === 0
                ? 'col-span-full justify-center mt-10'
                : 'col-span-1 justify-end'
            "
          >
            <div class="h-12 w-32 bg-gray-100 rounded-xl border border-gray-200"></div>
            <div class="h-12 w-32 bg-gray-200 rounded-xl"></div>
          </div>
        </div>
      } @else if (loadError()) {
        <div class="flex flex-col items-center justify-center py-14 text-center">
          <div class="bg-red-50 text-red-700 p-6 rounded-xl border border-red-100 max-w-md">
            <h3 class="font-bold mb-2">Failed to load survey setup</h3>
            <p class="text-sm mb-4">{{ loadError() }}</p>
            <button
              type="button"
              (click)="retryLoad()"
              class="px-4 py-2 bg-white text-red-600 border border-red-200 rounded-lg shadow-sm text-sm font-medium hover:bg-red-50 transition-colors"
            >
              Try Again
            </button>
          </div>
        </div>
      } @else {
        <app-b-form-builder
          [fields]="fields()"
          [initialData]="formValues()"
          [loading]="isSubmitting()"
          [hideActions]="isPreview()"
          submitLabel="Save"
          cancelLabel="Cancel"
          (formSubmit)="onSubmit($event)"
          (formCancel)="onCancel()"
          (searched)="onDropdownSearch($event)"
          (scrollPagination)="onDropdownScroll($event)"
          (valueChange)="onValueChange($event)"
        />
        @if (isPreview()) {
          <div class="flex items-center justify-end pt-8 border-t border-gray-100 mt-8">
            <button
              type="button"
              (click)="goToNextStep()"
              class="flex items-center gap-2 px-14 py-3 rounded-lg bg-primary-500 text-white hover:bg-blue-600 text-sm transition-colors font-medium"
            >
              Next Step
            </button>
          </div>
        }
      }
    </div>
  `,
})
export class SurveySetupComponent extends BaseIdComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly surveyService = inject(SurveyService);
  private readonly messageService = inject(MessageService);
  private readonly wizardData = inject(SurveyWizardDataService);

  readonly settingsIcon = Settings;
  readonly isPreview = this.wizardData.isPreviewMode;

  id = signal<string | null>(this.route.parent?.snapshot.paramMap.get('id') || null);
  private readonly initialSurveyData = signal<Record<string, unknown> | null>(null);
  private lastHydratedVersion = -1;

  readonly isLoading = computed(() => (this.id() ? this.wizardData.isInitialLoading() : false));
  readonly loadError = computed(() => (this.id() ? this.wizardData.loadError() : null));

  rawFields: IFormField[] = [
    {
      key: 'title',
      label: 'Survey Title',
      type: 'text',
      placeholder: 'Survey Title',
      validators: [Validators.required],
      colSpan: 'col-span-1',
    },
    ...getCommonRelationalFields(),
    {
      key: 'deadline_hours',
      label: 'Deadline (Hours)',
      type: 'number',
      placeholder: '168',
      validators: [Validators.min(1)],
      colSpan: 'col-span-1',
    },
    {
      key: 'weighting_type',
      label: 'Calculation Method',
      type: 'select',
      placeholder: 'Select Method',
      options: [
        { label: 'Weighted', value: 'manual' },
        { label: 'Non-Weighted', value: 'question_count' },
        { label: 'Non-graded', value: 'non_graded' },
      ],
      validators: [Validators.required],
      colSpan: 'col-span-1',
      sendAs: 'single',
    },
  ];

  constructor() {
    super();
    this.initDependencies(this.rawFields);

    if (this.id()) {
      this.wizardData.setActiveSurveyId(this.id());
    }

    // Sync initial survey data to formValues signal when fetched or reloaded
    effect(() => {
      const data = this.wizardData.surveyData();
      const loadVersion = this.wizardData.serverLoadVersion();
      if (data && this.id() && this.lastHydratedVersion !== loadVersion) {
        this.lastHydratedVersion = loadVersion;
        const transformed = this.transformResponse(data);
        this.formValues.set(transformed);
        this.initialSurveyData.set(transformed);
      }
    });
  }

  retryLoad(): void {
    this.wizardData.retryLoad();
  }

  // Transform API response to match form keys and "Select All" logic
  transformResponse(data: Record<string, unknown>): Record<string, unknown> {
    if (!data) return {};
    const transformed = FormCascadeUtil.transformResponse(data, this.rawFields);

    // Additional custom survey mappings
    const categories = data['categories'] as { id: unknown }[] | undefined;
    if (categories) {
      transformed['category_ids'] = categories.map((c) => c.id);
    } else if (!transformed['category_ids']) {
      transformed['category_ids'] = [];
    }
    transformed['weighting_type'] = data['weighting_type'] || 'manual';
    transformed['deadline_hours'] = data['deadline_hours']?.toString() || '';

    return transformed;
  }

  fields = computed(() => {
    const augmented = this.getAugmentedFields(this.rawFields, !!this.id());
    if (!this.isPreview()) {
      return augmented;
    }
    return augmented.map((field) => ({ ...field, disabled: true }));
  });

  override onValueChange(event: { key: string; value: unknown }) {
    super.onValueChange(event, this.rawFields);
  }

  onSubmit(data: Record<string, unknown>) {
    if (this.isPreview()) return;
    if (this.id() && !this.hasFormChanges(data)) {
      this.router.navigate(['/survey/edit', this.id(), 'preliminary-questions']);
      return;
    }

    this.isSubmitting.set(true);
    this.wizardData.beginSave();
    const payload = this.buildPayload(data);

    const obs = this.id()
      ? this.surveyService.updateSurvey(this.id()!, payload)
      : this.surveyService.createSurvey(payload);

    obs.subscribe({
      next: (res) => {
        const resData = (res['data'] as Record<string, unknown> | undefined) || {};
        const newId = String(resData['id'] || this.id() || '');
        const mergedFields: Record<string, unknown> = {
          ...data,
          ...payload,
          ...resData,
          id: newId,
        };

        if (this.id()) {
          this.wizardData.patchSurveyFields(mergedFields);
          const transformed = this.transformResponse(mergedFields);
          this.formValues.set(transformed);
          this.initialSurveyData.set(transformed);
        } else {
          this.wizardData.seedSurvey(newId, mergedFields);
        }

        this.wizardData.endSave(true);
        this.messageService.add({ severity: 'success', summary: 'Success', detail: res.message });
        this.router.navigate(['/survey/edit', newId, 'preliminary-questions']);
        this.isSubmitting.set(false);
      },
      error: (err: { error?: { message?: string } }) => {
        this.wizardData.endSave(false);
        this.isSubmitting.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err.error?.message || 'Failed to save',
        });
      },
    });
  }

  private buildPayload(data: Record<string, unknown>): Record<string, unknown> {
    const payload = FormCascadeUtil.preparePayload(data, this.rawFields);

    // Custom survey deadline handling
    const rawDeadline = payload['deadline_hours'];
    const deadlineHours = rawDeadline ? parseInt(String(rawDeadline), 10) : 0;
    if (deadlineHours > 0) {
      payload['deadline_hours'] = deadlineHours;
    } else {
      delete payload['deadline_hours'];
    }

    return payload;
  }

  private hasFormChanges(submittedData: Record<string, unknown>): boolean {
    const initial = this.initialSurveyData();
    if (!initial) return true;

    const initialSubset: Record<string, unknown> = {};
    for (const key of Object.keys(submittedData)) {
      initialSubset[key] = initial[key];
    }

    const initialPayload = this.buildPayload(initialSubset);
    const currentPayload = this.buildPayload(submittedData);

    return !this.arePayloadsEqual(initialPayload, currentPayload);
  }

  private arePayloadsEqual(a: Record<string, unknown>, b: Record<string, unknown>): boolean {
    const keysA = Object.keys(a);
    const keysB = Object.keys(b);
    if (keysA.length !== keysB.length) return false;

    return keysA.every((key) => {
      if (!Object.prototype.hasOwnProperty.call(b, key)) return false;
      const valA = a[key];
      const valB = b[key];

      if (Array.isArray(valA) && Array.isArray(valB)) {
        if (valA.length !== valB.length) return false;
        const sortedA = [...valA].sort();
        const sortedB = [...valB].sort();
        return sortedA.every((item, index) => item === sortedB[index]);
      }

      return valA === valB;
    });
  }

  goToNextStep() {
    if (this.id()) {
      this.router.navigate(['/survey/preview', this.id(), 'preliminary-questions']);
    }
  }

  onCancel() {
    this.router.navigate(['/survey']);
  }
}
