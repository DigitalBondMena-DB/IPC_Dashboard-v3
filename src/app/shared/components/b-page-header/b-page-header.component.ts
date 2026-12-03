import {
  Component,
  ChangeDetectionStrategy,
  input,
  output,
  signal,
  effect,
  ViewEncapsulation,
  computed,
  inject,
} from '@angular/core';
import { LucideAngularModule, Search, Plus, CalendarDays } from 'lucide-angular';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { debounceTime, distinctUntilChanged } from 'rxjs';
import { FormsModule } from '@angular/forms';
import { NgxDaterangepickerMd, LocaleService, LOCALE_CONFIG, DaterangepickerComponent } from 'ngx-daterangepicker-material';
import moment from 'moment';
import { TopBarBreadcrumbComponent } from '@/core/layout/main-layout/components/top-bar/top-bar.component';
import { BNotificationComponent } from '../b-notification/b-notification.component';
import { SideBarService } from '@/core/layout/main-layout/components/side-bar/services/side-bar.service';
import { Avatar } from 'primeng/avatar';
import { Role } from '@/shared/models/users-role.model';
import { AuthService } from '@/core/services/auth.service';

@Component({
  selector: 'app-b-page-header',
  standalone: true,
  imports: [
    LucideAngularModule,
    FormsModule,
    NgxDaterangepickerMd,
    TopBarBreadcrumbComponent,
    BNotificationComponent,
    Avatar,
  ],
  templateUrl: './b-page-header.component.html',
  styleUrl: './b-page-header.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  encapsulation: ViewEncapsulation.None,
  providers: [
    { provide: LOCALE_CONFIG, useValue: {} },
    { provide: LocaleService, useClass: LocaleService, deps: [LOCALE_CONFIG] },
  ],
})
export class BPageHeaderComponent {
  // Inputs
  readonly title = input.required<string>();
  readonly placeholder = input<string>('Search for...');
  readonly showCreateButton = input<boolean>(true);
  readonly showSearch = input<boolean>(false);
  readonly createButtonLabel = input<string>('Create');
  readonly createButtonIcon = input<typeof Plus>(Plus);
  readonly createButtonRoles = input<Role[]>([]);
  private readonly _SideBarService = inject(SideBarService);
  private readonly _AuthService = inject(AuthService);
  readonly userRole = computed(() => {
    return this._AuthService.role();
  });
  readonly isAuthorizedToCreate = computed(() => {
    const role = this.userRole();
    const allowedRoles = this.createButtonRoles();

    if (allowedRoles.length === 0) return true;
    if (!allowedRoles.includes(role)) return false;

    // Special case for authority: only allow if they have full access
    if (role === 'authority') {
      return this._AuthService.hasFullAccess();
    }

    return true;
  });
  userLogoResource = this._SideBarService.getIcon();
  readonly userLogo = computed(() => {
    return this.userLogoResource.value();
  });
  // Outputs
  readonly searchChange = output<string>();
  readonly createClick = output<void>();
  readonly dateChange = output<{ from: string; to: string; range?: string }>();

  // Inputs for showing filters
  readonly showDateFilter = input<boolean>(false);

  // Icons
  readonly searchIcon = Search;
  readonly plusIcon = Plus;
  readonly calendarIcon = CalendarDays;

  // Internal search state
  readonly searchText = signal<string>('');
  readonly selectedRange = signal<{
    startDate?: { format: (fmt?: string) => string };
    endDate?: { format: (fmt?: string) => string };
    chosenLabel?: string;
    label?: string;
  } | null>(null);
  readonly isDateDropdownOpen = signal<boolean>(false);
  ranges: DaterangepickerComponent['ranges'] = {
    Today: [moment(), moment()],
    Yesterday: [moment().subtract(1, 'days'), moment().subtract(1, 'days')],
    'Last 7 Days': [moment().subtract(6, 'days'), moment()],
    'Last 30 Days': [moment().subtract(29, 'days'), moment()],
    'Last 6 Months': [moment().subtract(6, 'month'), moment()],
    Lifetime: [moment('2020-01-01'), moment()],
  } as unknown as DaterangepickerComponent['ranges'];

  rangeToNameMap: Record<string, string> = {
    Today: 'today',
    Yesterday: 'yesterday',
    'Last 7 Days': 'last_7_days',
    'Last 30 Days': 'last_30_days',
    'Last 6 Months': 'last_6_months',
    Lifetime: 'lifetime',
  };

  // Debounced search using Signals and RxJS Interop
  private searchText$ = toObservable(this.searchText);
  private readonly debouncedSearchText = toSignal(
    this.searchText$.pipe(debounceTime(400), distinctUntilChanged()),
    { initialValue: '' },
  );

  constructor() {
    let isInitial = true;
    effect(() => {
      const val = this.debouncedSearchText();
      if (!isInitial) {
        this.searchChange.emit(val);
      }
      isInitial = false;
    });
  }

  onSearchChange(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.searchText.set(value);
  }

  onCreateClick(): void {
    this.createClick.emit();
  }

  onDatesUpdated(event: {
    startDate?: { format: (fmt?: string) => string };
    endDate?: { format: (fmt?: string) => string };
    chosenLabel?: string;
    label?: string;
  }) {
    this.selectedRange.set(event);
  }
  toggleDateDropdown() {
    this.isDateDropdownOpen.update((value) => !value);
  }
  applyFilter() {
    const range = this.selectedRange();
    if (range && range.startDate && range.endDate) {
      this.dateChange.emit({
        from: range.startDate.format('YYYY-MM-DD'),
        to: range.endDate.format('YYYY-MM-DD'),
        range: (range.label && this.rangeToNameMap[range.label]) || '',
      });
    }
    this.isDateDropdownOpen.update((value) => !value);
  }
}
