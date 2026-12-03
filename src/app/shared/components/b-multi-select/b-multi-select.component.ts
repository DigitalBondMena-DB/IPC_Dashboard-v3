import {
  Component,
  input,
  signal,
  forwardRef,
  ChangeDetectionStrategy,
  output,
  OnDestroy,
  computed,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';

import { TooltipModule } from 'primeng/tooltip';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { BLableComponent } from '../b-lable/b-lable.component';
import { MultiSelectModule } from 'primeng/multiselect';
import { VisibilityTriggerDirective } from '@shared/directives/visibility-trigger.directive';

@Component({
  selector: 'app-b-multi-select',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FormsModule,
    MultiSelectModule,
    BLableComponent,
    TooltipModule,
    VisibilityTriggerDirective
],
  templateUrl: './b-multi-select.component.html',
  styleUrl: './b-multi-select.component.css',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => BMultiSelectComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BMultiSelectComponent implements ControlValueAccessor, OnDestroy {
  readonly id = input<string>('');
  readonly label = input<string>('');
  readonly subLable = input<string>('');
  readonly placeholder = input<string>('');
  readonly options = input<{ label: string | null; value: unknown; disabled?: boolean }[]>([]);
  readonly filter = input<boolean>(false);
  readonly loading = input<boolean>(false);
  readonly hasError = input<boolean>(false);
  readonly errorMessage = input<string | null>(null);
  readonly virtualScroll = input<boolean>(false);
  readonly disabledTooltip = input<string>('');

  // Outputs
  readonly searched = output<string>();
  readonly scrollPagination = output<{ last: number }>();

  readonly value = signal<unknown[]>([]);
  readonly disabled = signal<boolean>(false);

  readonly processedOptions = computed(() => {
    const val = this.value() || [];
    const isSelectAllActive = val.includes('SELECT_ALL');
    return this.options().map((opt) => ({
      ...opt,
      disabled: isSelectAllActive && opt.value !== 'SELECT_ALL',
    }));
  });

  private searchSubject = new Subject<string>();
  private searchSubscription = this.searchSubject
    .pipe(debounceTime(300), distinctUntilChanged())
    .subscribe((text) => this.searched.emit(text));

  onChange: (value: unknown[]) => void = () => undefined;
  onTouched: () => void = () => undefined;

  onModelChange(val: unknown[]) {
    let newVal = val || [];
    const oldVal = this.value() || [];

    const isSelectedAll = newVal.includes('SELECT_ALL');
    const wasSelectedAll = oldVal.includes('SELECT_ALL');

    if (isSelectedAll && !wasSelectedAll) {
      // "Select All" was just selected - make it exclusive
      newVal = ['SELECT_ALL'];
    } else if (wasSelectedAll && newVal.length > 1) {
      // Something else was selected while "Select All" was there - remove "Select All"
      newVal = newVal.filter((v) => v !== 'SELECT_ALL');
    }

    this.value.set(newVal);
    this.onChange(newVal);
  }

  onFilterChange(event: { filter: string }) {
    this.searchSubject.next(event.filter);
  }

  triggerPagination() {
    if (!this.loading()) {
      const opts = this.options();
      // Emulate the PrimeNG LazyLoadEvent "last" property to satisfy base-id-component requirements
      this.scrollPagination.emit({ last: opts ? opts.length : 999999 });
    }
  }

  writeValue(value: unknown[]): void {
    this.value.set(value || []);
  }

  registerOnChange(fn: (value: unknown[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }

  ngOnDestroy(): void {
    this.searchSubscription.unsubscribe();
  }
}
