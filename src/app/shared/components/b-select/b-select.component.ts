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

import { TooltipModule } from 'primeng/tooltip';
import { Subject, debounceTime, distinctUntilChanged } from 'rxjs';
import { BLableComponent } from '../b-lable/b-lable.component';
import { SelectModule } from 'primeng/select';
import { VisibilityTriggerDirective } from '@shared/directives/visibility-trigger.directive';

@Component({
  selector: 'app-b-select',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    FormsModule,
    SelectModule,
    BLableComponent,
    TooltipModule,
    VisibilityTriggerDirective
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
  readonly id = input<string>('');
  readonly label = input<string>('');
  readonly subLable = input<string>('');
  readonly placeholder = input<string>('');
  readonly options = input<{ label: string | null; value: unknown; disabled?: boolean }[]>([]);
  readonly filter = input<boolean>(false);
  readonly virtualScroll = input<boolean>(false);
  readonly loading = input<boolean>(false);
  readonly hasError = input<boolean>(false);
  readonly errorMessage = input<string | null>(null);
  readonly disabledTooltip = input<string>('');
  // Outputs
  readonly searched = output<string>();
  readonly scrollPagination = output<{ last: number }>();

  readonly value = signal<unknown>(null);
  readonly disabled = signal<boolean>(false);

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
