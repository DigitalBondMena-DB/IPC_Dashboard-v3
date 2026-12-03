import { TestBed } from '@angular/core/testing';
import { provideZonelessChangeDetection } from '@angular/core';
import { Subject, of, throwError } from 'rxjs';
import { SurveyResponse, SurveyService } from './survey.service';
import { SurveyWizardDataService } from './survey-wizard-data.service';

describe('SurveyWizardDataService', () => {
  let service: SurveyWizardDataService;
  let mockSurveyService: jasmine.SpyObj<SurveyService>;

  beforeEach(() => {
    mockSurveyService = jasmine.createSpyObj('SurveyService', ['fetchSurveyById']);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        SurveyWizardDataService,
        { provide: SurveyService, useValue: mockSurveyService },
      ],
    });

    service = TestBed.inject(SurveyWizardDataService);
  });

  afterEach(() => {
    service.resetSession();
  });

  it('should fetch survey only once for repeated setActiveSurveyId calls with same id', () => {
    const response: SurveyResponse = {
      id: '10',
      title: 'Infection Control Survey',
      weighting_type: 'manual',
      preliminary_questions: [{ text: 'Facility Name', type: 'text' }],
      domains: [{ id: 1, title: 'Domain 1' }],
    };
    mockSurveyService.fetchSurveyById.and.returnValue(of(response));

    service.setActiveSurveyId('10');
    service.setActiveSurveyId('10');

    expect(mockSurveyService.fetchSurveyById).toHaveBeenCalledTimes(1);
    expect(mockSurveyService.fetchSurveyById).toHaveBeenCalledWith('10');
    expect(service.surveyTitle()).toBe('Infection Control Survey');
    expect(service.weightingType()).toBe('manual');
    expect(service.preliminaryQuestions().length).toBe(1);
    expect(service.domains().length).toBe(1);
    expect(service.isInitialLoading()).toBe(false);
  });

  it('should reset stale data and fetch when switching to a different surveyId', () => {
    const second$ = new Subject<SurveyResponse>();
    mockSurveyService.fetchSurveyById.and.returnValues(
      of({ id: '10', title: 'Survey 10' }),
      second$.asObservable(),
    );

    service.setActiveSurveyId('10');
    expect(service.surveyTitle()).toBe('Survey 10');

    service.setActiveSurveyId('20');
    expect(service.surveyData()).toBeNull();
    expect(service.isInitialLoading()).toBe(true);

    second$.next({ id: '20', title: 'Survey 20' });
    second$.complete();

    expect(service.surveyTitle()).toBe('Survey 20');
    expect(service.isInitialLoading()).toBe(false);
  });

  it('should allow seedSurvey without triggering a GET request', () => {
    service.seedSurvey('99', {
      title: 'New Survey',
      weighting_type: 'non_graded',
    });

    service.setActiveSurveyId('99');

    expect(mockSurveyService.fetchSurveyById).not.toHaveBeenCalled();
    expect(service.activeSurveyId()).toBe('99');
    expect(service.surveyTitle()).toBe('New Survey');
    expect(service.weightingType()).toBe('non_graded');
    expect(service.preliminaryQuestions()).toEqual([]);
    expect(service.domains()).toEqual([]);
  });

  it('should patch survey fields, preliminary questions, domains, and logic rules without refetching', () => {
    mockSurveyService.fetchSurveyById.and.returnValue(
      of({
        id: '10',
        title: 'Old Title',
        weighting_type: 'question_count',
        preliminary_questions: [],
        domains: [
          {
            id: 1,
            title: 'D1',
            questions: [{ id: 101, text: 'Q1', logic_rules: [] }],
          },
        ],
      }),
    );

    service.setActiveSurveyId('10');

    service.patchSurveyFields({ title: 'Updated Title', weighting_type: 'manual', is_active: true });
    expect(service.surveyTitle()).toBe('Updated Title');
    expect(service.weightingType()).toBe('manual');
    expect(service.isActive()).toBe(true);

    service.patchPreliminaryQuestions([{ text: 'Prelim 1', type: 'text' }]);
    expect(service.preliminaryQuestions().length).toBe(1);

    service.upsertLogicRule(101, {
      id: 500,
      question_id: 101,
      trigger_answer: 'Yes',
      action_type: 'hide',
    });
    const questions = service.domains()[0]['questions'] as { id: number; logic_rules: unknown[] }[];
    expect(questions[0].logic_rules.length).toBe(1);

    service.removeLogicRule(500);
    const updatedQuestions = service.domains()[0]['questions'] as {
      id: number;
      logic_rules: unknown[];
    }[];
    expect(updatedQuestions[0].logic_rules.length).toBe(0);
    expect(mockSurveyService.fetchSurveyById).toHaveBeenCalledTimes(1);
  });

  it('should track concurrent save states and syncStatus transitions', () => {
    jasmine.clock().install();
    try {
      service.beginSave();
      service.beginSave();
      expect(service.isSaving()).toBe(true);
      expect(service.syncStatus()).toBe('saving');

      service.endSave(true);
      expect(service.isSaving()).toBe(true);
      expect(service.syncStatus()).toBe('saving');

      service.endSave(true);
      expect(service.isSaving()).toBe(false);
      expect(service.syncStatus()).toBe('saved');

      jasmine.clock().tick(2000);
      expect(service.syncStatus()).toBe('idle');

      service.beginSave();
      service.endSave(false);
      expect(service.syncStatus()).toBe('error');
    } finally {
      jasmine.clock().uninstall();
    }
  });

  it('should run registered flush handlers before navigation', async () => {
    const spy = jasmine.createSpy('flush').and.resolveTo(true);
    const unregister = service.registerFlushHandler(spy);

    const result = await service.flushPendingChanges();
    expect(result).toBe(true);
    expect(spy).toHaveBeenCalledTimes(1);

    unregister();
    await service.flushPendingChanges();
    expect(spy).toHaveBeenCalledTimes(1);
  });

  it('should expose loadError on failure and clear it on retryLoad', () => {
    mockSurveyService.fetchSurveyById.and.returnValues(
      throwError(() => ({ error: { message: 'Server error' } })),
      of({ id: '10', title: 'Recovered Survey' }),
    );

    service.setActiveSurveyId('10');
    expect(service.loadError()).toBe('Server error');
    expect(service.isInitialLoading()).toBe(false);

    service.retryLoad();
    expect(service.loadError()).toBeNull();
    expect(service.surveyTitle()).toBe('Recovered Survey');
  });
});
