export interface ITableColumn {
  field: string;
  header: string;
  sortable?: boolean;
  is_active_actions?: boolean;
  type?: string;
  duplicate?: boolean;
  viewOnly?: boolean;
  customClass?: string;
  transform?: (value: unknown) => unknown;
  ignoreCanBeEdited?: boolean;
  ignoreCanBeEditedForToggle?: boolean;
  previewOnDisabled?: boolean;
}

export interface ITableParams {
  page: number;
  per_page: number;
  search: string;
  sort_by: string;
  sort_dir: 'asc' | 'desc' | '';
}
