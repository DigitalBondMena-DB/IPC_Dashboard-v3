import { Injectable, inject, signal, effect, computed, OnDestroy } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, FormArray, FormControl, Validators } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MessageService, TreeNode } from 'primeng/api';
import { SurveyService } from '@features/surveys/services/survey.service';
import { SurveyWizardDataService } from '@features/surveys/services/survey-wizard-data.service';
import { debounceTime } from 'rxjs';

interface PendingToggleEntry {
  timer: ReturnType<typeof setTimeout>;
  node: FormGroup;
}

@Injectable()
export class SurveyStructureStateService implements OnDestroy {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly surveyService = inject(SurveyService);
  private readonly wizardData = inject(SurveyWizardDataService);
  private readonly messageService = inject(MessageService);

  readonly surveyId = signal<string | null>(null);
  readonly isLoaded = computed(
    () => !this.wizardData.isInitialLoading() && (!!this.wizardData.surveyData() || !this.surveyId()),
  );
  readonly loadError = this.wizardData.loadError;
  readonly isSaving = this.wizardData.isSaving;
  readonly isPreview = this.wizardData.isPreviewMode;
  readonly weightingType = this.wizardData.weightingType;
  readonly surveyName = this.wizardData.surveyTitle;

  // Track context for adding question
  readonly activeNodeContext = signal<{
    domain: FormGroup;
    breadcrumbs: string[];
    editIndex?: number;
  } | null>(null);

  readonly isEditMode = computed(() => this.activeNodeContext()?.editIndex !== undefined);

  readonly structureForm: FormGroup = this.fb.group({
    domains: this.fb.array([]),
  });

  readonly questionForm: FormGroup = this.fb.group({
    text: ['', Validators.required],
    description: ['', Validators.required],
    options: this.fb.array([]),
  });

  // Tree node signals for graded questions step
  readonly domainTreeNodes = computed(() => {
    this.formValue(); // Track form changes
    const nodes: TreeNode[] = [];
    this.domains.controls.forEach((d) => {
      const domain = d as FormGroup;
      nodes.push(this.mapFormGroupToTreeNode(domain, [domain.get('title')?.value], 0));
    });
    return nodes;
  });

  readonly selectedGradedTreeNode = signal<TreeNode | null>(null);

  private lastHydratedVersion = -1;
  private lastSyncedSnapshot: Record<string, unknown>[] = [];
  private readonly persistedNaState = new Map<string | number, boolean>();
  private readonly naDebounceTimers = new Map<string | number, PendingToggleEntry>();
  private readonly naInFlight = new Set<string | number>();
  private readonly persistedAsksDeptState = new Map<string | number, boolean>();
  private readonly asksDeptDebounceTimers = new Map<string | number, PendingToggleEntry>();
  private readonly asksDeptInFlight = new Set<string | number>();
  private readonly inFlightPromises = new Set<Promise<boolean>>();
  private syncDebounceTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly unregisterFlush: () => void;

  constructor() {
    this.resetQuestionForm();
    this.unregisterFlush = this.wizardData.registerFlushHandler(() => this.flushPendingChanges());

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

      effect(() => {
        const data = this.wizardData.surveyData();
        const loadVersion = this.wizardData.serverLoadVersion();
        if (data && this.lastHydratedVersion !== loadVersion) {
          this.lastHydratedVersion = loadVersion;
          if (data.domains && data.domains.length > 0) {
            this.patchDomains(data.domains);
            this.lastSyncedSnapshot = structuredClone(this.domains.getRawValue());
          } else {
            this.domains.clear();
            this.lastSyncedSnapshot = [];
          }
          if (this.isPreview()) {
            this.structureForm.disable({ emitEvent: false });
          } else if (this.structureForm.disabled) {
            this.structureForm.enable({ emitEvent: false });
          }
        }
      });
    }
  }

  retryLoad(): void {
    this.wizardData.retryLoad();
  }

  get domains() {
    return this.structureForm.get('domains') as FormArray;
  }

  private formValue = toSignal(this.structureForm.valueChanges.pipe(debounceTime(150)));

  readonly isStructureValid = computed(() => {
    this.formValue();
    const domainsArray = this.domains;
    if (domainsArray.length === 0) return false;
    return this.validateDomainNodes(domainsArray);
  });

  private validateDomainNodes(domainsArray: FormArray): boolean {
    for (const control of domainsArray.controls) {
      const node = control as FormGroup;
      const subdomains = this.getSubdomains(node);
      const questions = this.getQuestions(node);

      if (subdomains.length > 0) {
        if (!this.validateDomainNodes(subdomains)) {
          return false;
        }
      } else {
        if (questions.length === 0) {
          return false;
        }
      }
    }
    return true;
  }

  patchDomains(domainsData: Record<string, unknown>[]) {
    this.domains.clear();
    domainsData.forEach((d) => {
      this.domains.push(this.createDomainFormGroup(d));
    });
  }

  createQuestionFormGroup(data: Record<string, unknown> = {}): FormGroup {
    return this.fb.group({
      id: [data['id'] || null],
      domain_id: [data['domain_id'] || null],
      text: [data['text'] || '', Validators.required],
      description: [data['description'] || ''],
      hint: [data['hint'] || null],
      type: [data['type'] || 'radio'],
      is_preliminary: [data['is_preliminary'] ?? false],
      is_scored: [data['is_scored'] ?? true],
      allow_any_level: [data['allow_any_level'] ?? false],
      max_score: [data['max_score'] ?? 0],
      weight: [data['weight'] ?? 0],
      meta_data: [data['meta_data'] || null],
      logic_rules:
        data['logic_rules'] instanceof FormControl
          ? data['logic_rules']
          : new FormControl(data['logic_rules'] || []),
      affected_by_rules:
        data['affected_by_rules'] instanceof FormControl
          ? data['affected_by_rules']
          : new FormControl(data['affected_by_rules'] || []),
    });
  }

  createDomainFormGroup(
    data: Record<string, unknown> = {},
    parentIsNa = false,
    parentAsksDept = false,
  ): FormGroup {
    const titleValue = (data['title'] as string) || '';
    const subdomainsData =
      (data['sub_domains'] as Record<string, unknown>[] | undefined) ||
      (data['children'] as Record<string, unknown>[] | undefined) ||
      [];
    const isNa = parentIsNa || !!(data['allow_na'] ?? data['is_na'] ?? false);
    const asksDept = parentAsksDept || !!data['asks_department'];

    if (data['id']) {
      this.persistedNaState.set(
        data['id'] as string | number,
        !!(data['allow_na'] ?? data['is_na'] ?? false),
      );
      this.persistedAsksDeptState.set(data['id'] as string | number, !!data['asks_department']);
    }

    const questionsData = (data['questions'] as Record<string, unknown>[] | undefined) || [];

    return this.fb.group({
      id: [data['id'] || null],
      title: [titleValue, Validators.required],
      weight: [data['weight'] || 1],
      lastWeight: [data['lastWeight'] !== undefined ? data['lastWeight'] : data['weight'] || 1],
      remaining_weight: [data['remaining_weight'] ?? null],
      isExpanded: [data['isExpanded'] !== undefined ? data['isExpanded'] : true],
      lastTitle: [data['lastTitle'] !== undefined ? data['lastTitle'] : titleValue],
      allow_na: [{ value: isNa, disabled: parentIsNa }],
      asks_department: [{ value: asksDept, disabled: parentAsksDept }],
      questions: this.fb.array(questionsData.map((q) => this.createQuestionFormGroup(q))),
      sub_domains: this.fb.array(
        subdomainsData.map((sd) => this.createDomainFormGroup(sd, isNa, asksDept)),
      ),
    });
  }

  addDomain() {
    const defaultTitle = `Domain ${this.domains.length + 1}`;
    this.domains.push(this.createDomainFormGroup({ title: defaultTitle }));
    this.syncDomains();
  }

  removeDomain(index: number) {
    this.domains.removeAt(index);
    this.syncDomains();
  }

  toggleNode(node: FormGroup) {
    const control = node.get('isExpanded');
    control?.setValue(!control.value);
  }

  getSubdomains(node: FormGroup): FormArray {
    return node.get('sub_domains') as FormArray;
  }

  getQuestions(node: FormGroup): FormArray {
    return node.get('questions') as FormArray;
  }

  addSubdomain(node: FormGroup) {
    const subdomains = this.getSubdomains(node);
    const defaultTitle = `Subdomain ${subdomains.length + 1}`;
    const isParentNa = !!node.get('allow_na')?.value;
    const isParentAsksDept = !!node.get('asks_department')?.value;
    subdomains.push(this.createDomainFormGroup({ title: defaultTitle }, isParentNa, isParentAsksDept));
    node.get('isExpanded')?.setValue(true);
    this.syncDomains();
  }

  removeSubdomain(parent: FormGroup, index: number) {
    this.getSubdomains(parent).removeAt(index);
    this.syncDomains();
  }

  getRemainingWeight(node: FormGroup, overrideWeight?: number): number {
    const parent = node.parent;
    const siblings = parent instanceof FormArray ? parent.controls : [node];
    const totalWeight = siblings.reduce((sum, ctrl) => {
      const raw =
        ctrl === node && overrideWeight !== undefined
          ? overrideWeight
          : Number(ctrl.get('weight')?.value);
      return sum + (Number.isFinite(raw) && raw > 0 ? raw : 0);
    }, 0);
    return Math.round((100 - totalWeight) * 100) / 100;
  }

  onNodeBlur(node: FormGroup) {
    let hasChanges = false;
    const currentTitle = node.get('title')?.value?.trim();
    const lastTitle = node.get('lastTitle')?.value || '';
    if (!currentTitle) {
      node.get('title')?.setValue(lastTitle);
    } else if (lastTitle !== currentTitle) {
      node.get('lastTitle')?.setValue(currentTitle);
      hasChanges = true;
    }

    if (this.weightingType() === 'manual') {
      const weightCtrl = node.get('weight');
      const lastWeightCtrl = node.get('lastWeight');
      if (weightCtrl) {
        const rawVal = weightCtrl.value;
        const parsed = rawVal === null || rawVal === '' ? NaN : Number(rawVal);
        const fallbackWeight =
          lastWeightCtrl && Number.isFinite(Number(lastWeightCtrl.value)) && Number(lastWeightCtrl.value) >= 1
            ? Number(lastWeightCtrl.value)
            : 1;

        if (!Number.isFinite(parsed) || parsed < 1) {
          weightCtrl.setValue(fallbackWeight);
          lastWeightCtrl?.setValue(fallbackWeight, { emitEvent: false });
        } else if (this.getRemainingWeight(node) < 0) {
          weightCtrl.setValue(fallbackWeight);
        } else {
          weightCtrl.setValue(parsed, { emitEvent: false });
          if (Number(lastWeightCtrl?.value) !== parsed) {
            lastWeightCtrl?.setValue(parsed, { emitEvent: false });
            hasChanges = true;
          }
        }
      }
    }

    if (hasChanges) {
      this.syncDomains();
    }
  }

  syncDomains(): Promise<boolean> {
    if (!this.surveyId()) return Promise.resolve(true);
    const domainsPayload = this.collectDomains(this.domains);
    this.wizardData.beginSave();

    const syncPromise = new Promise<boolean>((resolve) => {
      this.surveyService.updateSurvey(this.surveyId()!, { domains: domainsPayload }).subscribe({
        next: (res) => {
          const data = (res?.['data'] as { domains?: Record<string, unknown>[] } | undefined) || res;
          if (data && data.domains) {
            this.updateNodeIds(this.domains, data.domains);
          }
          this.lastSyncedSnapshot = structuredClone(this.domains.getRawValue());
          this.wizardData.patchDomains(this.collectDomains(this.domains));
          this.wizardData.endSave(true);
          resolve(true);
        },
        error: () => {
          this.patchDomains(this.lastSyncedSnapshot);
          this.wizardData.endSave(false);
          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: 'Failed to sync survey structure. Changes reverted.',
          });
          resolve(false);
        },
      });
    });

    this.trackInFlight(syncPromise);
    return syncPromise;
  }

  private trackInFlight(promise: Promise<boolean>): void {
    this.inFlightPromises.add(promise);
    void promise.finally(() => {
      this.inFlightPromises.delete(promise);
    });
  }

  async flushPendingChanges(): Promise<boolean> {
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
      void this.syncDomains();
    }

    if (this.naDebounceTimers.size > 0) {
      const entries = Array.from(this.naDebounceTimers.entries());
      this.naDebounceTimers.clear();
      for (const [id, entry] of entries) {
        clearTimeout(entry.timer);
        this.processNaSync(entry.node, id);
      }
    }

    if (this.asksDeptDebounceTimers.size > 0) {
      const entries = Array.from(this.asksDeptDebounceTimers.entries());
      this.asksDeptDebounceTimers.clear();
      for (const [id, entry] of entries) {
        clearTimeout(entry.timer);
        this.processAsksDeptSync(entry.node, id);
      }
    }

    let allSucceeded = true;
    while (this.inFlightPromises.size > 0) {
      const results = await Promise.all(Array.from(this.inFlightPromises));
      if (results.some((ok) => !ok)) {
        allSucceeded = false;
      }
    }
    return allSucceeded;
  }

  private updateNodeIds(formArray: FormArray, dataArray: Record<string, unknown>[]) {
    formArray.controls.forEach((control) => {
      const node = control as FormGroup;
      const currentId = node.get('id')?.value;
      const currentTitle = node.get('title')?.value;

      // Try to find the matching data by ID first, then by title as fallback for new items
      const data = currentId
        ? dataArray.find((d) => d['id'] === currentId)
        : dataArray.find((d) => d['title'] === currentTitle);

      if (!data) return;

      // Update ID if missing
      const serverId = data['id'] as string | number | undefined;
      if (!currentId && serverId) {
        console.log(`Setting ID ${serverId} for node:`, currentTitle);
        node.get('id')?.setValue(serverId, { emitEvent: false });
        this.persistedNaState.set(serverId, !!node.get('allow_na')?.value);
        this.persistedAsksDeptState.set(serverId, !!node.get('asks_department')?.value);
      }

      // Update remaining_weight if it exists
      if (data['remaining_weight'] !== undefined) {
        if (node.get('remaining_weight')) {
          node.get('remaining_weight')?.setValue(data['remaining_weight'], { emitEvent: false });
        } else {
          node.addControl('remaining_weight', this.fb.control(data['remaining_weight']), { emitEvent: false });
        }
      }

      // Recurse for subdomains
      const subdomainsFormArray = this.getSubdomains(node);
      const subdomainsDataArray =
        (data['sub_domains'] as Record<string, unknown>[] | undefined) ||
        (data['children'] as Record<string, unknown>[] | undefined) ||
        [];
      if (subdomainsFormArray && subdomainsDataArray.length > 0) {
        this.updateNodeIds(subdomainsFormArray, subdomainsDataArray);
      }

      // Recurse for questions
      const questionsFormArray = this.getQuestions(node);
      const questionsDataArray = (data['questions'] as Record<string, unknown>[] | undefined) || [];
      if (questionsFormArray && questionsDataArray.length > 0) {
        questionsFormArray.controls.forEach((qControl) => {
          const qGroup = qControl as FormGroup;
          const qTitle = qGroup.get('text')?.value;
          const qId = qGroup.get('id')?.value;

          const qData = qId
            ? questionsDataArray.find((qd) => qd['id'] === qId)
            : questionsDataArray.find((qd) => qd['text'] === qTitle);

          if (qData) {
            if (qData['id']) {
              if (qGroup.get('id')) {
                if (!qGroup.get('id')?.value) {
                  qGroup.get('id')?.setValue(qData['id'], { emitEvent: false });
                }
              } else {
                qGroup.addControl('id', this.fb.control(qData['id']), { emitEvent: false });
              }
            }

            if (qData['logic_rules'] !== undefined) {
              if (qGroup.get('logic_rules')) {
                qGroup.get('logic_rules')?.setValue(qData['logic_rules'], { emitEvent: false });
              } else {
                qGroup.addControl('logic_rules', new FormControl(qData['logic_rules']), { emitEvent: false });
              }
            }

            if (qData['affected_by_rules'] !== undefined) {
              if (qGroup.get('affected_by_rules')) {
                qGroup.get('affected_by_rules')?.setValue(qData['affected_by_rules'], { emitEvent: false });
              } else {
                qGroup.addControl('affected_by_rules', new FormControl(qData['affected_by_rules']), { emitEvent: false });
              }
            }
          }
        });
      }
    });
  }

  toggleDomainNa(node: FormGroup, isChecked?: boolean) {
    const targetValue = isChecked !== undefined ? isChecked : !!node.get('allow_na')?.value;
    const id = node.get('id')?.value;

    // 1. ALWAYS update UI immediately and synchronously for node and all descendants
    node.get('allow_na')?.setValue(targetValue, { emitEvent: false });
    if (targetValue) {
      this.setDescendantsNaState(node, true, true);
    } else {
      this.setDescendantsNaState(node, false, false);
    }

    // 2. Debounce backend synchronization to avoid racing and duplicate toggles
    if (id) {
      if (this.naDebounceTimers.has(id)) {
        clearTimeout(this.naDebounceTimers.get(id)!.timer);
      }

      const timer = setTimeout(() => {
        this.naDebounceTimers.delete(id);
        this.processNaSync(node, id);
      }, 350);

      this.naDebounceTimers.set(id, { timer, node });
    } else {
      if (this.syncDebounceTimer) {
        clearTimeout(this.syncDebounceTimer);
      }
      this.syncDebounceTimer = setTimeout(() => {
        this.syncDebounceTimer = null;
        void this.syncDomains();
      }, 350);
    }
  }

  private processNaSync(node: FormGroup, id: string | number) {
    if (this.naInFlight.has(id)) {
      // Request already in flight; completion handler will check if another toggle is needed.
      return;
    }

    const currentUiValue = !!node.get('allow_na')?.value;
    const persistedValue = this.persistedNaState.has(id)
      ? this.persistedNaState.get(id)!
      : !currentUiValue;

    // If current UI state equals what backend already has, no network request needed!
    if (currentUiValue === persistedValue) {
      return;
    }

    this.naInFlight.add(id);
    this.wizardData.beginSave();

    const promise = new Promise<boolean>((resolve) => {
      this.surveyService.toggleDomainNa(id).subscribe({
        next: () => {
          this.naInFlight.delete(id);
          const newPersisted = !persistedValue;
          this.persistedNaState.set(id, newPersisted);
          this.lastSyncedSnapshot = structuredClone(this.domains.getRawValue());
          this.wizardData.patchDomains(this.collectDomains(this.domains));
          this.wizardData.endSave(true);

          // Check if user changed UI again while this request was in flight:
          const latestUiValue = !!node.get('allow_na')?.value;
          if (latestUiValue !== newPersisted) {
            this.processNaSync(node, id);
          }
          resolve(true);
        },
        error: (err) => {
          this.naInFlight.delete(id);
          this.wizardData.endSave(false);

          // Rollback: Revert node and all descendants to persisted backend state
          const rollbackValue = this.persistedNaState.get(id) ?? false;
          node.get('allow_na')?.setValue(rollbackValue, { emitEvent: false });
          if (rollbackValue) {
            this.setDescendantsNaState(node, true, true);
          } else {
            this.setDescendantsNaState(node, false, false);
          }

          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail: err?.error?.message || 'Failed to toggle N/A status. Changes reverted.',
          });
          resolve(false);
        },
      });
    });

    this.trackInFlight(promise);
  }

  private setDescendantsNaState(node: FormGroup, isNa: boolean, isDisabled: boolean) {
    const subdomains = this.getSubdomains(node);
    if (!subdomains) return;
    subdomains.controls.forEach((child) => {
      const childGroup = child as FormGroup;
      const ctrl = childGroup.get('allow_na');
      if (ctrl) {
        ctrl.setValue(isNa, { emitEvent: false });
        if (isDisabled) {
          ctrl.disable({ emitEvent: false });
        } else {
          ctrl.enable({ emitEvent: false });
        }
      }
      this.setDescendantsNaState(childGroup, isNa, isDisabled);
    });
  }

  ngOnDestroy() {
    this.unregisterFlush();
    this.naDebounceTimers.forEach((entry) => clearTimeout(entry.timer));
    this.naDebounceTimers.clear();
    this.asksDeptDebounceTimers.forEach((entry) => clearTimeout(entry.timer));
    this.asksDeptDebounceTimers.clear();
    if (this.syncDebounceTimer) {
      clearTimeout(this.syncDebounceTimer);
      this.syncDebounceTimer = null;
    }
  }

  toggleAsksDepartment(node: FormGroup, isChecked?: boolean) {
    const targetValue = isChecked !== undefined ? isChecked : !!node.get('asks_department')?.value;
    const id = node.get('id')?.value;

    // 1. ALWAYS update UI immediately and synchronously for node, siblings, and all their descendants
    node.get('asks_department')?.setValue(targetValue, { emitEvent: false });
    if (targetValue) {
      this.setSiblingsAndDescendantsAsksDeptState(node, true, true);
    } else {
      this.setSiblingsAndDescendantsAsksDeptState(node, false, false);
    }

    // 2. Debounce backend synchronization to avoid racing and duplicate toggles
    if (id) {
      if (this.asksDeptDebounceTimers.has(id)) {
        clearTimeout(this.asksDeptDebounceTimers.get(id)!.timer);
      }

      const timer = setTimeout(() => {
        this.asksDeptDebounceTimers.delete(id);
        this.processAsksDeptSync(node, id);
      }, 350);

      this.asksDeptDebounceTimers.set(id, { timer, node });
    } else {
      if (this.syncDebounceTimer) {
        clearTimeout(this.syncDebounceTimer);
      }
      this.syncDebounceTimer = setTimeout(() => {
        this.syncDebounceTimer = null;
        void this.syncDomains();
      }, 350);
    }
  }

  private processAsksDeptSync(node: FormGroup, id: string | number) {
    if (this.asksDeptInFlight.has(id)) {
      return;
    }

    const currentUiValue = !!node.get('asks_department')?.value;
    const persistedValue = this.persistedAsksDeptState.has(id)
      ? this.persistedAsksDeptState.get(id)!
      : !currentUiValue;

    if (currentUiValue === persistedValue) {
      return;
    }

    this.asksDeptInFlight.add(id);
    this.wizardData.beginSave();

    const promise = new Promise<boolean>((resolve) => {
      this.surveyService.toggleAsksDepartment(id).subscribe({
        next: () => {
          this.asksDeptInFlight.delete(id);
          const newPersisted = !persistedValue;
          this.syncPersistedAsksDeptState(node, id, newPersisted);
          this.lastSyncedSnapshot = structuredClone(this.domains.getRawValue());
          this.wizardData.patchDomains(this.collectDomains(this.domains));
          this.wizardData.endSave(true);

          const latestUiValue = !!node.get('asks_department')?.value;
          if (latestUiValue !== newPersisted) {
            this.processAsksDeptSync(node, id);
          }
          resolve(true);
        },
        error: (err) => {
          this.asksDeptInFlight.delete(id);
          this.wizardData.endSave(false);

          // Rollback: Revert node, siblings, and all their descendants to persisted backend state
          const rollbackValue = this.persistedAsksDeptState.get(id) ?? false;
          node.get('asks_department')?.setValue(rollbackValue, { emitEvent: false });
          this.setDescendantsAsksDeptState(node, rollbackValue, rollbackValue);

          const parentArray = node.parent;
          if (parentArray instanceof FormArray && parentArray !== this.domains) {
            parentArray.controls.forEach((sibling) => {
              if (sibling === node) return;
              const siblingGroup = sibling as FormGroup;
              const siblingId = siblingGroup.get('id')?.value;
              const siblingRollback =
                siblingId && this.persistedAsksDeptState.has(siblingId)
                  ? this.persistedAsksDeptState.get(siblingId)!
                  : rollbackValue;
              siblingGroup.get('asks_department')?.setValue(siblingRollback, { emitEvent: false });
              this.setDescendantsAsksDeptState(siblingGroup, siblingRollback, siblingRollback);
            });
          }

          this.messageService.add({
            severity: 'error',
            summary: 'Error',
            detail:
              err?.error?.message || 'Failed to toggle asks department status. Changes reverted.',
          });
          resolve(false);
        },
      });
    });

    this.trackInFlight(promise);
  }

  private syncPersistedAsksDeptState(node: FormGroup, id: string | number, value: boolean) {
    this.persistedAsksDeptState.set(id, value);
    this.setDescendantsPersistedAsksDeptState(node, value);

    const parentArray = node.parent;
    if (parentArray instanceof FormArray && parentArray !== this.domains) {
      parentArray.controls.forEach((sibling) => {
        if (sibling === node) return;
        const siblingGroup = sibling as FormGroup;
        const siblingId = siblingGroup.get('id')?.value;
        if (siblingId) {
          this.persistedAsksDeptState.set(siblingId, value);
        }
        this.setDescendantsPersistedAsksDeptState(siblingGroup, value);
      });
    }
  }

  private setDescendantsPersistedAsksDeptState(node: FormGroup, value: boolean) {
    const subdomains = this.getSubdomains(node);
    if (!subdomains) return;
    subdomains.controls.forEach((child) => {
      const childGroup = child as FormGroup;
      const childId = childGroup.get('id')?.value;
      if (childId) {
        this.persistedAsksDeptState.set(childId, value);
      }
      this.setDescendantsPersistedAsksDeptState(childGroup, value);
    });
  }

  private setSiblingsAndDescendantsAsksDeptState(
    node: FormGroup,
    isAsksDept: boolean,
    isDisabled: boolean,
  ) {
    this.setDescendantsAsksDeptState(node, isAsksDept, isDisabled);

    const parentArray = node.parent;
    if (parentArray instanceof FormArray && parentArray !== this.domains) {
      parentArray.controls.forEach((sibling) => {
        if (sibling === node) return;
        const siblingGroup = sibling as FormGroup;
        const ctrl = siblingGroup.get('asks_department');
        if (ctrl) {
          ctrl.setValue(isAsksDept, { emitEvent: false });
        }
        this.setDescendantsAsksDeptState(siblingGroup, isAsksDept, isDisabled);
      });
    }
  }

  private setDescendantsAsksDeptState(node: FormGroup, isAsksDept: boolean, isDisabled: boolean) {
    const subdomains = this.getSubdomains(node);
    if (!subdomains) return;
    subdomains.controls.forEach((child) => {
      const childGroup = child as FormGroup;
      const ctrl = childGroup.get('asks_department');
      if (ctrl) {
        ctrl.setValue(isAsksDept, { emitEvent: false });
        if (isDisabled) {
          ctrl.disable({ emitEvent: false });
        } else {
          ctrl.enable({ emitEvent: false });
        }
      }
      this.setDescendantsAsksDeptState(childGroup, isAsksDept, isDisabled);
    });
  }

  duplicateDomain(id: string | number) {
    if (id === null || id === undefined || id === '') {
      this.messageService.add({
        severity: 'warn',
        summary: 'Warning',
        detail: 'Please wait for the domain to be saved before duplicating.',
      });
      return;
    }

    this.wizardData.beginSave();
    this.surveyService.duplicateDomain(id).subscribe({
      next: () => {
        this.wizardData.endSave(true);
        this.messageService.add({
          severity: 'success',
          summary: 'Success',
          detail: 'Domain duplicated successfully',
        });
        this.wizardData.reloadSurvey().subscribe();
      },
      error: (err) => {
        this.wizardData.endSave(false);
        this.messageService.add({
          severity: 'error',
          summary: 'Error',
          detail: err?.error?.message || 'Failed to duplicate domain',
        });
      },
    });
  }

  collectDomains(domainsArray: FormArray): Record<string, unknown>[] {
    return domainsArray.controls.map((d, i: number) => {
      const node = d as FormGroup;
      const subdomainsFormArray = this.getSubdomains(node);
      return {
        id: node.get('id')?.value || undefined,
        title: node.get('title')?.value,
        weight: node.get('weight')?.value || 0,
        allow_na: node.get('allow_na')?.value || false,
        asks_department: node.get('asks_department')?.value || false,
        order: i + 1,
        questions: this.getQuestions(node).controls.map((q, qi: number) => {
          const qGroup = q as FormGroup;
          const qVal: Record<string, unknown> = {
            id: qGroup.get('id')?.value || undefined,
            text: qGroup.get('text')?.value,
            description: qGroup.get('description')?.value || '',
            is_scored: qGroup.get('is_scored')?.value ?? true,
            order: qi + 1,
            max_score: qGroup.get('max_score')?.value || 0,
            meta_data: qGroup.get('meta_data')?.value || null,
            type: qGroup.get('type')?.value || 'radio',
          };

          const logicRules = qGroup.get('logic_rules')?.value;
          if (logicRules && Array.isArray(logicRules) && logicRules.length > 0) {
            qVal['logic_rules'] = logicRules;
          } else if (logicRules && !Array.isArray(logicRules)) {
            qVal['logic_rules'] = [logicRules];
          }

          return qVal;
        }),
        sub_domains: this.collectDomains(subdomainsFormArray),
      };
    });
  }

  canAddSubdomain(node: FormGroup): boolean {
    return this.getQuestions(node).length === 0;
  }

  canAddQuestion(node: FormGroup): boolean {
    return this.getSubdomains(node).length === 0;
  }

  prepareAddQuestion(node: FormGroup, breadcrumbs: string[]) {
    this.activeNodeContext.set({ domain: node, breadcrumbs });
    this.resetQuestionForm();
  }

  prepareEditQuestion(node: FormGroup, breadcrumbs: string[], editIndex: number) {
    this.activeNodeContext.set({ domain: node, breadcrumbs, editIndex });

    const qGroup = this.getQuestions(node).at(editIndex) as FormGroup;
    const val = qGroup.value;

    this.resetOptionsAndWeights();
    this.questionForm.patchValue({
      text: val.text,
      description: val.description,
    });

    const metaData = val.meta_data || {};
    const options = metaData.options || [];
    const weights = metaData.weights || {};
    const allowNa = metaData.allow_na || false;

    options.forEach((optText: string) => {
      if (allowNa && optText === 'N/A') {
        this.optionsArray.push(
          this.fb.group({
            text: ['N/A', Validators.required],
            weight: [0],
            isNa: [true],
          }),
        );
      } else {
        const weightValue = weights[optText] !== undefined ? weights[optText] : 0;
        this.optionsArray.push(
          this.fb.group({
            text: [optText, Validators.required],
            weight: [weightValue, this.getOptionWeightValidators()],
            isNa: [false],
          }),
        );
      }
    });

    if (options.length === 0) {
      this.addOption();
    }
  }

  resetQuestionForm() {
    this.questionForm.reset({
      text: '',
      description: '',
    });
    this.resetOptionsAndWeights();
    this.addOption();
  }

  get optionsArray() {
    return this.questionForm.get('options') as FormArray;
  }

  get hasNaOption(): boolean {
    return this.optionsArray.controls.some((ctrl) => ctrl.get('isNa')?.value === true);
  }

  addOption() {
    this.optionsArray.push(
      this.fb.group({
        text: ['', Validators.required],
        weight: [0, this.getOptionWeightValidators()],
        isNa: [false],
      }),
    );
  }

  private getOptionWeightValidators() {
    return this.weightingType() === 'non_graded' ? [] : [Validators.required, Validators.min(0)];
  }

  addNaOption() {
    if (this.hasNaOption) return;
    this.optionsArray.push(
      this.fb.group({
        text: ['N/A', Validators.required],
        weight: [0],
        isNa: [true],
      }),
    );
  }

  removeOption(index: number) {
    if (this.optionsArray.length < 2) return;
    this.optionsArray.removeAt(index);
  }

  resetOptionsAndWeights() {
    this.optionsArray.clear();
  }

  saveQuestionToActiveDomain() {
    const val = this.questionForm.value;
    const optionsMapped: string[] = [];
    const weightsMapped: Record<string, number> = {};
    let maxScore = 0;
    let allowNa = false;

    (val.options as { text: string; isNa?: boolean; weight?: number | null }[]).forEach((opt) => {
      optionsMapped.push(opt.text);
      if (opt.isNa) {
        allowNa = true;
      } else {
        const w = opt.weight !== null && opt.weight !== undefined ? Number(opt.weight) : 0;
        weightsMapped[opt.text] = w;
        if (w > maxScore) {
          maxScore = w;
        }
      }
    });

    const meta_data: {
      options: string[];
      weights: Record<string, number>;
      allow_na: boolean;
    } = {
      options: optionsMapped,
      weights: weightsMapped,
      allow_na: allowNa,
    };

    const questionData = {
      text: val.text,
      description: val.description,
      is_scored: true,
      max_score: maxScore,
      meta_data,
      type: 'radio',
    };

    const ctx = this.activeNodeContext();
    const targetNode = ctx?.domain;
    const editIndex = ctx?.editIndex;

    if (!targetNode) return;

    if (editIndex !== undefined) {
      const qGroup = this.getQuestions(targetNode).at(editIndex) as FormGroup;
      qGroup.patchValue(questionData);
    } else {
      this.getQuestions(targetNode).push(this.createQuestionFormGroup(questionData));
    }

    this.syncDomains();
  }

  clearEditIndexFromContext() {
    const ctx = this.activeNodeContext();
    if (!ctx) return;
    this.activeNodeContext.set({
      domain: ctx.domain,
      breadcrumbs: ctx.breadcrumbs,
      editIndex: undefined,
    });
  }

  private mapFormGroupToTreeNode(node: FormGroup, breadcrumbs: string[], level: number): TreeNode {
    const subdomains = this.getSubdomains(node);
    const title = node.get('title')?.value || 'Untitled';
    const id = node.get('id')?.value;
    const treeNode: TreeNode & { searchTitle?: string } = {
      key: id
        ? `node_${id}`
        : `node_level_${level}_${title}_${Math.random().toString(36).substring(7)}`,
      label: title,
      data: { formGroup: node, breadcrumbs },
      selectable: subdomains.length === 0,
      searchTitle: title,
    };

    if (subdomains.length > 0) {
      treeNode.children = subdomains.controls.map((sd) => {
        const sdGroup = sd as FormGroup;
        const sdTitle = sdGroup.get('title')?.value || 'Untitled';
        return this.mapFormGroupToTreeNode(sdGroup, [...breadcrumbs, sdTitle], level + 1);
      });
    }

    return treeNode;
  }

  readonly allQuestionsFlat = computed(() => {
    this.formValue(); // Track form changes
    const result: {
      question: Record<string, unknown>;
      breadcrumbs: string[];
      domainNode: FormGroup;
      questionIndex: number;
    }[] = [];
    this.collectQuestionsRecursive(this.domains, [], result);
    return result;
  });

  private collectQuestionsRecursive(
    domainsArray: FormArray,
    parentBreadcrumbs: string[],
    result: {
      question: Record<string, unknown>;
      breadcrumbs: string[];
      domainNode: FormGroup;
      questionIndex: number;
    }[],
  ) {
    domainsArray.controls.forEach((d) => {
      const node = d as FormGroup;
      const title = node.get('title')?.value || 'Untitled';
      const breadcrumbs = [...parentBreadcrumbs, title];
      const questions = this.getQuestions(node);
      const subdomains = this.getSubdomains(node);

      questions.controls.forEach((q, qi) => {
        result.push({
          question: q.value,
          breadcrumbs,
          domainNode: node,
          questionIndex: qi,
        });
      });

      if (subdomains.length > 0) {
        this.collectQuestionsRecursive(subdomains, breadcrumbs, result);
      }
    });
  }

  getMaxQuestionScore(weights: Record<string, number> | null | undefined): number {
    if (!weights) return 0;
    const max: number = Math.max(...Object.values(weights));
    return max || 0;
  }
}
