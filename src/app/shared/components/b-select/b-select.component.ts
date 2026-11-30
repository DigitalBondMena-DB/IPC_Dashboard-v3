import {
  Component,
  input,
  signal,
  forwardRef,
  ChangeDetectionStrategy,
  output,
  OnDestroy,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormsModule,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { CommonModule } from '@angular/common';
import { TooltipModule } from 'primeng/tooltip';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { BLableComponent } from '../b-lable/b-lable.component';
import { SelectModule } from 'primeng/select';
import { VisibilityTriggerDirective } from '@shared/directives/visibility-trigger.directive';

@Component({
  selector: 'app-b-select',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    FormsModule,
    SelectModule,
    BLableComponent,
    TooltipModule,
    VisibilityTriggerDirective,
  ],
  templateUrl: './b-select.component.html',
  styleUrl: './b-select.component.css',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => BSelectComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BSelectComponent implements ControlValueAccessor, OnDestroy {
  id = input<string>('');
  label = input<string>('');
  subLable = input<string>('');
  placeholder = input<string>('');
  options = input<{ label: string | null; value: unknown; disabled?: boolean }[]>([]);
  filter = input<boolean>(false);
  virtualScroll = input<boolean>(false);
  loading = input<boolean>(false);
  hasError = input<boolean>(false);
  errorMessage = input<string | null>(null);
  disabledTooltip = input<string>('');
  // Outputs
  searched = output<string>();
  scrollPagination = output<{ last: number }>();

  value = signal<unknown>(null);
  disabled = signal<boolean>(false);

  private searchSubject = new Subject<string>();
  private searchSubscription = this.searchSubject
    .pipe(debounceTime(300), distinctUntilChanged())
    .subscribe((text) => this.searched.emit(text));

  onChange: (value: unknown) => void = () => undefined;
  onTouched: () => void = () => undefined;

  onSelectChange(event: { value: unknown }) {
    const val = event.value;
    this.value.set(val);
    this.onChange(val);
  }

  onModelChange(val: unknown) {
    this.value.set(val);
    this.onChange(val);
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

  writeValue(value: unknown): void {
    this.value.set(value || null);
  }

  registerOnChange(fn: (value: unknown) => void): void {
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
