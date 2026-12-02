import { Component, computed, inject, input, ViewEncapsulation } from '@angular/core';
import { DEFAULT_PAGE_SIZE, getNoResultsMessage } from '@sagebionetworks/explorers/constants';
import { ComparisonToolService } from '@sagebionetworks/explorers/services';
import { CommaSeparatePipe } from '@sagebionetworks/explorers/util';
import { TableLazyLoadEvent, TableModule } from 'primeng/table';
import { TooltipModule } from 'primeng/tooltip';
import { ComparisonToolTableLinkComponent } from '../comparison-tool-table-link/comparison-tool-table-link.component';
import { HeatmapCircleComponent } from '../heatmap-circle/heatmap-circle.component';
import { canDrawHeatmapCircle } from '../heatmap-circle/heatmap-circle.utils';
import { PrimaryIdentifierControlsComponent } from '../primary-identifier-controls/primary-identifier-controls.component';

// Clicks on these elements, or on anything inside them, belong to that control and don't select the row.
// New clickable content in a row must use one of these elements, or clicking it selects the row.
const ROW_CONTROL_SELECTOR = 'a, button, input, select, textarea, [role="button"]';

@Component({
  selector: 'explorers-base-table',
  imports: [
    TooltipModule,
    TableModule,
    HeatmapCircleComponent,
    CommaSeparatePipe,
    ComparisonToolTableLinkComponent,
    PrimaryIdentifierControlsComponent,
  ],
  templateUrl: './base-table.component.html',
  styleUrls: ['./base-table.component.scss'],
  encapsulation: ViewEncapsulation.None,
})
export class BaseTableComponent {
  protected readonly comparisonToolService = inject(ComparisonToolService);
  protected readonly canDrawHeatmapCircle = canDrawHeatmapCircle;
  protected readonly emptyStateRowCount = DEFAULT_PAGE_SIZE;

  selectedColumns = this.comparisonToolService.selectedColumns;
  viewConfig = this.comparisonToolService.viewConfig;
  totalRecords = this.comparisonToolService.unpinnedRowCount;
  first = this.comparisonToolService.first;
  pageSize = this.comparisonToolService.pageSize;
  noResultsMessage = computed(() => getNoResultsMessage(this.comparisonToolService.nouns()));
  isHeatmapCircleClickable = computed(
    () => !!this.comparisonToolService.viewConfig().heatmapCircleClickTransformFn,
  );

  data = input.required<Record<string, any>[]>();
  /**
   * This flag controls whether this table may show the "No results found..." empty state.
   * Disable it for tables where having no rows is expected, such as the pinned table.
   */
  noResultsMessageEnabled = input<boolean>(true);
  columnWidths = input<Record<string, string>>({});

  isLoadingWithoutRows = computed(
    () =>
      this.noResultsMessageEnabled() &&
      this.data().length === 0 &&
      this.comparisonToolService.isLoadingTableData(),
  );
  isLoadingFirstPage = computed(
    () => this.isLoadingWithoutRows() && !this.comparisonToolService.hasCompletedUnpinnedFetch(),
  );

  onLazyLoad(event: TableLazyLoadEvent) {
    this.comparisonToolService.handleLazyLoad(event);
  }

  onHeatmapCircleClick(rowData: unknown, cellData: unknown, columnKey: string, event: Event): void {
    this.comparisonToolService.showHeatmapDetailsPanel(rowData, cellData, columnKey, event);
  }

  onRowClick(rowId: string, event: MouseEvent): void {
    if (event.target instanceof Element && event.target.closest(ROW_CONTROL_SELECTOR)) return;
    this.comparisonToolService.selectRow(rowId);
  }

  onRowMouseEnter(rowId: string): void {
    this.comparisonToolService.setHoveredRowId(rowId);
  }

  onRowMouseLeave(): void {
    this.comparisonToolService.setHoveredRowId(null);
  }
}
