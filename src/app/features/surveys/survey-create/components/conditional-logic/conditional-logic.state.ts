import { Injectable, inject, signal, computed } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { AbstractControl, FormBuilder, FormGroup, Validators } from '@angular/forms';
import { httpResource } from '@angular/common/http';
import { API_CONFIG } from '@/core/config/api.config';
import { SurveyService } from '@features/surveys/services/survey.service';
import { SurveyLogicService } from '@features/surveys/services/survey-logic.service';
import { SurveyWizardDataService } from '@features/surveys/services/survey-wizard-data.service';
import { MessageService, TreeNode } from 'primeng/api';
import { distinctUntilChanged, pairwise, Observable, tap } from 'rxjs';

export interface LogicRuleData {
  id: number;
  action_type?: string;
  trigger_answer?: string;
  target_question_id?: number;
  target_question_ids?: number[];
  target_answer_options?: string[];
  question_id?: number;
  trigger_question?: { id: number };
}

export interface LogicQuestion {
  id: number;
  text: string;
  domainIds?: string[];
  logic_rules?: LogicRuleData[];
  affected_by_rules?: LogicRuleData[];
  meta_data?: { options?: string[] };
}

export interface LogicDomain {
  id: number | string;
  title: string;
  questions?: LogicQuestion[];
  sub_domains?: LogicDomain[];
}

export interface LogicSurveyData {
  domains?: LogicDomain[];
}

export interface LogicRulePayload {
  trigger_answer: string;
  ui_action_type: string;
  alert_type?: string;
  target_question_ids?: number[];
  target_answer_options?: string[];
}

@Injectable()
export class ConditionalLogicStateService {
  private readonly fb = inject(FormBuilder);
  private readonly surveyService = inject(SurveyService);
  private readonly logicService = inject(SurveyLogicService);
  private readonly wizardData = inject(SurveyWizardDataService);
  private readonly messageService = inject(MessageService);

  readonly activeSurveyId = signal<string | null>(null);
  readonly isPreview = this.wizardData.isPreviewMode;
  private readonly route = inject(ActivatedRoute);

  readonly standaloneMode = computed(() => {
    let currentRoute: ActivatedRoute | null = this.route;
    while (currentRoute) {
      if (currentRoute.snapshot.paramMap.get('id')) return false;
      currentRoute = currentRoute.parent;
    }
    return true;
  });

  // Standalone mode survey list
  readonly surveySearch = signal('');
  readonly surveyPage = signal(1);
  readonly surveyParams = computed(() => ({
    page: this.surveyPage(),
    per_page: 20,
    search: this.surveySearch(),
  }));

  readonly surveysResource = this.surveyService.getSurveys(this.surveyParams);

  readonly surveyOptions = computed(() => {
    const data = this.surveysResource.value();
    if (!data?.data) return [];
    return data.data.map((s) => ({ label: String(s['name'] || ''), value: s['id'] }));
  });

  // Active survey data (Standalone uses its own resource; Wizard uses shared SurveyWizardDataService)
  readonly standaloneSurveyResource = httpResource<LogicSurveyData>(() => {
    if (!this.standaloneMode()) return undefined;
    const surveyId = this.activeSurveyId();
    if (!surveyId) return undefined;
    return `${API_CONFIG.BASE_URL}${API_CONFIG.ENDPOINTS.SURVEYS.BASE}/${surveyId}`;
  });

  readonly activeSurveyData = computed<LogicSurveyData | null | undefined>(() =>
    this.standaloneMode()
      ? this.standaloneSurveyResource.value()
      : (this.wizardData.surveyData() as LogicSurveyData | null),
  );

  readonly isInitialLoading = computed(() => {
    if (this.standaloneMode()) {
      return (
        !!this.activeSurveyId() &&
        this.standaloneSurveyResource.isLoading() &&
        !this.standaloneSurveyResource.value()
      );
    }
    return this.wizardData.isInitialLoading();
  });

  readonly loadError = computed<string | null>(() => {
    if (this.standaloneMode()) {
      return this.standaloneSurveyResource.error()
        ? 'Failed to load survey data. Please try again.'
        : null;
    }
    return this.wizardData.loadError();
  });

  readonly isRuleSaving = signal(false);
  readonly deletingRuleId = signal<number | null>(null);

  readonly allQuestions = signal<LogicQuestion[]>([]);

  // Optimization: Question lookup map O(1)
  readonly questionsMap = computed(() => {
    const map = new Map<number, LogicQuestion>();
    this.allQuestions().forEach(q => map.set(q.id, q));
    return map;
  });

  readonly domainTreeNodes = signal<TreeNode[]>([]);
  readonly selectedTreeNode = signal<TreeNode | null>(null);
  readonly currentSubdomainQuestions = signal<LogicQuestion[]>([]);

  // Refactored: Track editing IDs instead of counting FormGroups internally
  readonly editingIds = signal<Set<number | string>>(new Set());

  // For review step
  readonly reviewEditIndex = signal<number | null>(null);
  readonly reviewEditForm = signal<FormGroup | null>(null);
  readonly reviewDomainFilterId = signal<string | null>(null);

  // Optimized: O(n) complexity for rule aggregation
  readonly allLogicRules = computed(() => {
    const questions = this.allQuestions();
    const domainFilter = this.reviewDomainFilterId();
    const rules: { triggerQuestion: LogicQuestion; rule: LogicRuleData }[] = [];
    const ruleIds = new Set<number>();

    questions.forEach((q) => {
      if (domainFilter && !q.domainIds?.includes(domainFilter)) return;

      if (q.logic_rules) {
        q.logic_rules.forEach((r) => {
          if (!ruleIds.has(r.id)) {
            ruleIds.add(r.id);
            rules.push({ triggerQuestion: q, rule: r });
          }
        });
      }
    });
    return rules;
  });

  readonly isAnyRuleEditing = computed(() => {
    return this.editingIds().size > 0 || this.reviewEditIndex() !== null;
  });

  readonly actionOptions = [
    { label: 'Hide', value: 'hide' },
    { label: 'N/A', value: 'na' },
    { label: 'Show', value: 'show' },
    { label: 'Answer', value: 'limited_answer' },
    { label: 'Comment', value: 'mandatory_comment' },
    { label: 'Alert', value: 'alert' },
    { label: 'Action Plan', value: 'mandatory_action_plan' },
  ];

  readonly alertTypeOptions = [
    { label: 'Highlight', value: 'highlight' },
    { label: 'Raise an Alarm', value: 'raise_alarm' },
  ];

  processSurveyData(data: LogicSurveyData) {
    const nodes: TreeNode[] = [];
    const allQs: LogicQuestion[] = [];

    if (data.domains) {
      data.domains.forEach((d) => {
        nodes.push(this.mapDomainToTreeNode(d, allQs));
      });
    }
    this.domainTreeNodes.set(nodes);
    this.allQuestions.set(allQs);
  }

  private mapDomainToTreeNode(
    domain: LogicDomain,
    allQuestionsRef: LogicQuestion[],
    parentDomainIds: string[] = [],
  ): TreeNode {
    const currentDomainId = `domain_${domain.id}`;
    const domainIds = [...parentDomainIds, currentDomainId];

    const questionsText = (domain.questions || []).map((q) => q.text).join(' ');
    const node: TreeNode & { searchTitle?: string } = {
      key: currentDomainId,
      label: domain.title,
      data: domain,
      selectable: false,
      searchTitle: `${domain.title} ${questionsText}`,
    };

    const questions = (domain.questions || []).map((q) => ({
      ...q,
      domainIds,
    }));
    allQuestionsRef.push(...questions);

    if (domain.sub_domains && domain.sub_domains.length > 0) {
      node.children = domain.sub_domains.map((sd) =>
        this.mapDomainToTreeNode(sd, allQuestionsRef, domainIds),
      );
      node.selectable = false;
    } else {
      node.selectable = true;
    }

    return node;
  }

  createRuleForm(triggerQuestionId: number | null, ruleData?: LogicRuleData): FormGroup {
    let uiActionType = ruleData?.action_type || '';
    let alertType = null;

    if (uiActionType === 'highlight' || uiActionType === 'raise_alarm') {
      alertType = uiActionType;
      uiActionType = 'alert';
    }

    const isEditing = ruleData ? false : true;

    const group = this.fb.group({
      id: [ruleData?.id || null],
      trigger_question_id: [triggerQuestionId, Validators.required],
      trigger_answer: [ruleData?.trigger_answer || null, Validators.required],
      ui_action_type: [uiActionType, Validators.required],
      target_question_ids: [
        ruleData?.target_question_ids ||
        (ruleData?.target_question_id ? [ruleData.target_question_id] : []),
      ],
      target_answer_options: [ruleData?.target_answer_options || []],
      alert_type: [alertType],
      isEditing: [isEditing],
    });

    group.get('target_answer_options')?.setValidators([
      (control: AbstractControl) => {
        const actionType = group.get('ui_action_type')?.value;
        if (actionType === 'limited_answer' && (!control.value || control.value.length === 0)) {
          return { requiredAnswers: true };
        }
        return null;
      },
    ]);

    group.get('target_question_ids')?.setValidators([
      (control: AbstractControl) => {
        const actionType = group.get('ui_action_type')?.value;
        if (
          actionType &&
          ['show', 'hide', 'na', 'limited_answer'].includes(actionType) &&
          (!control.value || control.value.length === 0)
        ) {
          return { required: true };
        }
        return null;
      },
    ]);

    group.get('alert_type')?.setValidators([
      (control: AbstractControl) => {
        const actionType = group.get('ui_action_type')?.value;
        if (actionType === 'alert' && !control.value) {
          return { required: true };
        }
        return null;
      },
    ]);

    if (!isEditing) group.disable();

    group.get('ui_action_type')?.valueChanges.subscribe(() => {
      group.get('target_answer_options')?.updateValueAndValidity();
      group.get('target_question_ids')?.updateValueAndValidity();
      group.get('alert_type')?.updateValueAndValidity();
    });

    group
      .get('ui_action_type')
      ?.valueChanges.pipe(distinctUntilChanged(), pairwise())
      .subscribe(([oldVal, newVal]) => {
        if (oldVal && newVal && oldVal !== newVal && group.get('isEditing')?.value) {
          group.patchValue(
            {
              target_question_ids: [],
              target_answer_options: [],
              alert_type: null,
            },
            { emitEvent: false },
          );
        }
      });

    return group;
  }

  getQuestionOptions(questionId: number | string | null): { label: string; value: string }[] {
    if (!questionId) return [];
    const q = this.questionsMap().get(Number(questionId));
    if (!q || !q.meta_data || !q.meta_data.options) return [];
    return q.meta_data.options.map((opt: string) => ({ label: opt, value: opt }));
  }

  getTriggerQuestionOptions(
    currentRuleTriggerId: number | null,
  ): { label: string; value: number }[] {
    const options = this.currentSubdomainQuestions().map((q) => ({
      label: q.text,
      value: q.id,
    }));
    if (currentRuleTriggerId && !options.find((opt) => opt.value === currentRuleTriggerId)) {
      const q = this.questionsMap().get(currentRuleTriggerId);
      if (q) options.push({ label: q.text, value: q.id });
    }
    return options;
  }

  getQuestionTextById(id: number | null): string {
    if (!id) return '';
    return this.questionsMap().get(id)?.text || 'Question ' + id;
  }

  setSurveyId(id: string | null) {
    this.activeSurveyId.set(id);
    this.selectedTreeNode.set(null);
    this.currentSubdomainQuestions.set([]);
    this.allQuestions.set([]);
    this.domainTreeNodes.set([]);
    this.reviewDomainFilterId.set(null);
    this.editingIds.set(new Set());

    if (!this.standaloneMode() && id) {
      this.wizardData.setActiveSurveyId(id);
    }
  }

  retryLoad(): void {
    if (this.standaloneMode()) {
      this.standaloneSurveyResource.reload();
    } else {
      this.wizardData.retryLoad();
    }
  }

  // Refactored: Takes data directly instead of relying on Signal array mutation
  saveLogicRule(
    payloadData: LogicRulePayload,
    id?: number,
    triggerQId?: number,
  ): Observable<{ data?: { id?: number }; id?: number }> {
    const actionType =
      payloadData.ui_action_type === 'alert' ? payloadData.alert_type : payloadData.ui_action_type;
    const payload: Record<string, unknown> = {
      trigger_answer: payloadData.trigger_answer,
      action_type: actionType,
      target_question_id: payloadData.target_question_ids?.length
        ? payloadData.target_question_ids[0]
        : undefined,
      target_question_ids: payloadData.target_question_ids?.length
        ? payloadData.target_question_ids
        : undefined,
      target_answer_options: payloadData.target_answer_options?.length
        ? payloadData.target_answer_options
        : undefined,
    };

    const isWizard = !this.standaloneMode();
    this.isRuleSaving.set(true);
    if (isWizard) {
      this.wizardData.beginSave();
    }

    const request$ = id
      ? this.logicService.updateLogicRule(id, payload)
      : this.logicService.createLogicRule(triggerQId!, payload);

    return request$.pipe(
      tap({
        next: (res) => {
          this.isRuleSaving.set(false);
          const savedId = Number(res?.data?.id || res?.id || id);
          if (isWizard && triggerQId) {
            this.wizardData.upsertLogicRule(triggerQId, {
              id: savedId,
              question_id: triggerQId,
              trigger_answer: payloadData.trigger_answer,
              action_type: actionType,
              target_question_id: payload['target_question_id'],
              target_question_ids: payload['target_question_ids'],
              target_answer_options: payload['target_answer_options'],
            });
            this.wizardData.endSave(true);
          } else {
            this.standaloneSurveyResource.reload();
          }
        },
        error: () => {
          this.isRuleSaving.set(false);
          if (isWizard) {
            this.wizardData.endSave(false);
          }
        },
      }),
    );
  }

  deleteLogicRule(ruleId: number): Observable<unknown> {
    const isWizard = !this.standaloneMode();
    this.deletingRuleId.set(ruleId);
    if (isWizard) {
      this.wizardData.beginSave();
    }

    return this.logicService.deleteLogicRule(ruleId).pipe(
      tap({
        next: () => {
          this.deletingRuleId.set(null);
          if (isWizard) {
            this.wizardData.removeLogicRule(ruleId);
            this.wizardData.endSave(true);
          } else {
            this.standaloneSurveyResource.reload();
          }
        },
        error: () => {
          this.deletingRuleId.set(null);
          if (isWizard) {
            this.wizardData.endSave(false);
          }
        },
      }),
    );
  }
}
