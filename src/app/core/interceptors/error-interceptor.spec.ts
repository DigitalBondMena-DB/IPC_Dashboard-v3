import { provideZonelessChangeDetection } from '@angular/core';
import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { AuthService } from '../services/auth.service';
import { errorInterceptor } from './error-interceptor';

describe('errorInterceptor', () => {
  let http: HttpClient;
  let httpMock: HttpTestingController;
  let mockRouter: { url: string; navigate: jasmine.Spy };
  let mockMessageService: jasmine.SpyObj<MessageService>;
  let mockAuthService: jasmine.SpyObj<AuthService>;

  beforeEach(() => {
    mockRouter = {
      url: '/dashboard/facilities/edit/999',
      navigate: jasmine.createSpy('navigate'),
    };
    mockMessageService = jasmine.createSpyObj('MessageService', ['add']);
    mockAuthService = jasmine.createSpyObj('AuthService', ['logout']);

    TestBed.configureTestingModule({
      providers: [
        provideZonelessChangeDetection(),
        provideHttpClient(withInterceptors([errorInterceptor])),
        provideHttpClientTesting(),
        { provide: Router, useValue: mockRouter },
        { provide: MessageService, useValue: mockMessageService },
        { provide: AuthService, useValue: mockAuthService },
      ],
    });

    http = TestBed.inject(HttpClient);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('should navigate to /dashboard/not-found with skipLocationChange on 404 inside /dashboard', () => {
    http.get('/api/entities/999').subscribe({
      error: (err) => {
        expect(err.status).toBe(404);
      },
    });

    const req = httpMock.expectOne('/api/entities/999');
    req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/dashboard/not-found'], {
      skipLocationChange: true,
    });
    expect(mockMessageService.add).not.toHaveBeenCalled();
  });

  it('should navigate to /survey/not-found with skipLocationChange on 404 inside /survey', () => {
    mockRouter.url = '/survey/edit/999/setup';

    http.get('/api/surveys/999').subscribe({
      error: (err) => {
        expect(err.status).toBe(404);
      },
    });

    const req = httpMock.expectOne('/api/surveys/999');
    req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/survey/not-found'], {
      skipLocationChange: true,
    });
  });

  it('should navigate to /not-found with skipLocationChange on 404 outside layouts', () => {
    mockRouter.url = '/some-page';

    http.get('/api/missing').subscribe({
      error: (err) => {
        expect(err.status).toBe(404);
      },
    });

    const req = httpMock.expectOne('/api/missing');
    req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    expect(mockRouter.navigate).toHaveBeenCalledWith(['/not-found'], {
      skipLocationChange: true,
    });
  });

  it('should not re-navigate if already on a not-found route', () => {
    mockRouter.url = '/dashboard/not-found';

    http.get('/api/missing').subscribe({
      error: (err) => {
        expect(err.status).toBe(404);
      },
    });

    const req = httpMock.expectOne('/api/missing');
    req.flush({ message: 'Not Found' }, { status: 404, statusText: 'Not Found' });

    expect(mockRouter.navigate).not.toHaveBeenCalled();
  });

  it('should show error toast on 500 server error', () => {
    http.get('/api/fail').subscribe({
      error: (err) => {
        expect(err.status).toBe(500);
      },
    });

    const req = httpMock.expectOne('/api/fail');
    req.flush({ message: 'Server failure' }, { status: 500, statusText: 'Internal Server Error' });

    expect(mockRouter.navigate).not.toHaveBeenCalled();
    expect(mockMessageService.add).toHaveBeenCalledWith(
      jasmine.objectContaining({
        severity: 'error',
        summary: 'Error 500',
        detail: 'Server failure',
      }),
    );
  });
});
