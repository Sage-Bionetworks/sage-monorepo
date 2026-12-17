import { Params } from '@angular/router';
import {
  DEFAULT_SORT_ORDER,
  RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS,
  SELECTED_ROW_QUERY_PARAM_KEY,
} from '@sagebionetworks/explorers/constants';
import { ComparisonToolUrlParams, SortOrder } from '@sagebionetworks/explorers/models';
import {
  parseCommaSeparatedQueryParam,
  stringifyCommaSeparatedQueryParam,
} from '@sagebionetworks/shared/util';
import { Logger } from '@sagebionetworks/web-shared/angular/logger';

export const INVALID_SORT_ORDERS_MESSAGE = 'sort orders do not match sort fields';
export const MULTIPLE_SELECTED_ROWS_MESSAGE = 'selected names more than one row';

/**
 * Whether reading the URL replaced or dropped part of a param, such as an unreadable sort order or
 * extra selected rows. The state read from it then matches what the tool would write, so the URL has
 * to be written back for it to show that state.
 */
export function hasParamsChangedOnRead(params: Params): boolean {
  const { hasInvalidSortOrder, hasSeveralSelectedRows } = findMalformedParams(params);
  return hasInvalidSortOrder || hasSeveralSelectedRows;
}

/**
 * Pass `logger` to report URL params the comparison tool never writes itself, such as sort orders
 * that don't pair up with their sort fields. Callers that only read the params leave it out, so one
 * URL is reported once.
 */
export function deserializeComparisonToolUrlParams(
  params: Params,
  logger?: Pick<Logger, 'warn'>,
): ComparisonToolUrlParams {
  const result: ComparisonToolUrlParams = {};

  const pinnedItems = parseCommaSeparatedQueryParam(params['pinned']);
  if (pinnedItems.length > 0) {
    result.pinnedItems = pinnedItems;
  }

  const categories = parseCommaSeparatedQueryParam(params['categories']);
  if (categories.length > 0) {
    result.categories = categories;
  }

  const sortFields = parseCommaSeparatedQueryParam(params['sortFields']);
  if (sortFields.length > 0) {
    result.sortFields = sortFields;
  }

  const { sortOrders } = parseSortOrdersParam(params['sortOrders']);
  if (sortOrders.length > 0) {
    result.sortOrders = sortOrders;
  }

  const { hasInvalidSortOrder, hasSortOrderCountMismatch, hasSeveralSelectedRows } =
    findMalformedParams(params);
  if (hasInvalidSortOrder || hasSortOrderCountMismatch) {
    logger?.warn(INVALID_SORT_ORDERS_MESSAGE, {
      sortFields: params['sortFields'] ?? null,
      sortOrders: params['sortOrders'] ?? null,
      hasInvalidSortOrder,
      hasSortOrderCountMismatch,
    });
  }

  const selectedRowIds = parseCommaSeparatedQueryParam(params[SELECTED_ROW_QUERY_PARAM_KEY]);
  if (selectedRowIds.length > 0) {
    result.selectedRowId = selectedRowIds[0];
  }

  // Only the first of several selected rows is selected.
  if (hasSeveralSelectedRows) {
    logger?.warn(MULTIPLE_SELECTED_ROWS_MESSAGE, {
      selected: params[SELECTED_ROW_QUERY_PARAM_KEY],
    });
  }

  const filterSelections = deserializeFilterSelections(params);
  if (Object.keys(filterSelections).length > 0) {
    result.filterSelections = filterSelections;
  }

  return result;
}

/**
 * Serializes comparison tool state into query params, as a patch over `currentQueryParams`: a param
 * present in `state` is written, `null` or an empty value is emitted as `null` to remove the key, and
 * an omitted param is left out so its current value stands.
 */
export function serializeComparisonToolUrlParams(
  state: ComparisonToolUrlParams,
  currentQueryParams: Params,
): Params {
  const params: Params = {};

  serializeArrayParam(params, 'categories', state.categories);
  serializeArrayParam(params, 'pinned', state.pinnedItems);
  serializeArrayParam(params, 'sortFields', state.sortFields);
  serializeNumberArrayParam(params, 'sortOrders', state.sortOrders);
  serializeArrayParam(params, SELECTED_ROW_QUERY_PARAM_KEY, state.selectedRowId);
  serializeFilterSelections(params, state.filterSelections, currentQueryParams);

  return params;
}

// The tool writes one order per sort field and one selected row, so an unreadable order, a count
// mismatch, or a list of selected rows means the URL was edited or built elsewhere.
function findMalformedParams(params: Params) {
  const sortFields = parseCommaSeparatedQueryParam(params['sortFields']);
  const { sortOrders, hasInvalidSortOrder } = parseSortOrdersParam(params['sortOrders']);
  return {
    hasInvalidSortOrder,
    hasSortOrderCountMismatch: sortOrders.length !== sortFields.length,
    hasSeveralSelectedRows:
      parseCommaSeparatedQueryParam(params[SELECTED_ROW_QUERY_PARAM_KEY]).length > 1,
  };
}

// A single value, such as the selected row id, is written as a one-item list, and an empty one
// removes the key like an empty list does.
function serializeArrayParam(
  params: Params,
  key: string,
  value: string | string[] | null | undefined,
): void {
  const values = typeof value === 'string' ? [value].filter(Boolean) : value;
  if (values && values.length > 0) {
    params[key] = stringifyCommaSeparatedQueryParam(values);
  } else if (values !== undefined) {
    params[key] = null;
  }
}

function serializeNumberArrayParam(
  params: Params,
  key: string,
  value: number[] | null | undefined,
): void {
  if (value && value.length > 0) {
    params[key] = value.join(',');
  } else if (value !== undefined) {
    params[key] = null;
  }
}

function serializeFilterSelections(
  params: Params,
  filterSelections: Record<string, string[]> | null | undefined,
  currentQueryParams: Params,
): void {
  if (filterSelections === undefined) {
    return;
  }

  // Filter keys are open-ended, so the ones to remove can only be found in the current URL.
  const currentFilterKeys = Object.keys(currentQueryParams).filter(
    (key) => !RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS.has(key),
  );

  for (const key of currentFilterKeys) {
    params[key] = null;
  }

  if (filterSelections) {
    for (const [queryParamKey, values] of Object.entries(filterSelections)) {
      if (values && values.length > 0) {
        params[queryParamKey] = stringifyCommaSeparatedQueryParam(values);
      }
    }
  }
}

function deserializeFilterSelections(params: Params): Record<string, string[]> {
  const filterSelections: Record<string, string[]> = {};

  for (const [key, value] of Object.entries(params)) {
    if (RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS.has(key)) {
      continue;
    }

    const values = parseCommaSeparatedQueryParam(value);
    if (values.length > 0) {
      filterSelections[key] = values;
    }
  }

  return filterSelections;
}

// An unreadable entry keeps its position, with the default order, so every later order still lines
// up with its own sort field.
function parseSortOrdersParam(value: string | string[] | null | undefined): {
  sortOrders: SortOrder[];
  hasInvalidSortOrder: boolean;
} {
  const stringValue = Array.isArray(value) ? value.join(',') : (value ?? '');
  if (stringValue.trim() === '') {
    return { sortOrders: [], hasInvalidSortOrder: false };
  }

  let hasInvalidSortOrder = false;
  const sortOrders = stringValue.split(',').map((entry): SortOrder => {
    const order = Number(entry.trim());
    if (order === 1 || order === -1) {
      return order;
    }
    hasInvalidSortOrder = true;
    return DEFAULT_SORT_ORDER;
  });

  return { sortOrders, hasInvalidSortOrder };
}
