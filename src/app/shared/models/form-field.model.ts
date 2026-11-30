import { ValidatorFn } from '@angular/forms';
import { Role } from './users-role.model';
export interface IFormField {
  key: string;
  label: string;
  subLable?: string;
  type: 'text' | 'password' | 'email' | 'checkbox' | 'select' | 'multiselect' | 'number' | 'image';
  placeholder?: string;
  options?: { label: string | null; value: unknown }[];
  validators?: ValidatorFn[];
  colSpan?: string;
  filter?: boolean;
  virtualScroll?: boolean;
  loading?: boolean;
  dependsOn?: string;
  disabled?: boolean;
  isDisabledWhenEdit?: boolean;
  roles?: Role[];
  hasSelectAll?: boolean;
  selectAllKey?: string;
  dataPath?: string;
  include?: string;
  sendAs?: 'array' | 'single';
}
