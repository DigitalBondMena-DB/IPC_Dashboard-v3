import { Component, computed, ElementRef, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, ActivatedRoute } from '@angular/router';
import { ReactiveFormsModule, FormsModule, FormGroup, FormArray } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { TooltipModule } from 'primeng/tooltip';
import {
  LucideAngularModule,
  Plus,
  Trash2,
  ChevronUp,
  LayoutGrid,
  Pencil,
  Copy,
  TriangleAlert,
} from 'lucide-angular';
import { SurveyStructureStateService } from '../../survey-structure.state';
import { BCheckboxComponent } from '@/shared/components/b-checkbox/b-checkbox.component';

export interface WeightWarningItem {
  type: 'overall' | 'domain';
  badge?: string;
  label: string;
  currentTotal: number;
  remaining: number;
  focusPath: string;
  focusNode: FormGroup;
  ancestors: FormGroup[];
}

@Component({
  selector: 'app-structure-tree',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    LucideAngularModule,
    TooltipModule,
    BCheckboxComponent,
  ],
  templateUrl: './structure-tree.component.html',
  styleUrl: '../../survey-structure.component.css'
})
export class StructureTreeComponent {
  readonly state = inject(SurveyStructureStateService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly elementRef = inject(ElementRef<HTMLElement>);

  readonly plusIcon = Plus;
  readonly trashIcon = Trash2;
  readonly chevronUpIcon = ChevronUp;
  readonly domainIcon = LayoutGrid;
  readonly pencilIcon = Pencil;
  readonly copyIcon = Copy;
  readonly alertIcon = TriangleAlert;

  readonly focusedWeightNode = signal<FormGroup | null>(null);
  readonly showWeightWarningModal = signal(false);
  private readonly weightInputTick = signal(0);
  private readonly formValueSignal = toSignal(this.state.structureForm.valueChanges, {
    initialValue: null,
  });

  readonly weightWarnings = computed<WeightWarningItem[]>(() => {
    this.formValueSignal();
    this.weightInputTick();
    if (this.weightingType() !== 'manual' || this.domains.length === 0) {
      return [];
    }

    const warnings: WeightWarningItem[] = [];
    const rootSum = this.sumWeights(this.domains);
    const rootRemaining = Math.round((100 - rootSum) * 100) / 100;
    if (rootRemaining !== 0) {
      warnings.push({
        type: 'overall',
        label: 'Overall Domains',
        currentTotal: Math.round(rootSum * 100) / 100,
        remaining: rootRemaining,
        focusPath: '0',
        focusNode: this.domains.at(0) as FormGroup,
        ancestors: [],
      });
    }

    this.collectDomainWeightWarnings(this.domains, [], [], warnings);
    return warnings;
  });

  get domains() {
    return this.state.domains;
  }

  isLoaded = this.state.isLoaded;
  loadError = this.state.loadError;
  isPreview = this.state.isPreview;
  weightingType = this.state.weightingType;
  isStructureValid = this.state.isStructureValid;

  retryLoad() {
    this.state.retryLoad();
  }

  addDomain() {
    this.state.addDomain();
  }

  removeDomain(index: number) {
    this.state.removeDomain(index);
  }

  toggleNode(node: FormGroup) {
    this.state.toggleNode(node);
  }

  getSubdomains(node: FormGroup) {
    return this.state.getSubdomains(node);
  }

  getQuestions(node: FormGroup) {
    return this.state.getQuestions(node);
  }

  addSubdomain(node: FormGroup) {
    this.state.addSubdomain(node);
  }

  removeSubdomain(parent: FormGroup, index: number) {
    this.state.removeSubdomain(parent, index);
  }

  onNodeBlur(node: FormGroup) {
    this.state.onNodeBlur(node);
  }

  onWeightFocus(node: FormGroup) {
    this.focusedWeightNode.set(node);
  }

  onWeightInput() {
    this.weightInputTick.update((v) => v + 1);
  }

  onWeightBlur(node: FormGroup) {
    if (this.focusedWeightNode() === node) {
      this.focusedWeightNode.set(null);
    }
    this.onNodeBlur(node);
    this.weightInputTick.update((v) => v + 1);
  }

  isWeightFocused(node: FormGroup): boolean {
    return this.focusedWeightNode() === node;
  }

  getRemainingWeight(node: FormGroup): number {
    this.weightInputTick();
    return this.state.getRemainingWeight(node);
  }

  focusIncompleteDomain(warning: WeightWarningItem) {
    warning.ancestors.forEach((ancestor) => {
      ancestor.get('isExpanded')?.setValue(true);
    });
    this.focusedWeightNode.set(warning.focusNode);
    this.weightInputTick.update((v) => v + 1);

    setTimeout(() => {
      const inputEl = this.elementRef.nativeElement.querySelector(
        `input[data-weight-path="${warning.focusPath}"]`,
      ) as HTMLInputElement | null;
      if (inputEl) {
        inputEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
        inputEl.focus();
      }
    }, 0);
  }

  private sumWeights(arr: FormArray): number {
    return arr.controls.reduce((sum, ctrl) => {
      const val = Number(ctrl.get('weight')?.value);
      return sum + (Number.isFinite(val) && val > 0 ? val : 0);
    }, 0);
  }

  private collectDomainWeightWarnings(
    arr: FormArray,
    pathIds: number[],
    ancestors: FormGroup[],
    warnings: WeightWarningItem[],
  ) {
    arr.controls.forEach((ctrl, index) => {
      const node = ctrl as FormGroup;
      const subdomains = this.getSubdomains(node);
      if (subdomains && subdomains.length > 0) {
        const subSum = this.sumWeights(subdomains);
        const subRemaining = Math.round((100 - subSum) * 100) / 100;
        if (subRemaining !== 0) {
          const level = pathIds.length;
          const badge = this.createBadge(level, index, pathIds);
          const title = node.get('title')?.value?.trim();
          warnings.push({
            type: 'domain',
            badge,
            label: title || badge,
            currentTotal: Math.round(subSum * 100) / 100,
            remaining: subRemaining,
            focusPath: pathIds.concat(index, 0).join('-'),
            focusNode: subdomains.at(0) as FormGroup,
            ancestors: [...ancestors, node],
          });
        }
        this.collectDomainWeightWarnings(
          subdomains,
          pathIds.concat(index),
          [...ancestors, node],
          warnings,
        );
      }
    });
  }

  syncDomains() {
    this.state.syncDomains();
  }

  toggleDomainNa(node: FormGroup, isChecked?: boolean) {
    this.state.toggleDomainNa(node, isChecked);
  }

  toggleAsksDepartment(node: FormGroup, isChecked?: boolean) {
    this.state.toggleAsksDepartment(node, isChecked);
  }

  canAddSubdomain(node: FormGroup): boolean {
    return this.state.canAddSubdomain(node);
  }

  canAddQuestion(node: FormGroup): boolean {
    return this.state.canAddQuestion(node);
  }

  prepareAddQuestion(node: FormGroup, breadcrumbs: string[]) {
    this.state.prepareAddQuestion(node, breadcrumbs);
    this.router.navigate(['../graded'], { relativeTo: this.route, queryParams: { from: 'tree' } });
  }

  prepareEditQuestion(node: FormGroup, breadcrumbs: string[], editIndex: number) {
    this.state.prepareEditQuestion(node, breadcrumbs, editIndex);
    this.router.navigate(['../graded'], { relativeTo: this.route, queryParams: { from: 'tree' } });
  }

  async goToConfirmation() {
    if (this.isPreview()) {
      if (this.state.surveyId()) {
        this.router.navigate(['/survey/preview', this.state.surveyId(), 'conditional-logic']);
      }
      return;
    }
    if (!this.isStructureValid()) {
      return;
    }
    if (this.weightWarnings().length > 0) {
      this.showWeightWarningModal.set(true);
      return;
    }
    const ok = await this.state.flushPendingChanges();
    if (ok) {
      this.router.navigate(['../graded-review'], { relativeTo: this.route });
    }
  }

  async confirmProceedToNextStep() {
    this.showWeightWarningModal.set(false);
    const ok = await this.state.flushPendingChanges();
    if (ok) {
      this.router.navigate(['../graded-review'], { relativeTo: this.route });
    }
  }

  cancelProceedToNextStep() {
    this.showWeightWarningModal.set(false);
  }

  createBadge(level: number, index: number, pathIds: number[] = []): string {
    if (level === 0) return `D${index + 1}`;
    let badge = `D${(pathIds[0] !== undefined ? pathIds[0] : 0) + 1}`;
    if (level >= 1) {
      const sIndex = level === 1 ? index : pathIds[1];
      badge += `-S${(sIndex !== undefined ? sIndex : 0) + 1}`;
    }
    if (level >= 2) {
      for (let i = 2; i < level; i++) {
        badge += `-${(pathIds[i] !== undefined ? pathIds[i] : 0) + 1}`;
      }
      badge += `-${index + 1}`;
    }
    return badge;
  }
  onDuplicate(node: FormGroup) {
    const id = node.get('id')?.value;
    this.state.duplicateDomain(id);
  }
}
