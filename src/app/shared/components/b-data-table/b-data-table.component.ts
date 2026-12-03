import { Component, ChangeDetectionStrategy, input, output, signal, computed } from '@angular/core';
import { ITableColumn } from '@shared/models/table.model';
import { DatePipe } from '@angular/common';
import {
  LucideAngularModule,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ChevronLeft,
  ChevronRight,
  Pencil,
  RotateCcw,
  Copy,
  Eye,
} from 'lucide-angular';
import { Tooltip } from 'primeng/tooltip';

export type TableRow = Record<string, unknown>;

@Component({
  selector: 'app-b-data-table',
  imports: [DatePipe, LucideAngularModule, Tooltip],
  templateUrl: './b-data-table.component.html',
  styleUrl: './b-data-table.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class BDataTableComponent {
  // Inputs
  readonly columns = input.required<ITableColumn[]>();
  readonly data = input<TableRow[]>([]);
  readonly totalRecords = input(0);
  readonly rows = input(10);
  readonly loading = input(false);
  readonly hasError = input<boolean>(false);
  readonly page = input(1);
  readonly showPagination = input(true);
  readonly ignoreCanBeEdited = input(false);
  readonly ignoreCanBeEditedForToggle = input(false);
  // Outputs
  readonly pageChange = output<number>();
  readonly sortChange = output<{ field: string; direction: 'asc' | 'desc' }>();
  readonly rowsChange = output<number>();
  readonly retryLoad = output<void>();
  readonly toggleChange = output<{ item: TableRow; field: string; value: boolean }>();
  readonly editClick = output<TableRow>();
  readonly duplicateClick = output<TableRow>();
  readonly viewClick = output<TableRow>();

  // Local state
  readonly currentSortField = signal('');
  readonly currentSortDir = signal<'asc' | 'desc'>('asc');

  // Icons
  readonly arrowUpDownIcon = ArrowUpDown;
  readonly arrowUpIcon = ArrowUp;
  readonly arrowDownIcon = ArrowDown;
  readonly chevronLeftIcon = ChevronLeft;
  readonly chevronRightIcon = ChevronRight;
  readonly pencilIcon = Pencil;
  readonly retryIcon = RotateCcw;
  readonly copyIcon = Copy;
  readonly eyeIcon = Eye;

  // Row sizes
  readonly dynamicRowOptions = computed(() => {
    const total = this.totalRecords();
    const options = [
      { label: '10', value: 10 },
      { label: '50', value: 50 },
      { label: '100', value: 100 },
    ];

    const filtered = options.filter((opt) => opt.value <= total);

    // Add "All" option if it's not already exactly one of the options above
    // or if no options are filtered (total < 10)
    if (!filtered.find((opt) => opt.value === total) && total > 0) {
      filtered.push({ label: 'All', value: total });
    }

    // Ensure we always have at least the current rows count as an option if total is 0 or something else
    if (filtered.length === 0 && total === 0) {
      filtered.push({ label: '10', value: 10 });
    }

    return filtered;
  });
  readonly skeletonRows = Array(8).fill(0);

  // Computed
  readonly lastPage = computed(() => Math.ceil(this.totalRecords() / this.rows()) || 1);
  readonly startRecord = computed(() => (this.page() - 1) * this.rows() + 1);
  readonly endRecord = computed(() => Math.min(this.page() * this.rows(), this.totalRecords()));

  readonly visiblePages = computed(() => {
    const current = this.page();
    const last = this.lastPage();
    const pages: (number | '...')[] = [];

    if (last <= 7) {
      for (let i = 1; i <= last; i++) pages.push(i);
      return pages;
    }

    pages.push(1);

    if (current > 3) pages.push('...');

    const start = Math.max(2, current - 1);
    const end = Math.min(last - 1, current + 1);

    for (let i = start; i <= end; i++) pages.push(i);

    if (current < last - 2) pages.push('...');

    pages.push(last);

    return pages;
  });

  onSort(column: ITableColumn): void {
    if (!column.sortable) return;

    if (this.currentSortField() === column.field) {
      this.currentSortDir.update((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      this.currentSortField.set(column.field);
      this.currentSortDir.set('asc');
    }

    this.sortChange.emit({
      field: this.currentSortField(),
      direction: this.currentSortDir(),
    });
  }

  onPageChange(page: number | '...'): void {
    if (page === '...' || page === this.page()) return;
    this.pageChange.emit(page);
  }

  onPrev(): void {
    if (this.page() > 1) this.pageChange.emit(this.page() - 1);
  }

  onNext(): void {
    if (this.page() < this.lastPage()) this.pageChange.emit(this.page() + 1);
  }

  onRowsChange(event: Event): void {
    const value = +(event.target as HTMLSelectElement).value;
    this.rowsChange.emit(value);
  }

  onToggle(item: TableRow, field: string, col?: ITableColumn): void {
    if (this.isToggleDisabled(item, col)) return;
    this.toggleChange.emit({ item, field, value: !item[field] });
  }

  onEdit(item: TableRow, col?: ITableColumn): void {
    if (this.isEditDisabled(item, col)) return;
    this.editClick.emit(item);
  }

  onDuplicate(item: TableRow): void {
    this.duplicateClick.emit(item);
  }

  onView(item: TableRow): void {
    this.viewClick.emit(item);
  }

  getSortIcon(column: ITableColumn) {
    if (!column.sortable) return null;
    if (this.currentSortField() !== column.field) return this.arrowUpDownIcon;
    return this.currentSortDir() === 'asc' ? this.arrowUpIcon : this.arrowDownIcon;
  }

  isToggleDisabled(item: TableRow, col?: ITableColumn): boolean {
    if (
      this.ignoreCanBeEdited() ||
      this.ignoreCanBeEditedForToggle() ||
      col?.ignoreCanBeEdited ||
      col?.ignoreCanBeEditedForToggle
    ) {
      return false;
    }
    return this.isCanBeEdited(item);
  }

  isEditDisabled(item: TableRow, col?: ITableColumn): boolean {
    if (this.ignoreCanBeEdited() || col?.ignoreCanBeEdited) {
      return false;
    }
    return this.isCanBeEdited(item);
  }

  isCanBeEdited(item: TableRow): boolean {
    if (item?.['can_be_edited'] === undefined) {
      return false;
    }
    return item?.['can_be_edited'] === false;
  }

  getCellValue(row: TableRow, col: ITableColumn): string {
    const value = row[col.field];
    if (col.transform) {
      return String(col.transform(value) ?? 'N/A');
    }
    return String(value ?? 'N/A');
  }
}
