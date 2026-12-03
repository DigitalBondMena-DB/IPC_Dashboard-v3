import { Injectable, inject, signal, effect } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { SurveyService } from '../../../services/survey.service';
import { SurveyWizardDataService } from '../../../services/survey-wizard-data.service';
import { MessageService } from 'primeng/api';

export interface PreliminaryQuestion {
  id?: string; // local temporary ID
  text: string;
  type: string;
  hint?: string | null;
  description?: string | null;
  meta_data?: { options?: { label: string }[]; [key: string]: unknown };
}

@Injectable()
export class PreliminaryQuestionsStateService {
  private readonly route = inject(ActivatedRoute);
  private readonly surveyService = inject(SurveyService);
  private readonly wizardData = inject(SurveyWizardDataService);
  private readonly messageService = inject(MessageService);

  readonly surveyId = signal<string | null>(null);
  readonly questionsList = signal<PreliminaryQuestion[]>([]);
  readonly isSubmitting = signal(false);
  readonly isSyncing = signal(false);
  readonly isInitialLoading = this.wizardData.isInitialLoading;
  readonly loadError = this.wizardData.loadError;
  readonly isPreview = this.wizardData.isPreviewMode;

  private lastHydratedVersion = -1;
  private readonly lastSyncedPayload = signal<{
    preliminary_questions: Partial<PreliminaryQuestion>[];
  } | null>(null);

  constructor() {
    // Find the survey ID from parent routes
    let currentRoute: ActivatedRoute | null = this.route;
    let foundId = null;
    while (currentRoute) {
      const id = currentRoute.snapshot.paramMap.get('id');
      if (id) {
        foundId = id;
        break;
      }
      currentRoute = currentRoute.parent;
    }

    if (foundId) {
      this.surveyId.set(foundId);
      this.wizardData.setActiveSurveyId(foundId);
    }

    effect(() => {
      const data = this.wizardData.surveyData();
      const loadVersion = this.wizardData.serverLoadVersion();
      if (data && this.lastHydratedVersion !== loadVersion) {
        this.lastHydratedVersion = loadVersion;
        const rawQuestions = data.preliminary_questions || [];
        // Map data to include local IDs if missing, so we can track them
        const mappedQuestions = rawQuestions.map((q) => ({
          ...(q as unknown as PreliminaryQuestion),
          id: (q['id'] as string | undefined) || crypto.randomUUID(),
        }));
        this.questionsList.set(mappedQuestions);
        this.lastSyncedPayload.set(this.buildPayload(mappedQuestions));
      }
    });
  }

  retryLoad(): void {
    this.wizardData.retryLoad();
  }

  private buildPayload(questions: PreliminaryQuestion[]): {
    preliminary_questions: Partial<PreliminaryQuestion>[];
  } {
    return {
      preliminary_questions: questions.map((q) => {
        const rest: Partial<PreliminaryQuestion> = { ...q };
        delete rest.id;
        return rest;
      }),
    };
  }

  private deepEqual(a: unknown, b: unknown): boolean {
    if (a === b) return true;
    if (a === null || b === null || typeof a !== 'object' || typeof b !== 'object') {
      return false;
    }

    if (Array.isArray(a) || Array.isArray(b)) {
      if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
      return a.every((item, index) => this.deepEqual(item, b[index]));
    }

    const objA = a as Record<string, unknown>;
    const objB = b as Record<string, unknown>;
    const keysA = Object.keys(objA).filter((k) => objA[k] !== undefined);
    const keysB = Object.keys(objB).filter((k) => objB[k] !== undefined);
    if (keysA.length !== keysB.length) return false;

    return keysA.every(
      (key) => Object.prototype.hasOwnProperty.call(objB, key) && this.deepEqual(objA[key], objB[key]),
    );
  }

  syncWithBackend(successMessage: string) {
    if (!this.surveyId()) return;

    const payload = this.buildPayload(this.questionsList());
    this.isSyncing.set(true);
    this.wizardData.beginSave();

    this.surveyService.updateSurvey(this.surveyId()!, payload).subscribe({
      next: () => {
        this.lastSyncedPayload.set(payload);
        this.wizardData.patchPreliminaryQuestions(
          this.questionsList() as unknown as Record<string, unknown>[],
        );
        this.wizardData.endSave(true);
        this.isSyncing.set(false);
        this.messageService.add({
          severity: 'success',
          summary: 'Success',
          detail: successMessage,
        });
      },
      error: (err) => {
        this.wizardData.endSave(false);
        this.isSyncing.set(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err.error?.message || 'Failed to save to backend',
        });
      },
    });
  }

  addQuestion(question: Omit<PreliminaryQuestion, 'id'>) {
    const newQuestion = { ...question, id: crypto.randomUUID() };
    this.questionsList.update((list) => [...list, newQuestion]);
    this.syncWithBackend('Question added successfully');
  }

  updateQuestion(id: string, updatedData: Omit<PreliminaryQuestion, 'id'>) {
    this.questionsList.update((list) =>
      list.map((q) => (String(q.id) === String(id) ? { ...updatedData, id } : q)),
    );
    this.syncWithBackend('Question updated successfully');
  }

  removeQuestion(id: string) {
    this.questionsList.update((list) => list.filter((q) => q.id !== id));
    this.syncWithBackend('Question deleted successfully');
  }

  getQuestionById(id: string): PreliminaryQuestion | undefined {
    return this.questionsList().find((q) => String(q.id) === String(id));
  }

  async submitToNextStep(): Promise<boolean> {
    if (!this.surveyId()) {
      this.messageService.add({
        severity: 'error',
        summary: 'Error',
        detail: 'Survey ID not found',
      });
      return false;
    }

    const payload = this.buildPayload(this.questionsList());
    const lastSynced = this.lastSyncedPayload();
    if (lastSynced && this.deepEqual(lastSynced, payload)) {
      return true;
    }

    this.isSubmitting.set(true);
    this.wizardData.beginSave();

    return new Promise((resolve) => {
      this.surveyService.updateSurvey(this.surveyId()!, payload).subscribe({
        next: () => {
          this.lastSyncedPayload.set(payload);
          this.wizardData.patchPreliminaryQuestions(
            this.questionsList() as unknown as Record<string, unknown>[],
          );
          this.wizardData.endSave(true);
          this.messageService.add({
            severity: 'success',
            summary: 'Success',
            detail: 'Preliminary questions saved',
          });
          this.isSubmitting.set(false);
          resolve(true);
        },
        error: (err) => {
          this.wizardData.endSave(false);
          this.isSubmitting.set(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: err.error?.message || 'Failed to save',
          });
          resolve(false);
        },
      });
    });
  }
}
