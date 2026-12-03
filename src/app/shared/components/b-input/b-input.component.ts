import { Component, input, signal, forwardRef, ChangeDetectionStrategy } from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR, ReactiveFormsModule } from '@angular/forms';
import { LucideAngularModule, Eye, EyeOff } from 'lucide-angular';

import { BLableComponent } from '../b-lable/b-lable.component';

@Component({
  selector: 'app-b-input',
  imports: [ReactiveFormsModule, LucideAngularModule, BLableComponent],
  templateUrl: './b-input.component.html',
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => BInputComponent),
      multi: true,
    },
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BInputComponent implements ControlValueAccessor {
  readonly id = input<string>('');
  readonly subLable = input<string>('');
  readonly class = input<string>('');
  readonly label = input<string>('');
  readonly placeholder = input<string>('');
  readonly type = input<'text' | 'password' | 'email' | 'number'>('text');
  readonly icon = input<typeof Eye>();
  readonly eyeIcon = input<typeof Eye>(Eye);
  readonly eyeOffIcon = input<typeof EyeOff>(EyeOff);
  readonly errorMessage = input<string | null>(null);
  readonly options = input<{ label: string | null; value: unknown }[]>([]);

  readonly value = signal<string>('');
  readonly disabled = signal<boolean>(false);
  readonly showPassword = signal<boolean>(false);

  readonly hasError = input<boolean>(false);

  onChange: (value: string) => void = () => undefined;
  onTouched: () => void = () => undefined;

  inputType() {
    if (this.type() === 'password') {
      return this.showPassword() ? 'text' : 'password';
    }
    return this.type();
  }

  togglePassword() {
    this.showPassword.update((v) => !v);
  }

  onInput(event: Event) {
    const val = (event.target as HTMLInputElement).value;
    this.value.set(val);
    this.onChange(val);
  }

  onBlur() {
    this.onTouched();
  }

  writeValue(value: string | null | undefined): void {
    this.value.set(value || '');
  }

  registerOnChange(fn: (value: string) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.disabled.set(isDisabled);
  }
}
