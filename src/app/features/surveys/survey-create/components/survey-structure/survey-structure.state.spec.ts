import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { FormGroup, ReactiveFormsModule } from '@angular/forms';
import { MessageService } from 'primeng/api';
import { SurveyService } from '@features/surveys/services/survey.service';
import { SurveyWizardDataService } from '@features/surveys/services/survey-wizard-data.service';
import { SurveyStructureStateService } from './survey-structure.state';
import { of, throwError } from 'rxjs';

describe('SurveyStructureStateService', () => {
  let service: SurveyStructureStateService;
  let wizardData: SurveyWizardDataService;
  let mockSurveyService: jasmine.SpyObj<SurveyService>;
  let mockMessageService: jasmine.SpyObj<MessageService>;

  beforeEach(() => {
    jasmine.clock().install();

    mockSurveyService = jasmine.createSpyObj('SurveyService', [
      'fetchSurveyById',
      'updateSurvey',
      'toggleDomainNa',
      'toggleAsksDepartment',
      'duplicateDomain',
    ]);
    mockSurveyService.fetchSurveyById.and.returnValue(
      of({ id: 'survey-42', title: 'Test Survey', weighting_type: 'question_count', domains: [] }),
    );
    mockSurveyService.updateSurvey.and.returnValue(of({ data: { domains: [] } }));
    mockSurveyService.toggleDomainNa.and.returnValue(of({ message: 'Success' }));
    mockSurveyService.duplicateDomain.and.returnValue(of({ message: 'Duplicated' }));

    mockMessageService = jasmine.createSpyObj('MessageService', ['add']);

    const mockActivatedRoute = {
      snapshot: {
        paramMap: {
          get: (key: string) => (key === 'id' ? 'survey-42' : null),
        },
      },
      parent: null,
    };

    TestBed.configureTestingModule({
      imports: [ReactiveFormsModule],
      providers: [
        provideZonelessChangeDetection(),
        SurveyWizardDataService,
        SurveyStructureStateService,
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
        { provide: SurveyService, useValue: mockSurveyService },
        { provide: MessageService, useValue: mockMessageService },
      ],
    });

    wizardData = TestBed.inject(SurveyWizardDataService);
    service = TestBed.inject(SurveyStructureStateService);
  });

  afterEach(() => {
    service.ngOnDestroy();
    wizardData.resetSession();
    jasmine.clock().uninstall();
  });

  describe('Initialization & Structure Creation', () => {
    it('should initialize with surveyId from route', () => {
      expect(service.surveyId()).toBe('survey-42');
      expect(mockSurveyService.fetchSurveyById).toHaveBeenCalledWith('survey-42');
    });

    it('should create an empty domain with default title via addDomain', () => {
      expect(service.domains.length).toBe(0);
      service.addDomain();
      expect(service.domains.length).toBe(1);
      const domain = service.domains.at(0) as FormGroup;
      expect(domain.get('title')?.value).toBe('Domain 1');
      expect(domain.get('allow_na')?.value).toBe(false);
      expect(domain.get('allow_na')?.disabled).toBe(false);
    });

    it('should patch domains from server data with nested subdomains', () => {
      const mockDomains = [
        {
          id: 1,
          title: 'Domain A',
          allow_na: false,
          sub_domains: [
            { id: 11, title: 'Sub A1', allow_na: false, sub_domains: [] },
            { id: 12, title: 'Sub A2', allow_na: true, sub_domains: [] },
          ],
        },
      ];

      service.patchDomains(mockDomains);

      expect(service.domains.length).toBe(1);
      const domainA = service.domains.at(0) as FormGroup;
      expect(domainA.get('title')?.value).toBe('Domain A');
      expect(domainA.get('allow_na')?.value).toBe(false);
      expect(domainA.get('allow_na')?.disabled).toBe(false);

      const subdomains = service.getSubdomains(domainA);
      expect(subdomains.length).toBe(2);

      const subA1 = subdomains.at(0) as FormGroup;
      expect(subA1.get('allow_na')?.value).toBe(false);
      expect(subA1.get('allow_na')?.disabled).toBe(false);

      const subA2 = subdomains.at(1) as FormGroup;
      expect(subA2.get('allow_na')?.value).toBe(true);
      expect(subA2.get('allow_na')?.disabled).toBe(false);
    });

    it('should inherit allow_na and disabled state when parent domain is allow_na = true', () => {
      const mockDomains = [
        {
          id: 1,
          title: 'Domain Parent NA',
          allow_na: true,
          sub_domains: [
            {
              id: 11,
              title: 'Subchild 1',
              allow_na: false, // Even if server had false, parent is NA
              sub_domains: [
                { id: 111, title: 'Grandchild 1', allow_na: false, sub_domains: [] },
              ],
            },
          ],
        },
      ];

      service.patchDomains(mockDomains);

      const parent = service.domains.at(0) as FormGroup;
      expect(parent.get('allow_na')?.value).toBe(true);
      expect(parent.get('allow_na')?.disabled).toBe(false); // Parent itself is enabled

      const child = service.getSubdomains(parent).at(0) as FormGroup;
      expect(child.get('allow_na')?.value).toBe(true);
      expect(child.get('allow_na')?.disabled).toBe(true); // Child must be disabled

      const grandchild = service.getSubdomains(child).at(0) as FormGroup;
      expect(grandchild.get('allow_na')?.value).toBe(true);
      expect(grandchild.get('allow_na')?.disabled).toBe(true); // Grandchild must be disabled
    });
  });

  describe('N/A Cascading & Optimistic UI', () => {
    let domain: FormGroup;
    let sub1: FormGroup;
    let sub2: FormGroup;
    let grandSub: FormGroup;

    beforeEach(() => {
      const mockDomains = [
        {
          id: 100,
          title: 'Parent Domain',
          allow_na: false,
          sub_domains: [
            {
              id: 101,
              title: 'Sub 1',
              allow_na: false,
              sub_domains: [
                { id: 1011, title: 'Grand Sub 1', allow_na: false, sub_domains: [] },
              ],
            },
            { id: 102, title: 'Sub 2', allow_na: false, sub_domains: [] },
          ],
        },
      ];
      service.patchDomains(mockDomains);
      domain = service.domains.at(0) as FormGroup;
      sub1 = service.getSubdomains(domain).at(0) as FormGroup;
      sub2 = service.getSubdomains(domain).at(1) as FormGroup;
      grandSub = service.getSubdomains(sub1).at(0) as FormGroup;
    });

    it('should immediately check and disable all descendants when parent N/A is checked', () => {
      // Act
      service.toggleDomainNa(domain, true);

      // Assert - Immediate synchronous UI update
      expect(domain.get('allow_na')?.value).toBe(true);
      expect(domain.get('allow_na')?.disabled).toBe(false);

      expect(sub1.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.disabled).toBe(true);

      expect(sub2.get('allow_na')?.value).toBe(true);
      expect(sub2.get('allow_na')?.disabled).toBe(true);

      expect(grandSub.get('allow_na')?.value).toBe(true);
      expect(grandSub.get('allow_na')?.disabled).toBe(true);

      // Wait for debounce and verify API call
      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledWith(100);
    });

    it('should immediately uncheck and enable all descendants when parent N/A is unchecked', () => {
      // First check parent
      service.toggleDomainNa(domain, true);
      jasmine.clock().tick(350);

      // Now uncheck parent
      service.toggleDomainNa(domain, false);

      // Assert - Immediate synchronous UI update
      expect(domain.get('allow_na')?.value).toBe(false);

      expect(sub1.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.disabled).toBe(false);

      expect(sub2.get('allow_na')?.value).toBe(false);
      expect(sub2.get('allow_na')?.disabled).toBe(false);

      expect(grandSub.get('allow_na')?.value).toBe(false);
      expect(grandSub.get('allow_na')?.disabled).toBe(false);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledTimes(2);
    });

    it('should only cascade to its own subtree when an intermediate subdomain is checked', () => {
      // Check sub1
      service.toggleDomainNa(sub1, true);

      // Parent and sibling should NOT be affected
      expect(domain.get('allow_na')?.value).toBe(false);
      expect(domain.get('allow_na')?.disabled).toBe(false);

      expect(sub2.get('allow_na')?.value).toBe(false);
      expect(sub2.get('allow_na')?.disabled).toBe(false);

      // Sub1 and grandSub should be affected
      expect(sub1.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.disabled).toBe(false);

      expect(grandSub.get('allow_na')?.value).toBe(true);
      expect(grandSub.get('allow_na')?.disabled).toBe(true);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledWith(101);
    });
  });

  describe('Debouncing & Rapid Clicks Handling (Corner Cases)', () => {
    let domain: FormGroup;
    let sub1: FormGroup;

    beforeEach(() => {
      const mockDomains = [
        {
          id: 200,
          title: 'Debounce Test Domain',
          allow_na: false,
          sub_domains: [{ id: 201, title: 'Child Sub', allow_na: false, sub_domains: [] }],
        },
      ];
      service.patchDomains(mockDomains);
      domain = service.domains.at(0) as FormGroup;
      sub1 = service.getSubdomains(domain).at(0) as FormGroup;
    });

    it('should NOT call backend if user checks and quickly unchecks (rapid toggle back to original)', () => {
      // 1. User checks N/A
      service.toggleDomainNa(domain, true);
      expect(domain.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.disabled).toBe(true);

      // 2. User unchecks N/A 100ms later (before 350ms debounce)
      jasmine.clock().tick(100);
      service.toggleDomainNa(domain, false);

      // Immediate UI should reflect uncheck
      expect(domain.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.disabled).toBe(false);

      // 3. Debounce completes
      jasmine.clock().tick(350);

      // Assert: Backend was NEVER called because net state == persisted state!
      expect(mockSurveyService.toggleDomainNa).not.toHaveBeenCalled();
      expect(sub1.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.disabled).toBe(false);
    });

    it('should only make one API call when user toggles 3 times rapidly (check -> uncheck -> check)', () => {
      // 1. Check
      service.toggleDomainNa(domain, true);
      jasmine.clock().tick(80);

      // 2. Uncheck
      service.toggleDomainNa(domain, false);
      jasmine.clock().tick(80);

      // 3. Check again
      service.toggleDomainNa(domain, true);

      // Debounce window passes
      jasmine.clock().tick(350);

      // Exactly 1 call made for the final desired state
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledTimes(1);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledWith(200);

      expect(domain.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.value).toBe(true);
      expect(sub1.get('allow_na')?.disabled).toBe(true);
    });

    it('should handle unchecking while request is already in-flight and reconcile properly', () => {
      // User checks N/A
      service.toggleDomainNa(domain, true);
      jasmine.clock().tick(350); // API call 1 is sent

      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledTimes(1);

      // While call 1 is in-flight, user clicks uncheck
      service.toggleDomainNa(domain, false);
      expect(domain.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.value).toBe(false);
      expect(sub1.get('allow_na')?.disabled).toBe(false);

      // Call 1 finishes and triggers follow-up call 2 because UI (false) !== newPersisted (true)
      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledTimes(2);
    });
  });

  describe('Rollback Logic on API Error', () => {
    let domain: FormGroup;
    let sub: FormGroup;

    beforeEach(() => {
      const mockDomains = [
        {
          id: 300,
          title: 'Rollback Test Domain',
          allow_na: false,
          sub_domains: [{ id: 301, title: 'Rollback Sub', allow_na: false, sub_domains: [] }],
        },
      ];
      service.patchDomains(mockDomains);
      domain = service.domains.at(0) as FormGroup;
      sub = service.getSubdomains(domain).at(0) as FormGroup;
    });

    it('should revert parent and children to previous state when API fails on check', () => {
      mockSurveyService.toggleDomainNa.and.returnValue(
        throwError(() => ({ error: { message: 'Internal Server Error' } }))
      );

      // User checks N/A
      service.toggleDomainNa(domain, true);
      expect(domain.get('allow_na')?.value).toBe(true);
      expect(sub.get('allow_na')?.value).toBe(true);
      expect(sub.get('allow_na')?.disabled).toBe(true);

      // Debounce fires and API fails
      jasmine.clock().tick(350);

      // Assert rollback: parent reverted to false, child reverted to false & enabled
      expect(domain.get('allow_na')?.value).toBe(false);
      expect(sub.get('allow_na')?.value).toBe(false);
      expect(sub.get('allow_na')?.disabled).toBe(false);

      expect(mockMessageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: 'Internal Server Error',
        })
      );
    });

    it('should revert parent and children back to true & disabled when API fails on uncheck', () => {
      // Initialize as checked on backend
      const mockDomains = [
        {
          id: 310,
          title: 'Checked Domain',
          allow_na: true,
          sub_domains: [{ id: 311, title: 'Child Sub', allow_na: true, sub_domains: [] }],
        },
      ];
      service.patchDomains(mockDomains);
      const checkedDomain = service.domains.at(0) as FormGroup;
      const childSub = service.getSubdomains(checkedDomain).at(0) as FormGroup;

      mockSurveyService.toggleDomainNa.and.returnValue(
        throwError(() => ({ error: { message: 'Network error' } }))
      );

      // User unchecks N/A
      service.toggleDomainNa(checkedDomain, false);
      expect(checkedDomain.get('allow_na')?.value).toBe(false);
      expect(childSub.get('allow_na')?.value).toBe(false);
      expect(childSub.get('allow_na')?.disabled).toBe(false);

      // Debounce fires and API returns error
      jasmine.clock().tick(350);

      // Assert rollback: parent reverted to true, child reverted to true & disabled!
      expect(checkedDomain.get('allow_na')?.value).toBe(true);
      expect(childSub.get('allow_na')?.value).toBe(true);
      expect(childSub.get('allow_na')?.disabled).toBe(true);
    });
  });

  describe('Adding Subdomain under N/A Parent', () => {
    it('should inherit N/A and disabled state when adding a subdomain under N/A parent', () => {
      const mockDomains = [
        {
          id: 400,
          title: 'NA Parent',
          allow_na: true,
          sub_domains: [],
        },
      ];
      service.patchDomains(mockDomains);
      const parent = service.domains.at(0) as FormGroup;

      // Add subdomain
      service.addSubdomain(parent);

      const subdomains = service.getSubdomains(parent);
      expect(subdomains.length).toBe(1);

      const newSub = subdomains.at(0) as FormGroup;
      expect(newSub.get('title')?.value).toBe('Subdomain 1');
      expect(newSub.get('allow_na')?.value).toBe(true);
      expect(newSub.get('allow_na')?.disabled).toBe(true);

      // Parent must KEEP allow_na = true
      expect(parent.get('allow_na')?.value).toBe(true);
      expect(parent.get('isExpanded')?.value).toBe(true);
    });
  });

  describe('collectDomains Serialization', () => {
    it('should preserve allow_na for parent domains in the collected payload', () => {
      const mockDomains = [
        {
          id: 500,
          title: 'Parent With Subdomains',
          allow_na: true,
          sub_domains: [
            { id: 501, title: 'Child', allow_na: true, sub_domains: [] },
          ],
        },
      ];
      service.patchDomains(mockDomains);

      const payload = service.collectDomains(service.domains) as {
        id?: number;
        allow_na?: boolean;
        sub_domains: { allow_na?: boolean }[];
      }[];

      expect(payload.length).toBe(1);
      expect(payload[0].id).toBe(500);
      expect(payload[0].allow_na).toBe(true); // Must NOT be false!
      expect(payload[0].sub_domains.length).toBe(1);
      expect(payload[0].sub_domains[0].allow_na).toBe(true);
    });
  });

  describe('Validation (isStructureValid)', () => {
    it('should return false when domains are empty', () => {
      expect(service.isStructureValid()).toBe(false);
    });

    it('should return false when a leaf domain has 0 questions', () => {
      service.patchDomains([
        { id: 1, title: 'D1', allow_na: false, sub_domains: [], questions: [] },
      ]);
      expect(service.isStructureValid()).toBe(false);
    });

    it('should return true when all leaf domains have questions', () => {
      service.patchDomains([
        {
          id: 1,
          title: 'D1',
          allow_na: false,
          sub_domains: [],
          questions: [{ id: 10, text: 'Q1', description: 'Desc' }],
        },
      ]);
      expect(service.isStructureValid()).toBe(true);
    });
  });

  describe('Asks Department (Cascading, Debounce & Rollback)', () => {
    let domain: FormGroup;
    let sub1: FormGroup;
    let sub2: FormGroup;
    let grandSub: FormGroup;

    beforeEach(() => {
      mockSurveyService.toggleAsksDepartment.and.returnValue(of({ message: 'Success' }));

      const mockDomains = [
        {
          id: 600,
          title: 'Dept Parent Domain',
          asks_department: false,
          sub_domains: [
            {
              id: 601,
              title: 'Sub 1',
              asks_department: false,
              sub_domains: [
                { id: 6011, title: 'Grand Sub 1', asks_department: false, sub_domains: [] },
              ],
            },
            { id: 602, title: 'Sub 2', asks_department: false, sub_domains: [] },
          ],
        },
      ];
      service.patchDomains(mockDomains);
      domain = service.domains.at(0) as FormGroup;
      sub1 = service.getSubdomains(domain).at(0) as FormGroup;
      sub2 = service.getSubdomains(domain).at(1) as FormGroup;
      grandSub = service.getSubdomains(sub1).at(0) as FormGroup;
    });

    it('should inherit asks_department and disabled state on initialization when parent is true', () => {
      const mockDomains = [
        {
          id: 700,
          title: 'Parent Dept Active',
          asks_department: true,
          sub_domains: [
            {
              id: 701,
              title: 'Child Dept',
              asks_department: false,
              sub_domains: [],
            },
          ],
        },
      ];
      service.patchDomains(mockDomains);
      const parent = service.domains.at(0) as FormGroup;
      const child = service.getSubdomains(parent).at(0) as FormGroup;

      expect(parent.get('asks_department')?.value).toBe(true);
      expect(parent.get('asks_department')?.disabled).toBe(false);

      expect(child.get('asks_department')?.value).toBe(true);
      expect(child.get('asks_department')?.disabled).toBe(true);
    });

    it('should immediately check and disable all descendants when parent asks_department is checked', () => {
      service.toggleAsksDepartment(domain, true);

      expect(domain.get('asks_department')?.value).toBe(true);
      expect(domain.get('asks_department')?.disabled).toBe(false);

      expect(sub1.get('asks_department')?.value).toBe(true);
      expect(sub1.get('asks_department')?.disabled).toBe(true);

      expect(sub2.get('asks_department')?.value).toBe(true);
      expect(sub2.get('asks_department')?.disabled).toBe(true);

      expect(grandSub.get('asks_department')?.value).toBe(true);
      expect(grandSub.get('asks_department')?.disabled).toBe(true);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledWith(600);
    });

    it('should immediately uncheck and enable all descendants when parent asks_department is unchecked', () => {
      service.toggleAsksDepartment(domain, true);
      jasmine.clock().tick(350);

      service.toggleAsksDepartment(domain, false);

      expect(domain.get('asks_department')?.value).toBe(false);

      expect(sub1.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.disabled).toBe(false);

      expect(sub2.get('asks_department')?.value).toBe(false);
      expect(sub2.get('asks_department')?.disabled).toBe(false);

      expect(grandSub.get('asks_department')?.value).toBe(false);
      expect(grandSub.get('asks_department')?.disabled).toBe(false);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledTimes(2);
    });

    it('should NOT call backend when user checks and quickly unchecks asks_department within 350ms', () => {
      service.toggleAsksDepartment(domain, true);
      jasmine.clock().tick(100);

      service.toggleAsksDepartment(domain, false);

      expect(domain.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.disabled).toBe(false);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).not.toHaveBeenCalled();
    });

    it('should revert parent and children on API error during toggleAsksDepartment', () => {
      mockSurveyService.toggleAsksDepartment.and.returnValue(
        throwError(() => ({ error: { message: 'Failed toggle dept' } }))
      );

      service.toggleAsksDepartment(domain, true);
      expect(domain.get('asks_department')?.value).toBe(true);
      expect(sub1.get('asks_department')?.value).toBe(true);
      expect(sub1.get('asks_department')?.disabled).toBe(true);

      jasmine.clock().tick(350);

      expect(domain.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.disabled).toBe(false);

      expect(mockMessageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: 'Failed toggle dept',
        })
      );
    });

    it('should inherit asks_department and disabled when adding a new subdomain under active parent', () => {
      service.toggleAsksDepartment(domain, true);
      jasmine.clock().tick(350);

      service.addSubdomain(domain);
      const subdomains = service.getSubdomains(domain);
      const newSub = subdomains.at(subdomains.length - 1) as FormGroup;

      expect(newSub.get('asks_department')?.value).toBe(true);
      expect(newSub.get('asks_department')?.disabled).toBe(true);
    });

    it('should NOT affect other root domains when a root domain asks_department is checked', () => {
      const mockDomains = [
        {
          id: 800,
          title: 'Domain 1',
          asks_department: false,
          sub_domains: [
            { id: 801, title: 'D1 Sub 1', asks_department: false, sub_domains: [] },
          ],
        },
        {
          id: 802,
          title: 'Domain 2',
          asks_department: false,
          sub_domains: [
            { id: 803, title: 'D2 Sub 1', asks_department: false, sub_domains: [] },
          ],
        },
      ];
      service.patchDomains(mockDomains);
      const d1 = service.domains.at(0) as FormGroup;
      const d1Sub = service.getSubdomains(d1).at(0) as FormGroup;
      const d2 = service.domains.at(1) as FormGroup;
      const d2Sub = service.getSubdomains(d2).at(0) as FormGroup;

      service.toggleAsksDepartment(d1, true);

      expect(d1.get('asks_department')?.value).toBe(true);
      expect(d1.get('asks_department')?.disabled).toBe(false);
      expect(d1Sub.get('asks_department')?.value).toBe(true);
      expect(d1Sub.get('asks_department')?.disabled).toBe(true);
      expect(d2.get('asks_department')?.value).toBe(false);
      expect(d2.get('asks_department')?.disabled).toBe(false);
      expect(d2Sub.get('asks_department')?.value).toBe(false);
      expect(d2Sub.get('asks_department')?.disabled).toBe(false);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledWith(800);
    });

    it('should check sibling subdomains without disabling them and without affecting parent when a subdomain asks_department is checked', () => {
      service.toggleAsksDepartment(sub1, true);

      expect(domain.get('asks_department')?.value).toBe(false);
      expect(sub1.get('asks_department')?.value).toBe(true);
      expect(sub1.get('asks_department')?.disabled).toBe(false);
      expect(grandSub.get('asks_department')?.value).toBe(true);
      expect(grandSub.get('asks_department')?.disabled).toBe(true);
      expect(sub2.get('asks_department')?.value).toBe(true);
      expect(sub2.get('asks_department')?.disabled).toBe(false);

      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledWith(601);

      // Now unchecking the sibling sub2 should send a request for sub2
      service.toggleAsksDepartment(sub2, false);
      jasmine.clock().tick(350);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledWith(602);
    });

    it('should rollback subdomain, siblings, and descendants on API error', () => {
      mockSurveyService.toggleAsksDepartment.and.returnValue(
        throwError(() => ({ error: { message: 'Failed sub toggle' } }))
      );

      service.toggleAsksDepartment(sub1, true);
      expect(sub1.get('asks_department')?.value).toBe(true);
      expect(sub2.get('asks_department')?.value).toBe(true);
      expect(grandSub.get('asks_department')?.value).toBe(true);

      jasmine.clock().tick(350);

      expect(sub1.get('asks_department')?.value).toBe(false);
      expect(sub2.get('asks_department')?.value).toBe(false);
      expect(grandSub.get('asks_department')?.value).toBe(false);
      expect(grandSub.get('asks_department')?.disabled).toBe(false);
      expect(mockMessageService.add).toHaveBeenCalledWith(
        jasmine.objectContaining({
          severity: 'error',
          detail: 'Failed sub toggle',
        })
      );
    });
  });

  describe('Manual Weighting Remaining & Validation', () => {
    it('should calculate remaining weight per level and revert to last valid weight on blur when limit exceeded', () => {
      wizardData.patchSurveyFields({ weighting_type: 'manual' });
      service.patchDomains([
        {
          id: 1,
          title: 'Domain 1',
          weight: 40,
          sub_domains: [
            { id: 11, title: 'Sub 1', weight: 60, sub_domains: [] },
            { id: 12, title: 'Sub 2', weight: 20, sub_domains: [] },
          ],
        },
        {
          id: 2,
          title: 'Domain 2',
          weight: 30,
          sub_domains: [],
        },
      ]);

      const d1 = service.domains.at(0) as FormGroup;
      const d2 = service.domains.at(1) as FormGroup;
      const sub1 = service.getSubdomains(d1).at(0) as FormGroup;

      expect(service.getRemainingWeight(d1)).toBe(30);
      expect(service.getRemainingWeight(sub1)).toBe(20);

      // Valid update on d1 updates lastWeight
      d1.get('weight')?.setValue(50);
      expect(service.getRemainingWeight(d1)).toBe(20);
      service.onNodeBlur(d1);
      expect(d1.get('weight')?.value).toBe(50);
      expect(d1.get('lastWeight')?.value).toBe(50);

      // Exceeding 100% on d1 reverts to 50 on blur
      d1.get('weight')?.setValue(80);
      expect(service.getRemainingWeight(d1)).toBe(-10);
      service.onNodeBlur(d1);
      expect(d1.get('weight')?.value).toBe(50);

      // Exceeding 100% on sub1 reverts to 60 on blur without affecting d1/d2
      sub1.get('weight')?.setValue(90);
      expect(service.getRemainingWeight(sub1)).toBe(-10);
      service.onNodeBlur(sub1);
      expect(sub1.get('weight')?.value).toBe(60);
      expect(d2.get('weight')?.value).toBe(30);
    });
  });

  describe('Pending Sync Flushing on Step Navigation', () => {
    it('should flush pending debounced allow_na and asks_department toggles before leaving step', async () => {
      mockSurveyService.toggleAsksDepartment.and.returnValue(of({ message: 'Success' }));
      service.patchDomains([
        {
          id: 901,
          title: 'Flush Domain',
          allow_na: false,
          asks_department: false,
          sub_domains: [],
        },
      ]);

      const domain = service.domains.at(0) as FormGroup;
      service.toggleDomainNa(domain, true);
      service.toggleAsksDepartment(domain, true);

      // Before 350ms timer elapses, requests have not fired yet
      expect(mockSurveyService.toggleDomainNa).not.toHaveBeenCalled();
      expect(mockSurveyService.toggleAsksDepartment).not.toHaveBeenCalled();

      const ok = await wizardData.flushPendingChanges();

      expect(ok).toBe(true);
      expect(mockSurveyService.toggleDomainNa).toHaveBeenCalledWith(901);
      expect(mockSurveyService.toggleAsksDepartment).toHaveBeenCalledWith(901);
    });
  });
});
