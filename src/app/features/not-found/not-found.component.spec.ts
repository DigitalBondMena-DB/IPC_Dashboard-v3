import { provideZonelessChangeDetection, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '@/core/services/auth.service';
import { NotFoundComponent } from './not-found.component';

describe('NotFoundComponent', () => {
  let isAuthenticatedSignal: ReturnType<typeof signal<boolean>>;

  beforeEach(async () => {
    isAuthenticatedSignal = signal(false);

    await TestBed.configureTestingModule({
      imports: [NotFoundComponent],
      providers: [
        provideZonelessChangeDetection(),
        provideRouter([]),
        {
          provide: AuthService,
          useValue: {
            isAuthenticated: isAuthenticatedSignal.asReadonly(),
          },
        },
      ],
    }).compileComponents();
  });

  it('should create and render formal 404 content', () => {
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.textContent).toContain('Error 404');
    expect(compiled.querySelector('h1')?.textContent?.trim()).toBe('Page Not Found');
  });

  it('should link to /login when user is not authenticated', () => {
    isAuthenticatedSignal.set(false);
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a[href]') as HTMLAnchorElement | null;
    expect(fixture.componentInstance.homeRoute()).toBe('/login');
    expect(link?.textContent).toContain('Go to Login');
  });

  it('should link to /dashboard when user is authenticated', () => {
    isAuthenticatedSignal.set(true);
    const fixture = TestBed.createComponent(NotFoundComponent);
    fixture.detectChanges();

    const link = fixture.nativeElement.querySelector('a[href]') as HTMLAnchorElement | null;
    expect(fixture.componentInstance.homeRoute()).toBe('/dashboard');
    expect(link?.textContent).toContain('Back to Dashboard');
  });
});
