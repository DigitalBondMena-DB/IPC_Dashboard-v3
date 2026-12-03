import { Injectable, computed, inject, signal } from '@angular/core';
import { Observable, Subscription, catchError, map, of, tap } from 'rxjs';
import { SurveyResponse, SurveyService } from './survey.service';

export type WizardSyncStatus = 'idle' | 'saving' | 'saved' | 'error';

export type FlushHandler = () => Promise<boolean>;

interface LogicRuleLike {
  id: number;
  [key: string]: unknown;
}

interface DomainNodeLike {
  id?: number | string;
  questions?: Record<string, unknown>[];
  sub_domains?: DomainNodeLike[];
  children?: DomainNodeLike[];
  [key: string]: unknown;
}

@Injectable({
  providedIn: 'root',
})
export class SurveyWizardDataService {
  private readonly surveyService = inject(SurveyService);

  private fetchSub: Subscription | null = null;
  private savedResetTimer: ReturnType<typeof setTimeout> | null = null;
  private loadedSurveyId: string | null = null;
  private readonly flushHandlers = new Set<FlushHandler>();

  readonly activeSurveyId = signal<string | null>(null);
  readonly isPreviewMode = signal(false);
  readonly surveyData = signal<SurveyResponse | null>(null);
  readonly isFetching = signal(false);
  readonly loadError = signal<string | null>(null);
  readonly activeSaveCount = signal(0);
  readonly syncStatus = signal<WizardSyncStatus>('idle');
  readonly serverLoadVersion = signal(0);

  readonly isInitialLoading = computed(() => this.isFetching() && !this.surveyData());
  readonly isRefreshing = computed(() => this.isFetching() && !!this.surveyData());
  readonly isSaving = computed(() => this.activeSaveCount() > 0);

  readonly surveyTitle = computed(() => this.surveyData()?.title ?? '');
  readonly weightingType = computed(() => this.surveyData()?.weighting_type ?? 'question_count');
  readonly isActive = computed(() => Boolean(this.surveyData()?.['is_active']));
  readonly preliminaryQuestions = computed(() => this.surveyData()?.preliminary_questions ?? []);
  readonly domains = computed(() => this.surveyData()?.domains ?? []);

  setPreviewMode(isPreview: boolean): void {
    this.isPreviewMode.set(isPreview);
  }

  setActiveSurveyId(id: string | null): void {
    if (!id) {
      this.resetSession();
      return;
    }

    if (id === this.activeSurveyId() && (this.loadedSurveyId === id || this.isFetching())) {
      return;
    }

    this.cancelInFlightFetch();
    this.activeSurveyId.set(id);
    this.loadedSurveyId = null;
    this.surveyData.set(null);
    this.loadError.set(null);
    this.activeSaveCount.set(0);
    this.syncStatus.set('idle');
    this.fetchSurvey(id);
  }

  seedSurvey(id: string, data: SurveyResponse): void {
    this.cancelInFlightFetch();
    this.activeSurveyId.set(id);
    this.loadedSurveyId = id;
    this.loadError.set(null);
    this.isFetching.set(false);
    this.surveyData.set({
      preliminary_questions: [],
      domains: [],
      ...data,
      id,
    });
    this.serverLoadVersion.update((v) => v + 1);
  }

  retryLoad(): void {
    const id = this.activeSurveyId();
    if (!id) return;
    this.loadError.set(null);
    this.fetchSurvey(id);
  }

  reloadSurvey(): Observable<SurveyResponse | null> {
    const id = this.activeSurveyId();
    if (!id) return of(null);

    this.cancelInFlightFetch();
    this.isFetching.set(true);
    this.loadError.set(null);

    return this.surveyService.fetchSurveyById(id).pipe(
      tap({
        next: (data) => {
          this.loadedSurveyId = id;
          this.surveyData.set(data);
          this.isFetching.set(false);
          this.serverLoadVersion.update((v) => v + 1);
        },
        error: (err: { error?: { message?: string } }) => {
          this.isFetching.set(false);
          if (!this.surveyData()) {
            this.loadError.set(err?.error?.message || 'Failed to load survey data. Please try again.');
          }
        },
      }),
      map((data) => data),
      catchError(() => of(null)),
    );
  }

  resetSession(): void {
    this.cancelInFlightFetch();
    this.clearSavedResetTimer();
    this.activeSurveyId.set(null);
    this.isPreviewMode.set(false);
    this.loadedSurveyId = null;
    this.surveyData.set(null);
    this.isFetching.set(false);
    this.loadError.set(null);
    this.activeSaveCount.set(0);
    this.syncStatus.set('idle');
  }

  beginSave(): void {
    this.clearSavedResetTimer();
    this.activeSaveCount.update((c) => c + 1);
    this.syncStatus.set('saving');
  }

  endSave(success: boolean): void {
    const nextCount = Math.max(0, this.activeSaveCount() - 1);
    this.activeSaveCount.set(nextCount);

    if (nextCount > 0) {
      return;
    }

    if (success) {
      this.syncStatus.set('saved');
      this.savedResetTimer = setTimeout(() => {
        if (this.activeSaveCount() === 0 && this.syncStatus() === 'saved') {
          this.syncStatus.set('idle');
        }
      }, 2000);
    } else {
      this.syncStatus.set('error');
    }
  }

  patchSurveyFields(partial: Partial<SurveyResponse>): void {
    const current = this.surveyData();
    if (!current) return;
    this.surveyData.set({ ...current, ...partial });
  }

  patchPreliminaryQuestions(questions: Record<string, unknown>[]): void {
    const current = this.surveyData();
    if (!current) return;
    this.surveyData.set({
      ...current,
      preliminary_questions: questions.map((q) => ({ ...q })),
    });
  }

  patchDomains(domains: Record<string, unknown>[]): void {
    const current = this.surveyData();
    if (!current) return;
    this.surveyData.set({
      ...current,
      domains: structuredClone(domains),
    });
  }

  upsertLogicRule(triggerQuestionId: number, savedRule: LogicRuleLike): void {
    const current = this.surveyData();
    if (!current?.domains) return;

    const updatedDomains = this.mapDomainsTree(
      current.domains as DomainNodeLike[],
      (question) => {
        const existingRules = ((question['logic_rules'] as LogicRuleLike[] | undefined) || []).filter(
          (r) => r.id !== savedRule.id,
        );
        if (Number(question['id']) === Number(triggerQuestionId)) {
          return {
            ...question,
            logic_rules: [...existingRules, savedRule],
          };
        }
        return {
          ...question,
          logic_rules: existingRules,
        };
      },
    );

    this.surveyData.set({
      ...current,
      domains: updatedDomains as Record<string, unknown>[],
    });
  }

  removeLogicRule(ruleId: number): void {
    const current = this.surveyData();
    if (!current?.domains) return;

    const updatedDomains = this.mapDomainsTree(
      current.domains as DomainNodeLike[],
      (question) => ({
        ...question,
        logic_rules: ((question['logic_rules'] as LogicRuleLike[] | undefined) || []).filter(
          (r) => r.id !== ruleId,
        ),
        affected_by_rules: (
          (question['affected_by_rules'] as LogicRuleLike[] | undefined) || []
        ).filter((r) => r.id !== ruleId),
      }),
    );

    this.surveyData.set({
      ...current,
      domains: updatedDomains as Record<string, unknown>[],
    });
  }

  registerFlushHandler(handler: FlushHandler): () => void {
    this.flushHandlers.add(handler);
    return () => {
      this.flushHandlers.delete(handler);
    };
  }

  async flushPendingChanges(): Promise<boolean> {
    if (this.flushHandlers.size === 0) return true;
    const results = await Promise.all(
      Array.from(this.flushHandlers).map((handler) => handler().catch(() => false)),
    );
    return results.every(Boolean);
  }

  private fetchSurvey(id: string): void {
    this.isFetching.set(true);
    this.fetchSub = this.surveyService.fetchSurveyById(id).subscribe({
      next: (data) => {
        if (this.activeSurveyId() !== id) return;
        this.loadedSurveyId = id;
        this.surveyData.set(data);
        this.loadError.set(null);
        this.isFetching.set(false);
        this.serverLoadVersion.update((v) => v + 1);
      },
      error: (err: { error?: { message?: string } }) => {
        if (this.activeSurveyId() !== id) return;
        this.isFetching.set(false);
        this.loadError.set(err?.error?.message || 'Failed to load survey data. Please try again.');
      },
    });
  }

  private mapDomainsTree(
    nodes: DomainNodeLike[],
    transformQuestion: (q: Record<string, unknown>) => Record<string, unknown>,
  ): DomainNodeLike[] {
    return nodes.map((node) => {
      const nextNode: DomainNodeLike = { ...node };
      if (Array.isArray(node.questions)) {
        nextNode.questions = node.questions.map(transformQuestion);
      }
      if (Array.isArray(node.sub_domains)) {
        nextNode.sub_domains = this.mapDomainsTree(node.sub_domains, transformQuestion);
      }
      if (Array.isArray(node.children)) {
        nextNode.children = this.mapDomainsTree(node.children, transformQuestion);
      }
      return nextNode;
    });
  }

  private cancelInFlightFetch(): void {
    if (this.fetchSub) {
      this.fetchSub.unsubscribe();
      this.fetchSub = null;
    }
  }

  private clearSavedResetTimer(): void {
    if (this.savedResetTimer) {
      clearTimeout(this.savedResetTimer);
      this.savedResetTimer = null;
    }
  }
}
