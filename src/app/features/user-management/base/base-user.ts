import { IFormField } from '@shared/models/form-field.model';
import { ITableColumn } from '@shared/models/table.model';
import { Validators } from '@angular/forms';
import { API_CONFIG } from '@/core/config/api.config';
import { FormCascadeUtil } from '@shared/utils/form-cascade.util';

export abstract class BaseUser {
  abstract readonly title: string;
  abstract readonly endpoint: string;
  abstract readonly userType: string;
  abstract readonly entityLabel: string;
  abstract readonly columns: ITableColumn[];
  abstract readonly entityEndpoint: string;
  abstract readonly navPath: string;
  readonly entityType?: string;

  // Each specific user type provides its own role-specific inputs
  abstract getRoleFields(isEdit?: boolean): IFormField[];

  // Combines common top/bottom inputs with role-specific inputs
  getFormFields(isEdit?: boolean): IFormField[] {
    const fields = [
      ...this.getHigherInputs(),
      ...this.getRoleFields(isEdit),
      ...this.getLowerInputs(isEdit),
    ];
    return fields;
  }

  protected getHigherInputs(): IFormField[] {
    return [
      {
        key: 'name',
        label: 'User Name',
        type: 'text',
        placeholder: 'Enter user name...',
        validators: [Validators.required],
        colSpan: 'col-span-1',
      },
      {
        key: 'email',
        label: 'Email',
        type: 'email',
        placeholder: 'Enter email address...',
        validators: [Validators.required, Validators.email],
        colSpan: 'col-span-1',
      },
      {
        key: 'phone_number',
        label: 'Phone Number',
        type: 'text',
        placeholder: 'Enter phone number...',
        validators: [Validators.required, Validators.pattern(/^[0-9]+$/)],
        colSpan: 'col-span-1',
      },
    ];
  }

  protected getLowerInputs(isEdit?: boolean): IFormField[] {
    return [
      {
        key: 'password',
        label: 'Password',
        type: 'password',
        placeholder: '********',
        validators: isEdit
          ? [Validators.minLength(8)]
          : [Validators.required, Validators.minLength(8)],
        colSpan: 'col-span-1',
      },
      {
        key: 'password_confirmation',
        label: 'Confirm Password',
        type: 'password',
        placeholder: '********',
        validators: isEdit ? [] : [Validators.required],
        colSpan: 'col-span-1',
      },
    ];
  }

  // Hook for reshaping data when loading for edit
  transformResponse(data: Record<string, unknown> | null | undefined): Record<string, unknown> {
    if (!data) return {};
    const type = this.userType;
    const fields = this.getFormFields(true);
    const transformed = FormCascadeUtil.transformResponse(data, fields);
    const entity = data['entity'] as { parent_id?: unknown; parent?: { parent_id?: unknown } } | undefined;

    // Apply specific conversions based on what type this user instance represents natively
    if (type === API_CONFIG.ENDPOINTS.USERS.TYPE.HOSPITAL) {
      transformed['health_directorate_id'] = entity?.parent?.parent_id;
      transformed['health_division_id'] = entity?.parent_id;
      transformed['hospital_id'] = data['entity_id'];
    } else if (type === API_CONFIG.ENDPOINTS.USERS.TYPE.FACILITIES) {
      transformed['hospital_id'] = data['entity_id'];
      transformed['authority_id'] = entity?.parent_id;
    } else if (type === API_CONFIG.ENDPOINTS.USERS.TYPE.SECTORS) {
      transformed['health_division_id'] = data['entity_id'];
      transformed['health_directorate_id'] = entity?.parent_id;
    } else if (type === API_CONFIG.ENDPOINTS.USERS.TYPE.GOVERNORATES) {
      transformed['health_directorate_id'] = data['entity_id'];
    } else if (type === API_CONFIG.ENDPOINTS.USERS.TYPE.AUTHORITY) {
      transformed['authority_id'] = data['entity_id'];
    }

    return transformed;
  }

  // Hook for reshaping payload before saving
  preparePayload(formData: Record<string, unknown>): Record<string, unknown> {
    const fields = this.getFormFields(true);
    const payload = FormCascadeUtil.preparePayload(formData, fields);

    // Common standard entity extraction for single assignment hierarchy
    if (formData['hospital_id']) {
      payload['entity_id'] = formData['hospital_id'];
    } else if (formData['health_division_id']) {
      payload['entity_id'] = formData['health_division_id'];
    } else if (formData['health_directorate_id']) {
      payload['entity_id'] = formData['health_directorate_id'];
    } else if (formData['authority_id']) {
      payload['entity_id'] = formData['authority_id'];
    }

    // Clean up temporary internal form UI state references
    const entityKeys = [
      'hospital_id',
      'health_division_id',
      'health_directorate_id',
      'authority_id',
    ];
    entityKeys.forEach((key) => {
      delete payload[key];
    });

    Object.keys(payload).forEach((key) => {
      const value = payload[key];
      if (value === null || value === undefined || value === '') {
        delete payload[key];
      }
    });

    return payload;
  }
}
