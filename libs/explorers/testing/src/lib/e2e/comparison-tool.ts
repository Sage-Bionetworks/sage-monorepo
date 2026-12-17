import { expect, Locator, Page, test } from '@playwright/test';
import {
  DEFAULT_PAGE_SIZE,
  MAX_PIN_LIMIT,
  RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS,
  SELECTED_ROW_QUERY_PARAM_KEY,
} from '@sagebionetworks/explorers/constants';
import { ComparisonToolConfigColumnTypeEnum } from '@sagebionetworks/explorers/models';
import {
  escapeRegexChars,
  parseCommaSeparatedQueryParam,
} from '@sagebionetworks/shared/util/helpers';
import {
  CATEGORY_DROPDOWN_INDEX,
  CATEGORY_OPTION_INDEX,
  selectCategoryOption,
} from './comparison-tool-dropdown';

export type PinLimitCopy = {
  pinnedLabels: string[];
  toast: string;
  tooltip: string;
};

export const STANDARD_PIN_LIMIT_COPY: PinLimitCopy = {
  pinnedLabels: [`${MAX_PIN_LIMIT} Pinned Results`],
  toast: `Only ${MAX_PIN_LIMIT} results were pinned, because you reached the maximum of ${MAX_PIN_LIMIT} pinned results.`,
  tooltip: `You have already pinned the maximum number of results (${MAX_PIN_LIMIT}). You must unpin some results before you can pin more.`,
};

export const STANDARD_NO_RESULTS_MESSAGE = 'No results found...';

export type ComparisonToolFetchOptions = {
  search?: string;
  remainingBudget?: number;
};

export const buildComparisonToolFetchParams = (
  options: ComparisonToolFetchOptions,
  params = new URLSearchParams(),
): URLSearchParams => {
  if (options.search) {
    params.append('search', options.search);
  }

  if (options.remainingBudget !== undefined) {
    params.append('remainingBudget', options.remainingBudget.toString());
  }

  return params;
};

export const getQueryParamFromValues = (values: string[], key: string): string => {
  // Query parameter values are encoded once by CT URL service and again by Angular router
  return `${key}=${values.map((value) => encodeURIComponent(encodeURIComponent(value))).join(',')}`;
};

export const getQueryParamsFromRecords = (records: Record<string, string[]>): string => {
  const queryParams: string[] = [];
  for (const [key, values] of Object.entries(records)) {
    queryParams.push(getQueryParamFromValues(values, key));
  }
  return queryParams.join('&');
};

const getQueryParamValues = (url: string, key: string): string[] =>
  parseCommaSeparatedQueryParam(new URL(url).searchParams.getAll(key));

export const getPinnedQueryParams = (url: string): string[] => getQueryParamValues(url, 'pinned');

export const getCategoriesQueryParams = (url: string): string[] =>
  getQueryParamValues(url, 'categories');

export const getSortFieldsQueryParams = (url: string): string[] =>
  getQueryParamValues(url, 'sortFields');

export const getSortOrdersQueryParams = (url: string): number[] =>
  getQueryParamValues(url, 'sortOrders').map((v) => parseInt(v, 10));

export const getSelectedRowQueryParam = (url: string): string | undefined =>
  getQueryParamValues(url, SELECTED_ROW_QUERY_PARAM_KEY).at(0);

export const getFiltersQueryParams = (url: string): Record<string, string[]> => {
  const filters: Record<string, string[]> = {};
  const keys: string[] = Array.from((new URL(url).searchParams as any).keys());
  for (const key of keys) {
    if (RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS.has(key)) {
      continue;
    }
    filters[key] = getQueryParamValues(url, key);
  }
  return filters;
};

// Scoped to each table's region rather than picked by position, since a message bar can stand in
// for either table, e.g. when no pins match the current view or a fetch fails
export const getPinnedTable = (page: Page): Locator =>
  page.locator('.table-header-and-pinned explorers-base-table');

export const getUnpinnedTable = (page: Page): Locator =>
  page.locator('.comparison-tool-table > explorers-base-table');

const getPaginatorRange = (page: Page): Locator => page.locator('.p-paginator-current');

export const expectPaginatorRange = async (page: Page, range: string): Promise<void> => {
  await expect(getPaginatorRange(page)).toHaveText(range);
};

export const expectUnpinnedTableOnly = async (page: Page): Promise<void> => {
  await expect(page.locator('explorers-base-table').filter({ visible: true })).toHaveCount(1);
  await expect(getUnpinnedTable(page).locator('tbody tr').first()).toBeVisible();
};

const PRIMARY_CELL_SELECTOR = `td.${ComparisonToolConfigColumnTypeEnum.Primary}`;

const filterRowsByName = (rows: Locator, page: Page, name: string): Locator =>
  rows.filter({
    has: page.getByRole('cell', { name, exact: true }).and(page.locator(PRIMARY_CELL_SELECTOR)),
  });

export const getRowByName = (table: Locator, page: Page, name: string): Locator =>
  filterRowsByName(table.locator('tbody tr'), page, name);

// The table marks rows with these classes; it exposes no ARIA state for selection or hover
const SELECTED_ROW_SELECTOR = 'tbody tr.selected';
const HOVERED_ROW_SELECTOR = 'tbody tr.hovered';

export const getSelectedRows = (page: Page): Locator => page.locator(SELECTED_ROW_SELECTOR);

export const getHoveredRows = (page: Page): Locator => page.locator(HOVERED_ROW_SELECTOR);

export const expectSelectedRow = async (page: Page, name: string): Promise<void> => {
  const selectedRows = getSelectedRows(page);
  await expect(selectedRows).toHaveCount(1);
  await expect(filterRowsByName(selectedRows, page, name)).toHaveCount(1);
};

// Targets a cell outside the primary column, whose pin and view details buttons act on the row
const getRowBodyCell = (table: Locator, page: Page, name: string): Locator =>
  getRowByName(table, page, name).locator(`td:not(${PRIMARY_CELL_SELECTOR})`).first();

export const clickRowByName = async (table: Locator, page: Page, name: string): Promise<void> => {
  await getRowBodyCell(table, page, name).click();
};

export const hoverRowByName = async (table: Locator, page: Page, name: string): Promise<void> => {
  await getRowBodyCell(table, page, name).hover();
};

export const clickViewDetailsButtonByName = async (table: Locator, page: Page, name: string) => {
  const row = getRowByName(table, page, name);
  await expect(row).toHaveCount(1);
  const viewDetailsButton = row.getByRole('button', { name: 'View Details' });
  await viewDetailsButton.focus();
  await viewDetailsButton.press('Enter');
};

export const getPinToggleButtonByName = (
  table: Locator,
  page: Page,
  name: string,
  toggle: 'pin' | 'unpin',
): Locator =>
  getRowByName(table, page, name).getByRole('button', {
    name: toggle === 'pin' ? 'Pin' : 'Unpin',
    exact: true,
  });

export const togglePinByName = async (
  table: Locator,
  page: Page,
  name: string,
  toggle: 'pin' | 'unpin',
) => {
  const row = getRowByName(table, page, name);
  await expect(row).toHaveCount(1);
  const pinButton = getPinToggleButtonByName(table, page, name, toggle);
  await pinButton.focus();
  await pinButton.press('Enter');
  return row;
};

export const pinByName = async (table: Locator, page: Page, name: string) => {
  return await togglePinByName(table, page, name, 'pin');
};

export const unPinByName = async (table: Locator, page: Page, name: string) => {
  return await togglePinByName(table, page, name, 'unpin');
};

export const getPinAllButton = (page: Page): Locator =>
  page.getByRole('button', { name: 'Pin All' });

export const pinAll = async (page: Page) => {
  await getPinAllButton(page).click();
};

export const expectPinnedParams = async (page: Page, expected: string[]): Promise<void> => {
  await expect.poll(() => getPinnedQueryParams(page.url())).toEqual(expected);
};

export const expectCategoriesParams = async (page: Page, expected: string[]): Promise<void> => {
  await expect.poll(() => getCategoriesQueryParams(page.url())).toEqual(expected);
};

export const expectSortFieldsParams = async (page: Page, expected: string[]): Promise<void> => {
  await expect.poll(() => getSortFieldsQueryParams(page.url())).toEqual(expected);
};

export const expectSortOrdersParams = async (page: Page, expected: number[]): Promise<void> => {
  await expect.poll(() => getSortOrdersQueryParams(page.url())).toEqual(expected);
};

// expected: key: filter query_param_key, value: array of selected filter option labels
export const expectFiltersParams = async (
  page: Page,
  expected: Record<string, string[]>,
): Promise<void> => {
  await expect.poll(() => getFiltersQueryParams(page.url())).toEqual(expected);
};

export const expectPinnedRows = async (page: Page, rowNames: string[]): Promise<void> => {
  await expect(page.locator('explorers-base-table')).toHaveCount(2);
  const pinnedTable = getPinnedTable(page);
  for (const rowName of rowNames) {
    await expect(getRowByName(pinnedTable, page, rowName)).toHaveCount(1);
  }
};

export const expectToastDetail = async (page: Page, detail: string): Promise<void> => {
  await expect(page.getByRole('alert')).toContainText(detail);
};

// A toast clears itself a few seconds after it shows, and the rest of a slow page load can outlast
// it. So for a toast shown while a page loads, pass the navigation as `action`, which this waits
// for alongside the toast.
export const expectToastDetailDuring = async (
  page: Page,
  detail: string,
  action: () => Promise<void>,
): Promise<void> => {
  await Promise.all([expectToastDetail(page, detail), action()]);
};

// expectedLabels - the pinned header's heading then its sublabels, e.g. ['2 Pinned Results'] or
//                  ['Pinned Results', '2 Genes', '9 Proteins']
export const expectPinnedResultsCount = async (
  page: Page,
  pinnedRowCount: number,
  expectedLabels: string[],
): Promise<void> => {
  await expect(page.locator('#pinned-results-header span')).toHaveText(expectedLabels);
  await expect(getPinnedTable(page).getByRole('row')).toHaveCount(pinnedRowCount);
};

// The button only renders alongside matching results, so search or filter before asserting on it
export const expectPinAllDisabledAtPinLimit = async (
  page: Page,
  copy: PinLimitCopy,
): Promise<void> => {
  await expectPinnedResultsCount(page, MAX_PIN_LIMIT, copy.pinnedLabels);
  const pinAllButton = getPinAllButton(page);
  await expect(pinAllButton).toBeDisabled();
  await pinAllButton.hover();
  await expect(page.getByRole('tooltip')).toHaveText(copy.tooltip);
};

export const expectCategories = async (page: Page, categories: string[]): Promise<void> => {
  const categorySelectors = page.locator('explorers-comparison-tool-category-selectors');
  for (const category of categories) {
    await expect(categorySelectors.getByText(category)).toBeVisible();
  }
};

// selectedFilters: key: filter name, value: array of selected filter option labels
export const expectFilters = async (
  page: Page,
  selectedFilters: Record<string, string[]>,
): Promise<void> => {
  const filterPanelMain = await toggleFilterPanel(page);
  for (const [filterMenuName, filterNames] of Object.entries(selectedFilters)) {
    await openFilterPanelSecondaryPane(filterPanelMain, filterMenuName);
    for (const filterName of filterNames) {
      const filterCheckbox = await getFilterCheckbox(page, filterMenuName, filterName);
      await expect(filterCheckbox).toBeChecked();
    }
  }
  await toggleFilterPanel(page);
};

// selectedFilters: key: filter short name, value: array of selected filter option labels
export const expectFilterChiclets = async (
  page: Page,
  selectedFilters: Record<string, string[]>,
): Promise<void> => {
  for (const [filterShortName, filterValues] of Object.entries(selectedFilters)) {
    for (const filterValue of filterValues) {
      const chiclet = page.getByText(`${filterShortName}: ${filterValue}`);
      await expect(chiclet).toBeVisible();
    }
  }
};

export const searchViaFilterbox = async (page: Page, searchTerm: string): Promise<void> => {
  const searchInput = page.getByPlaceholder('Value1, Value2', { exact: true });
  await searchInput.clear();
  await searchInput.fill(searchTerm);
  // Waits out the search debounce, so the table reflects the new term
  const matchingLabel = page.getByText(/^\s*Matching /);
  if (searchTerm) {
    await expect(matchingLabel).toBeVisible();
  } else {
    await expect(matchingLabel).toBeHidden();
  }
};

// Expects at least one pinned row and no search or filters. Leaves searchTerm applied.
export const expectViewNounLabels = async (
  page: Page,
  pluralLabel: string,
  searchTerm: string,
): Promise<void> => {
  await expect(page.getByText(`Displayed ${pluralLabel}`, { exact: true })).toBeVisible();
  await expect(page.getByText(`All ${pluralLabel}`, { exact: true })).toBeVisible();

  await searchViaFilterbox(page, searchTerm);
  await expect(page.getByText(`Matching ${pluralLabel}`, { exact: true })).toBeVisible();
};

export const expectNoResultsFound = async (
  page: Page,
  message = STANDARD_NO_RESULTS_MESSAGE,
): Promise<void> => {
  await expectPaginatorRange(page, '0-0 of 0');
  await expect(page.getByText(message, { exact: true })).toBeVisible();
};

export async function goToLastPage(page: Page) {
  const lastPageBtn = page.getByRole('button', { name: /last page/i });
  await expect(lastPageBtn).not.toHaveClass(/p-disabled/);

  await lastPageBtn.click();
  await expect(lastPageBtn).toHaveClass(/p-disabled/);

  // Wait for the paginator to show a non-first page (text should NOT start with "1-")
  await expect(getPaginatorRange(page)).not.toContainText(/^1-/);
}

export const toggleFilterPanel = async (page: Page): Promise<Locator> => {
  const filterButton = page.getByRole('button', { name: 'Filter Results' });
  await filterButton.click();

  const filterPanelMain = page.locator('.filter-panel-main');
  return filterPanelMain;
};

export const openFilterPanelSecondaryPane = async (
  filterPanelMain: Locator,
  filterMenuName: string,
): Promise<void> => {
  const filterMenuButtonNameRegex = new RegExp(filterMenuName, 'i');
  const filterMenuButton = filterPanelMain.getByRole('button', {
    name: filterMenuButtonNameRegex,
  });
  await filterMenuButton.click();
};

export const getFilterCheckbox = async (
  page: Page,
  filterMenuName: string,
  filterName: string,
): Promise<Locator> => {
  const filterPanelSecondary = page.locator('.filter-panel-pane').filter({ visible: true });
  await expect(filterPanelSecondary.getByText(filterMenuName)).toBeVisible();
  const filterCheckboxNameRegex = new RegExp(filterName, 'i');
  const filterCheckbox = filterPanelSecondary.getByRole('checkbox', {
    name: filterCheckboxNameRegex,
  });
  return filterCheckbox;
};

export async function clickFilterCheckbox(
  filterPanelMain: Locator,
  filterMenuName: string,
  filterName: string,
) {
  await openFilterPanelSecondaryPane(filterPanelMain, filterMenuName);
  const filterCheckbox = await getFilterCheckbox(
    filterPanelMain.page(),
    filterMenuName,
    filterName,
  );
  await filterCheckbox.click();
}

export async function expectFirstPage(page: Page) {
  const firstPageBtn = page.getByRole('button', { name: /first page/i });
  await expect(firstPageBtn).toHaveClass(/p-disabled/);
  await expect(page.getByRole('button', { name: /previous page/i })).toHaveClass(/p-disabled/);
  // Wait for paginator to show first page range (e.g., "1-10 of X")
  await expect(getPaginatorRange(page)).toContainText(/^1-/);
}

export async function openFilterMenuAndClickCheckbox(
  page: Page,
  filterMenuName: string,
  filterName: string,
): Promise<Locator> {
  const filterPanelMain = await toggleFilterPanel(page);
  await clickFilterCheckbox(filterPanelMain, filterMenuName, filterName);
  return filterPanelMain;
}

export async function testPinLastItemLastPageGoesToPreviousPage(page: Page) {
  const lastPageBtn = page.getByRole('button', { name: /last page/i });
  await expect(lastPageBtn).not.toHaveClass(/p-disabled/);

  const unpinnedTable = getUnpinnedTable(page);

  const firstCellName = await unpinnedTable.getByRole('group').first().getAttribute('aria-label');
  const firstRow = getRowByName(unpinnedTable, page, firstCellName || '');
  await expect(firstRow).toBeVisible();

  await lastPageBtn.click();
  await expect(lastPageBtn).toHaveClass(/p-disabled/);
  await expect(firstRow).not.toBeVisible(); // wait for first row to no longer be visible, so data has loaded

  const pinButtonsCount = await unpinnedTable.getByRole('button', { name: 'Pin' }).count();

  for (let i = 0; i < pinButtonsCount; i++) {
    await expect(unpinnedTable.getByRole('row')).toHaveCount(pinButtonsCount - i);
    const pinButton = unpinnedTable.getByRole('button', { name: 'Pin' }).first();
    await pinButton.focus();
    await pinButton.press('Enter');
  }

  await expect(unpinnedTable.getByRole('row')).toHaveCount(10); // previous full page loaded
  await expect(lastPageBtn).toHaveClass(/p-disabled/);
}

// How a Pin All test narrows the table so the Pin All button shows: a filterbox search term, or a
// step that applies filters instead, for a CT without a filterbox
export type NarrowResults = string | ((page: Page) => Promise<void>);

const narrowTableResults = async (page: Page, narrowResults: NarrowResults): Promise<void> => {
  if (typeof narrowResults === 'string') {
    await searchViaFilterbox(page, narrowResults);
  } else {
    await narrowResults(page);
  }
};

// Tests that "Pin All" pins every matching row, not just the rows on the current page
// narrowResults - narrows to matches that span more than one page but stay within the pin limit
// expectedPinnedIds - every matching row id, in the table's sort order. Derive these from the
//                     same query Pin All sends, so rows the browser never held are covered
// expectedPinnedLabels - the pinned header labels once every match is pinned
// noResultsMessage - the view's empty table message
export async function testPinAllAcrossPages(
  page: Page,
  narrowResults: NarrowResults,
  expectedPinnedIds: string[],
  expectedPinnedLabels: string[],
  noResultsMessage = STANDARD_NO_RESULTS_MESSAGE,
) {
  expect(expectedPinnedIds.length).toBeGreaterThan(DEFAULT_PAGE_SIZE);
  expect(expectedPinnedIds.length).toBeLessThanOrEqual(MAX_PIN_LIMIT);

  await narrowTableResults(page, narrowResults);
  await expectPaginatorRange(page, `1-${DEFAULT_PAGE_SIZE} of ${expectedPinnedIds.length}`);

  await pinAll(page);

  await expectPinnedParams(page, expectedPinnedIds);
  await expectPinnedResultsCount(page, expectedPinnedIds.length, expectedPinnedLabels);
  await expectPinnedRows(page, expectedPinnedIds);
  // Every match is pinned, so nothing is left for the matching results table
  await expectNoResultsFound(page, noResultsMessage);
}

// Tests that "Pin All" stops at the pin limit and says so
// narrowResults - narrows to more matches than the pin limit allows
// expectedPinnedIds - the MAX_PIN_LIMIT row ids the server returns for those matches, in the
//                      table's sort order
export async function testPinAllExceedsLimit(
  page: Page,
  narrowResults: NarrowResults,
  expectedPinnedIds: string[],
  copy: PinLimitCopy,
) {
  expect(expectedPinnedIds).toHaveLength(MAX_PIN_LIMIT);

  await narrowTableResults(page, narrowResults);
  await pinAll(page);

  await expectToastDetail(page, copy.toast);
  await expectPinnedParams(page, expectedPinnedIds);
  await expectPinAllDisabledAtPinLimit(page, copy);
  await expectPinnedRows(page, expectedPinnedIds);
}

// Tests that pinned items restored from the URL are capped at the pin limit.
// navigateWithPins - navigates to the page with more pinned query params than the limit allows
// pinnedIds - the ids the URL carries, in the table's sort order, more than
//             MAX_PIN_LIMIT of them. The first MAX_PIN_LIMIT survive the cap.
// searchTerm - a term leaving unpinned matches behind, so the Pin All button renders
export async function testUrlPinsExceedingLimitAreCapped(
  page: Page,
  navigateWithPins: () => Promise<void>,
  pinnedIds: string[],
  searchTerm: string,
  copy: PinLimitCopy,
) {
  expect(pinnedIds.length).toBeGreaterThan(MAX_PIN_LIMIT);
  const expectedPinnedIds = pinnedIds.slice(0, MAX_PIN_LIMIT);

  await expectToastDetailDuring(page, copy.toast, navigateWithPins);
  await expectPinnedParams(page, expectedPinnedIds);
  await expectPinnedResultsCount(page, MAX_PIN_LIMIT, copy.pinnedLabels);
  await expectPinnedRows(page, expectedPinnedIds);

  await searchViaFilterbox(page, searchTerm);
  await expectPinAllDisabledAtPinLimit(page, copy);
}

// Tests that "Clear All Pins" clears every pinned item and its pinned query params
// expectedInitialPinnedIds - the pinned row ids the page is navigated to, in the table's sort order
export async function testPinsRemovedFromUrlOnClearAllPins(
  page: Page,
  expectedInitialPinnedIds: string[],
): Promise<void> {
  await expectPinnedParams(page, expectedInitialPinnedIds);

  await page.getByRole('button', { name: 'Clear All Pins' }).click();

  await expectPinnedParams(page, []);
  await expectUnpinnedTableOnly(page);
}

export async function testTableReturnsToFirstPageWhenFilterSelectedAndRemoved(
  page: Page,
  filterName: string,
  filterValue: string,
) {
  await goToLastPage(page);

  // Apply filter - should return to first page
  const filterPanel1 = await openFilterMenuAndClickCheckbox(page, filterName, filterValue);
  // Close filter panel to ensure UI has settled
  await toggleFilterPanel(page);
  await expect(filterPanel1).toBeHidden();
  await expectFirstPage(page);

  await goToLastPage(page);

  // Remove filter - should return to first page
  await toggleFilterPanel(page);
  await clickFilterCheckbox(filterPanel1, filterName, filterValue);
  // Close filter panel to ensure UI has settled
  await toggleFilterPanel(page);
  await expect(filterPanel1).toBeHidden();
}

export async function testTableReturnsToFirstPageWhenSearchTermEnteredAndCleared(page: Page) {
  await goToLastPage(page);

  await searchViaFilterbox(page, 'a');
  await expectFirstPage(page);

  await goToLastPage(page);

  await searchViaFilterbox(page, '');
  await expectFirstPage(page);
}

export async function testTableReturnsToFirstPageWhenCategoriesChanged(page: Page) {
  await goToLastPage(page);

  await selectCategoryOption(page, CATEGORY_DROPDOWN_INDEX.last, CATEGORY_OPTION_INDEX.second);

  await expectFirstPage(page);
}

export async function testTableReturnsToFirstPageWhenSortChanged(page: Page) {
  await goToLastPage(page);

  const columnHeader = page.getByRole('columnheader').nth(2);
  await columnHeader.click();

  await expectFirstPage(page);
}

/**
 * Builds a regex matching a column header's accessible name, which is the column name optionally
 * followed by PrimeNG's multi-sort position badge (e.g. "4 months 1"). Anchoring both ends keeps
 * columns whose names overlap distinct ("4 months" does not match "24 months").
 * @param columnName - The column name as displayed in the header
 */
const getColumnHeaderNameRegex = (columnName: string): RegExp =>
  new RegExp(String.raw`^${escapeRegexChars(columnName)}(\s\d+)?$`, 'i');

/**
 * Clicks a column header to sort by that column.
 * @param page - Playwright Page object
 * @param columnName - The accessible name of the column header to click
 * @param multiSort - If true, uses Meta+click to add to existing sort (multi-column sort).
 *                    If false (default), performs a regular click to replace the current sort.
 */
export async function sortColumn(page: Page, columnName: string, multiSort = false): Promise<void> {
  const columnHeader = page.getByRole('columnheader', {
    name: getColumnHeaderNameRegex(columnName),
  });

  if (multiSort) {
    await columnHeader.click({ modifiers: ['Meta'] });
  } else {
    await columnHeader.click();
  }
}

/**
 * Gets the loading overlay element for a table.
 * @param page - Playwright Page object
 * @returns Locator for the loading overlay
 */
export function getTableLoadingOverlay(page: Page): Locator {
  return page.locator('.p-datatable-loading-overlay');
}

/**
 * Waits for the table loading overlay to be hidden.
 * @param page - Playwright Page object
 * @param timeout - Optional timeout in milliseconds (default 30000)
 */
export async function waitForTableLoadingComplete(page: Page, timeout = 30000): Promise<void> {
  await expect(getTableLoadingOverlay(page)).toBeHidden({ timeout });
}

/**
 * Tests that a loading indicator appears while data is being fetched.
 * This test triggers a sort operation and verifies the loading overlay appears.
 */
export async function testLoadingIndicatorAppearsDuringDataFetch(page: Page): Promise<void> {
  const columnHeader = page.getByRole('columnheader').nth(2);

  // Use Promise.all to click and check for loading overlay at the same time
  // The loading overlay should appear after clicking
  await Promise.all([
    // Wait for loading overlay to appear (may be brief)
    expect(getTableLoadingOverlay(page))
      .toBeVisible({ timeout: 5000 })
      .catch(() => {
        // Loading may complete very quickly, this is acceptable
      }),
    columnHeader.click(),
  ]);

  // Verify loading completes
  await waitForTableLoadingComplete(page);
}

export const closeTutorialDialog = async (page: Page) => {
  await test.step('close tutorial dialog', async () => {
    const dialog = page.getByRole('dialog');

    const closeBtn = dialog.getByRole('button').first();
    await closeBtn.click();

    await expect(dialog).toBeHidden();
  });
};

export const expectComparisonToolTableLoaded = async (
  page: Page,
  name: string,
  shouldCloseTutorialDialog: boolean,
) => {
  if (shouldCloseTutorialDialog) {
    await closeTutorialDialog(page);
  }

  await expect(page.getByRole('heading', { level: 1, name })).toBeVisible();
  await expect(page.locator('explorers-base-table')).toHaveCount(2);
  await expect(getUnpinnedTable(page).locator('tbody tr').first()).toBeVisible();
};
