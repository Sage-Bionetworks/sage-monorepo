import { Injectable } from '@angular/core';
import {
  ComparisonToolConfig,
  ComparisonToolConfigColumn,
  ComparisonToolFilter,
  ComparisonToolLink,
  HeatmapCircleData,
  PaginationParams,
} from '@sagebionetworks/explorers/models';
import { TableLazyLoadEvent } from 'primeng/table';
import { DEFAULT_PAGE_SIZE } from './app-storage.constants';

interface CsvSource {
  columns: ComparisonToolConfigColumn[];
  data: Record<string, unknown>[];
}

@Injectable({
  providedIn: 'root',
})
export class ComparisonToolHelperService {
  /**
   * Calculates pagination parameters from a PrimeNG TableLazyLoadEvent
   * @param event The lazy load event from PrimeNG table
   * @param defaultRowsPerPage Default number of rows per page
   * @returns Object containing pageNumber (zero-based) and pageSize
   */
  getPaginationParams(
    event: TableLazyLoadEvent,
    defaultRowsPerPage = DEFAULT_PAGE_SIZE,
  ): PaginationParams {
    const pageNumber = Math.floor((event.first ?? 0) / (event.rows ?? defaultRowsPerPage));
    const pageSize = event.rows ?? defaultRowsPerPage;
    return { pageNumber, pageSize };
  }

  getComparisonToolDataFilename(config: ComparisonToolConfig): string {
    const pageName = config.page.toLowerCase().replaceAll(' ', '_');
    const primaryCategory = config.dropdowns?.[0];
    if (primaryCategory) {
      const categoryName = primaryCategory
        .toLowerCase()
        .replaceAll('-', '')
        .replaceAll(/\s+/g, ' ')
        .replaceAll(' ', '_');
      return `${pageName}_${categoryName}`;
    }
    return pageName;
  }

  buildComparisonToolCsvRows(
    data: Record<string, unknown>[],
    config: ComparisonToolConfig,
    siteUrl: string,
    heatmapCategoryColumnName = 'heatmap',
    linkExportField: 'link_url' | 'link_text' = 'link_url',
  ): string[][] {
    const exportedColumns = config.columns.filter((col) => col.is_exported !== false);
    const flattened = this.flattenObjectColumns(exportedColumns, data);
    const heatmapColumns = flattened.columns.filter((col) => col.type === 'heat_map');
    const baseColumns = flattened.columns.filter((col) => col.type !== 'heat_map');

    const heatmapMetrics = heatmapColumns.length
      ? this.collectHeatmapMetrics(flattened.data, heatmapColumns)
      : [];

    const headerRow = this.buildHeaderRow(
      flattened.columns,
      heatmapMetrics,
      heatmapCategoryColumnName,
    );

    const rows = flattened.data.flatMap((item) =>
      this.buildRows({
        item,
        baseColumns,
        heatmapColumns,
        heatmapMetrics,
        headerRow,
        siteUrl,
        heatmapCategoryColumnName,
        linkExportField,
      }),
    );

    return [headerRow, ...rows];
  }

  protected buildHeaderRow(
    columns: ComparisonToolConfigColumn[],
    heatmapMetrics: string[],
    heatmapCategoryColumnName: string,
  ): string[] {
    const headerRow: string[] = [];
    let heatmapInserted = false;

    for (const column of columns) {
      if (column.type === 'heat_map') {
        if (!heatmapInserted) {
          headerRow.push(heatmapCategoryColumnName, ...heatmapMetrics);
          heatmapInserted = true;
        }
      } else {
        headerRow.push(column.data_key);
      }
    }

    return headerRow;
  }

  // Flattens a text column of objects, like a location's chr, start and end, into one column per
  // subfield, so the CSV gets plain values instead of "[object Object]".
  protected flattenObjectColumns(
    columns: ComparisonToolConfigColumn[],
    data: Record<string, unknown>[],
  ): CsvSource {
    const splitColumns: ComparisonToolConfigColumn[] = [];
    const splitData = data.map((item) => ({ ...item }));

    for (const column of columns) {
      const subfields = column.type === 'text' ? findObjectSubfields(data, column.data_key) : [];
      if (subfields.length === 0) {
        splitColumns.push(column);
        continue;
      }

      for (const subfield of subfields) {
        const subfieldDataKey = `${column.data_key}.${subfield}`;
        splitColumns.push({ ...column, data_key: subfieldDataKey });
        for (const item of splitData) {
          const value = item[column.data_key];
          item[subfieldDataKey] = isPlainObject(value) ? value[subfield] : undefined;
        }
      }
    }

    return { columns: splitColumns, data: splitData };
  }

  protected collectHeatmapMetrics(
    data: Record<string, unknown>[],
    heatmapColumns: ComparisonToolConfigColumn[],
  ): string[] {
    const firstRecord = data[0];
    if (!firstRecord) {
      return [];
    }

    for (const column of heatmapColumns) {
      const heatmapData = firstRecord[column.data_key] as HeatmapCircleData | undefined;
      if (heatmapData) {
        return Object.keys(heatmapData);
      }
    }

    return [];
  }

  protected buildRows(options: {
    item: Record<string, unknown>;
    baseColumns: ComparisonToolConfigColumn[];
    heatmapColumns: ComparisonToolConfigColumn[];
    heatmapMetrics: string[];
    headerRow: string[];
    siteUrl: string;
    heatmapCategoryColumnName: string;
    linkExportField: 'link_url' | 'link_text';
  }): string[][] {
    const {
      item,
      baseColumns,
      heatmapColumns,
      heatmapMetrics,
      headerRow,
      siteUrl,
      heatmapCategoryColumnName,
      linkExportField,
    } = options;
    const baseValues: Record<string, string> = {};

    for (const column of baseColumns) {
      const itemData = item[column.data_key];
      baseValues[column.data_key] =
        itemData === null || itemData === undefined
          ? ''
          : this.getNonHeatmapValue(column.type, itemData, column, siteUrl, linkExportField);
    }

    if (heatmapColumns.length === 0) {
      return [headerRow.map((key) => baseValues[key] ?? '')];
    }

    return heatmapColumns.map((column) => {
      const rowValues: Record<string, string> = { ...baseValues };
      const heatmapData = item[column.data_key] as
        | Record<string, number | null | undefined>
        | undefined;

      rowValues[heatmapCategoryColumnName] = column.data_key;

      for (const metric of heatmapMetrics) {
        const metricValue = heatmapData?.[metric];
        rowValues[metric] =
          metricValue === null || metricValue === undefined ? '' : String(metricValue);
      }

      return headerRow.map((key) => rowValues[key] ?? '');
    });
  }

  protected getNonHeatmapValue(
    colType: string,
    itemData: unknown,
    col: any,
    siteUrl: string,
    linkExportField: 'link_url' | 'link_text',
  ): string {
    switch (colType) {
      case 'text':
        if (Array.isArray(itemData)) {
          return (itemData as string[]).join(',');
        }
        return String(itemData);
      case 'link_external':
      case 'link_internal': {
        const linkData = itemData as ComparisonToolLink;
        if (linkExportField === 'link_text') {
          return linkData.link_text || col.link_text || '';
        }
        const linkUrlData = linkData.link_url || col.link_url;
        const linkUrl = colType === 'link_internal' ? `${siteUrl}/${linkUrlData}` : linkUrlData;
        return linkUrl;
      }
      default:
        return String(itemData);
    }
  }

  /**
   * Returns selected filter options as a record keyed by query_param_key
   * @param filters Array of comparison tool filters
   * @returns Object where keys are query_param_keys and values are arrays of selected option labels
   */
  getSelectedFilters(filters: ComparisonToolFilter[]): Record<string, string[]> {
    return filters.reduce(
      (acc, filter) => {
        const selectedLabels = filter.options
          .filter((option) => option.selected)
          .map((option) => option.label);
        if (selectedLabels.length > 0) {
          acc[filter.query_param_key] = selectedLabels;
        }
        return acc;
      },
      {} as Record<string, string[]>,
    );
  }
}

// Reads the subfields from every row, since a row's value can be null or lack a subfield.
function findObjectSubfields(data: Record<string, unknown>[], dataKey: string): string[] {
  const subfields = new Set<string>();
  for (const item of data) {
    const value = item[dataKey];
    if (isPlainObject(value)) {
      Object.keys(value).forEach((subfield) => subfields.add(subfield));
    }
  }
  return [...subfields];
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}
