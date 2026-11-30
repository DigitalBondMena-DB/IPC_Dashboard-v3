import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection, signal } from '@angular/core';
import { Router, ActivatedRoute } from '@angular/router';
import { FormBuilder, FormGroup, FormArray } from '@angular/forms';
import { StructureTreeComponent } from './structure-tree.component';
import { SurveyStructureStateService } from '../../survey-structure.state';

describe('StructureTreeComponent', () => {
  let component: StructureTreeComponent;
  let fixture: ComponentFixture<StructureTreeComponent>;
  let mockState: any;
  let mockRouter: jasmine.SpyObj<Router>;
  let mockRoute: any;
  let fb: FormBuilder;

  beforeEach(async () => {
    fb = new FormBuilder();

    const mockDomainsArray = fb.array([]);

    mockState = {
      domains: mockDomainsArray,
      isLoaded: signal(true),
      weightingType: signal('question_count'),
      isStructureValid: signal(true),
      structureForm: fb.group({ domains: mockDomainsArray }),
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
    mockRoute = {};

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
      component.onDuplicate(node, 0, 0);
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

    it('should navigate to graded-review when structure is valid', () => {
      mockState.isStructureValid.set(true);
      component.goToConfirmation();
      expect(mockRouter.navigate).toHaveBeenCalledWith(['../graded-review'], {
        relativeTo: mockRoute,
      });
    });

    it('should not navigate to graded-review when structure is invalid', () => {
      mockState.isStructureValid.set(false);
      component.goToConfirmation();
      expect(mockRouter.navigate).not.toHaveBeenCalled();
    });
  });
});
