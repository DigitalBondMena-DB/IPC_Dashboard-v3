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

      <app-b-form-builder
        [fields]="fields()"
        [initialData]="formValues()"
        [loading]="isSubmitting()"
        submitLabel="Save"
        cancelLabel="Cancel"
        (formSubmit)="onSubmit($event)"
        (formCancel)="onCancel()"
        (searched)="onDropdownSearch($event)"
        (scrollPagination)="onDropdownScroll($event)"
        (valueChange)="onValueChange($event)"
      />
    </div>
  `,
})
export class SurveySetupComponent extends BaseIdComponent {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly surveyService = inject(SurveyService);
  private readonly messageService = inject(MessageService);

  readonly settingsIcon = Settings;

  id = signal<string | null>(this.route.parent?.snapshot.paramMap.get('id') || null);

  // Resource for loading existing survey data
  surveyResource = this.id() ? this.surveyService.getSurveyById(this.id()!) : null;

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

    // Sync initial survey data to formValues signal
    effect(() => {
      const data = this.surveyResource?.value();
      if (data) {
        this.formValues.set(this.transformResponse(data));
      }
    });
  }

  // Transform API response to match form keys and "Select All" logic
  transformResponse(data: Record<string, unknown>): Record<string, unknown> {
    if (!data) return {};
    const transformed = FormCascadeUtil.transformResponse(data, this.rawFields);

    // Additional custom survey mappings
    const categories = data['categories'] as { id: unknown }[] | undefined;
    transformed['category_ids'] = categories?.map((c) => c.id) || [];
    transformed['weighting_type'] = data['weighting_type'] || 'manual';
    transformed['deadline_hours'] = data['deadline_hours']?.toString() || '';

    return transformed;
  }

  fields = computed(() => this.getAugmentedFields(this.rawFields, !!this.id()));

  override onValueChange(event: { key: string; value: unknown }) {
    super.onValueChange(event, this.rawFields);
  }

  onSubmit(data: Record<string, unknown>) {
    this.isSubmitting.set(true);
    const payload = FormCascadeUtil.preparePayload(data, this.rawFields);

    // Custom survey deadline handling
    const rawDeadline = payload['deadline_hours'];
    const deadlineHours = rawDeadline ? parseInt(String(rawDeadline), 10) : 0;
    if (deadlineHours > 0) {
      payload['deadline_hours'] = deadlineHours;
    } else {
      delete payload['deadline_hours'];
    }

    const obs = this.id()
      ? this.surveyService.updateSurvey(this.id()!, payload)
      : this.surveyService.createSurvey(payload);

    obs.subscribe({
      next: (res) => {
        this.messageService.add({ severity: 'success', summary: 'Success', detail: res.message });
        const newId = (res['data'] as { id?: string | number } | undefined)?.id || this.id();
        this.router.navigate(['/survey/edit', newId, 'preliminary-questions']);
        this.isSubmitting.set(false);
      },
      error: (err: { error?: { message?: string } }) => {
        this.isSubmitting.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err.error?.message || 'Failed to save',
        });
      },
    });
  }

  onCancel() {
    this.router.navigate(['/survey']);
  }
}
