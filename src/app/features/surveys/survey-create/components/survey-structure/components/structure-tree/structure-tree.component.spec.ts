import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal, WritableSignal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, FormArray } from '@angular/forms';
import { StructureTreeComponent } from './structure-tree.component';
import { SurveyStructureStateService } from '../../survey-structure.state';

interface MockStructureState {
  domains: FormArray;
  isLoaded: WritableSignal<boolean>;
  loadError: WritableSignal<string | null>;
  weightingType: WritableSignal<'manual' | 'question_count' | 'non_graded'>;
  isStructureValid: WritableSignal<boolean>;
  structureForm: FormGroup;
  retryLoad: jasmine.Spy;
  flushPendingChanges: jasmine.Spy;
  addDomain: jasmine.Spy;
  removeDomain: jasmine.Spy;
  toggleNode: jasmine.Spy;
  getSubdomains: jasmine.Spy;
  getQuestions: jasmine.Spy;
  addSubdomain: jasmine.Spy;
  removeSubdomain: jasmine.Spy;
  onNodeBlur: jasmine.Spy;
  getRemainingWeight: jasmine.Spy;
  syncDomains: jasmine.Spy;
  toggleDomainNa: jasmine.Spy;
  toggleAsksDepartment: jasmine.Spy;
  canAddSubdomain: jasmine.Spy;
  canAddQuestion: jasmine.Spy;
  prepareAddQuestion: jasmine.Spy;
  prepareEditQuestion: jasmine.Spy;
  duplicateDomain: jasmine.Spy;
}

describe('StructureTreeComponent', () => {
  let component: StructureTreeComponent;
  let fixture: ComponentFixture<StructureTreeComponent>;
  let mockState: MockStructureState;
  let mockRouter: jasmine.SpyObj<Router>;
  let mockRoute: ActivatedRoute;
  let fb: FormBuilder;

  beforeEach(async () => {
    fb = new FormBuilder();

    const mockDomainsArray = fb.array([]);

    mockState = {
      domains: mockDomainsArray,
      isLoaded: signal(true),
      loadError: signal(null),
      weightingType: signal('question_count'),
      isStructureValid: signal(true),
      structureForm: fb.group({ domains: mockDomainsArray }),
      retryLoad: jasmine.createSpy('retryLoad'),
      flushPendingChanges: jasmine.createSpy('flushPendingChanges').and.resolveTo(true),
      addDomain: jasmine.createSpy('addDomain'),
      removeDomain: jasmine.createSpy('removeDomain'),
      toggleNode: jasmine.createSpy('toggleNode'),
      getSubdomains: jasmine.createSpy('getSubdomains').and.callFake((node: FormGroup) => {
        return (node.get('sub_domains') as FormArray) || fb.array([]);
      }),
      getQuestions: jasmine.createSpy('getQuestions').and.callFake((node: FormGroup) => {
        return (node.get('questions') as FormArray) || fb.array([]);
      }),
      addSubdomain: jasmine.createSpy('addSubdomain'),
      removeSubdomain: jasmine.createSpy('removeSubdomain'),
      onNodeBlur: jasmine.createSpy('onNodeBlur'),
      getRemainingWeight: jasmine.createSpy('getRemainingWeight').and.returnValue(0),
      syncDomains: jasmine.createSpy('syncDomains'),
      toggleDomainNa: jasmine.createSpy('toggleDomainNa'),
      toggleAsksDepartment: jasmine.createSpy('toggleAsksDepartment'),
      canAddSubdomain: jasmine.createSpy('canAddSubdomain').and.returnValue(true),
      canAddQuestion: jasmine.createSpy('canAddQuestion').and.returnValue(true),
      prepareAddQuestion: jasmine.createSpy('prepareAddQuestion'),
      prepareEditQuestion: jasmine.createSpy('prepareEditQuestion'),
      duplicateDomain: jasmine.createSpy('duplicateDomain'),
    };

    mockRouter = jasmine.createSpyObj('Router', ['navigate']);
    mockRoute = {} as ActivatedRoute;

    await TestBed.configureTestingModule({
      imports: [StructureTreeComponent],
      providers: [
        provideZonelessChangeDetection(),
        { provide: SurveyStructureStateService, useValue: mockState },
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockRoute },
      ],
    }).compileComponents();

    fixture = TestBed.createComponent(StructureTreeComponent);
    component = fixture.componentInstance;
  });

  it('should create the component', () => {
    expect(component).toBeTruthy();
  });

  describe('Badge Generation (createBadge)', () => {
    it('should create D1, D2 badges for level 0', () => {
      expect(component.createBadge(0, 0, [])).toBe('D1');
      expect(component.createBadge(0, 1, [])).toBe('D2');
      expect(component.createBadge(0, 4, [])).toBe('D5');
    });

    it('should create D1-S1, D1-S2 badges for level 1', () => {
      expect(component.createBadge(1, 0, [0])).toBe('D1-S1');
      expect(component.createBadge(1, 1, [0])).toBe('D1-S2');
      expect(component.createBadge(1, 0, [2])).toBe('D3-S1');
    });

    it('should create D1-S1-1 badges for level 2', () => {
      expect(component.createBadge(2, 0, [0, 0])).toBe('D1-S1-1');
      expect(component.createBadge(2, 2, [1, 3])).toBe('D2-S4-3');
    });
  });

  describe('User Actions Delegation', () => {
    it('should delegate addDomain to state', () => {
      component.addDomain();
      expect(mockState.addDomain).toHaveBeenCalled();
    });

    it('should delegate removeDomain to state', () => {
      component.removeDomain(2);
      expect(mockState.removeDomain).toHaveBeenCalledWith(2);
    });

    it('should delegate toggleNode to state', () => {
      const node = fb.group({ isExpanded: [false] });
      component.toggleNode(node);
      expect(mockState.toggleNode).toHaveBeenCalledWith(node);
    });

    it('should delegate addSubdomain to state', () => {
      const node = fb.group({});
      component.addSubdomain(node);
      expect(mockState.addSubdomain).toHaveBeenCalledWith(node);
    });

    it('should delegate removeSubdomain to state', () => {
      const parent = fb.group({});
      component.removeSubdomain(parent, 1);
      expect(mockState.removeSubdomain).toHaveBeenCalledWith(parent, 1);
    });

    it('should delegate toggleDomainNa with boolean event to state', () => {
      const node = fb.group({ id: [99], allow_na: [false] });
      component.toggleDomainNa(node, true);
      expect(mockState.toggleDomainNa).toHaveBeenCalledWith(node, true);

      component.toggleDomainNa(node, false);
      expect(mockState.toggleDomainNa).toHaveBeenCalledWith(node, false);
    });

    it('should delegate toggleAsksDepartment with boolean event to state', () => {
      const node = fb.group({ id: [99], asks_department: [false] });
      component.toggleAsksDepartment(node, true);
      expect(mockState.toggleAsksDepartment).toHaveBeenCalledWith(node, true);

      component.toggleAsksDepartment(node, false);
      expect(mockState.toggleAsksDepartment).toHaveBeenCalledWith(node, false);
    });

    it('should delegate onDuplicate to state', () => {
      const node = fb.group({ id: [77] });
      component.onDuplicate(node);
      expect(mockState.duplicateDomain).toHaveBeenCalledWith(77);
    });
  });

  describe('Navigation', () => {
    it('should navigate to graded question add', () => {
      const node = fb.group({ title: ['Domain 1'] });
      component.prepareAddQuestion(node, ['Domain 1']);

      expect(mockState.prepareAddQuestion).toHaveBeenCalledWith(node, ['Domain 1']);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded'], {
        relativeTo: mockRoute,
        queryParams: { from: 'tree' },
      });
    });

    it('should navigate to graded question edit', () => {
      const node = fb.group({ title: ['Domain 1'] });
      component.prepareEditQuestion(node, ['Domain 1'], 2);

      expect(mockState.prepareEditQuestion).toHaveBeenCalledWith(node, ['Domain 1'], 2);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded'], {
        relativeTo: mockRoute,
        queryParams: { from: 'tree' },
      });
    });

    it('should navigate to graded-review when structure is valid', async () => {
      mockState.isStructureValid.set(true);
      await component.goToConfirmation();
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded-review'], {
        relativeTo: mockRoute,
      });
    });

    it('should not navigate to graded-review when structure is invalid', async () => {
      mockState.isStructureValid.set(false);
      await component.goToConfirmation();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });

  describe('Manual Weight Focus & Remaining Display', () => {
    it('should show remaining percentage under input only when focused, turn red if exceeded, and hide on blur', () => {
      mockState.weightingType.set('manual');
      const d1 = fb.group({
        id: [1],
        title: ['Domain 1'],
        weight: [40],
        lastWeight: [40],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([]),
      });
      const d2 = fb.group({
        id: [2],
        title: ['Domain 2'],
        weight: [30],
        lastWeight: [30],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([]),
      });
      (mockState.domains as FormArray).push(d1);
      (mockState.domains as FormArray).push(d2);

      mockState.getRemainingWeight.and.callFake((node: FormGroup) => {
        const siblings = (node.parent as FormArray).controls;
        const total = siblings.reduce((s, c) => s + Number(c.get('weight')?.value || 0), 0);
        return 100 - total;
      });

      fixture.detectChanges();

      // Not focused: Remaining label should not be rendered
      expect(fixture.nativeElement.textContent).not.toContain('Remaining:');

      const weightInputs: NodeListOf<HTMLInputElement> =
        fixture.nativeElement.querySelectorAll('input[type="number"]');
      expect(weightInputs.length).toBe(2);

      // Focus first domain weight input -> shows Remaining: 30% in green
      weightInputs[0].dispatchEvent(new FocusEvent('focus'));
      fixture.detectChanges();

      let remainingEl: HTMLElement | null =
        fixture.nativeElement.querySelector('span.text-green-600');
      expect(remainingEl).toBeTruthy();
      expect(remainingEl?.textContent?.trim()).toBe('Remaining: 30%');

      // Type value exceeding limit -> shows Remaining: -10% in red
      d1.get('weight')?.setValue(80);
      weightInputs[0].dispatchEvent(new Event('input'));
      fixture.detectChanges();

      remainingEl = fixture.nativeElement.querySelector('span.text-red-500');
      expect(remainingEl).toBeTruthy();
      expect(remainingEl?.textContent?.trim()).toBe('Remaining: -10%');

      // Blur -> hides Remaining label and calls onNodeBlur
      weightInputs[0].dispatchEvent(new FocusEvent('blur'));
      fixture.detectChanges();

      expect(fixture.nativeElement.textContent).not.toContain('Remaining:');
      expect(mockState.onNodeBlur).toHaveBeenCalledWith(d1);
    });

    it('should show warnings for incomplete overall and subdomain weights, expand & focus on link click, and confirm before Next Step', async () => {
      mockState.weightingType.set('manual');
      mockState.isStructureValid.set(true);

      const sub1 = fb.group({
        id: [11],
        title: ['Sub 1'],
        weight: [60],
        lastWeight: [60],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([]),
      });
      const d1 = fb.group({
        id: [1],
        title: ['Domain 1'],
        weight: [40],
        lastWeight: [40],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [false], // collapsed initially!
        questions: fb.array([]),
        sub_domains: fb.array([sub1]),
      });
      const d2 = fb.group({
        id: [2],
        title: ['Domain 2'],
        weight: [30],
        lastWeight: [30],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([]),
      });

      (mockState.domains as FormArray).push(d1);
      (mockState.domains as FormArray).push(d2);
      fixture.detectChanges();

      const warnings = component.weightWarnings();
      expect(warnings.length).toBe(2);
      expect(warnings[0].type).toBe('overall');
      expect(warnings[0].remaining).toBe(30);
      expect(warnings[1].type).toBe('domain');
      expect(warnings[1].badge).toBe('D1');
      expect(warnings[1].remaining).toBe(40);

      expect(fixture.nativeElement.textContent).toContain('Overall domains weight is incomplete');
      expect(fixture.nativeElement.textContent).toContain('D1');
      expect(fixture.nativeElement.textContent).toContain('Domain 1');

      // Clicking "Open & Fix" expands collapsed Domain 1 and focuses sub1's weight input
      const fixButtons = Array.from(
        fixture.nativeElement.querySelectorAll('button'),
      ) as HTMLButtonElement[];
      const openAndFixBtn = fixButtons.find((b) => b.textContent?.trim() === 'Open & Fix');
      expect(openAndFixBtn).toBeTruthy();

      openAndFixBtn!.click();
      fixture.detectChanges();

      expect(d1.get('isExpanded')?.value).toBe(true);
      expect(component.isWeightFocused(sub1)).toBe(true);

      // Clicking Next Step opens warning modal instead of navigating immediately
      await component.goToConfirmation();
      fixture.detectChanges();
      expect(component.showWeightWarningModal()).toBe(true);
      expect(mockRouter.navigate).not.toHaveBeenCalled();

      // Cancel closes modal without navigating
      component.cancelProceedToNextStep();
      expect(component.showWeightWarningModal()).toBe(false);
      expect(mockRouter.navigate).not.toHaveBeenCalled();

      // Confirm navigates normally
      await component.goToConfirmation();
      await component.confirmProceedToNextStep();
      expect(component.showWeightWarningModal()).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded-review'], {
        relativeTo: mockRoute,
      });
    });

    it('should navigate directly when all domain and subdomain weights sum to 100%', async () => {
      mockState.weightingType.set('manual');
      mockState.isStructureValid.set(true);

      const sub1 = fb.group({
        id: [11],
        title: ['Sub 1'],
        weight: [100],
        lastWeight: [100],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([]),
      });
      const d1 = fb.group({
        id: [1],
        title: ['Domain 1'],
        weight: [100],
        lastWeight: [100],
        allow_na: [false],
        asks_department: [false],
        isExpanded: [true],
        questions: fb.array([]),
        sub_domains: fb.array([sub1]),
      });
      (mockState.domains as FormArray).push(d1);
      fixture.detectChanges();

      expect(component.weightWarnings().length).toBe(0);

      await component.goToConfirmation();
      expect(component.showWeightWarningModal()).toBe(false);
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded-review'], {
        relativeTo: mockRoute,
      });
    });
  });
});
