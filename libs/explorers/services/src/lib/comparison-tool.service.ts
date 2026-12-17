import {
  computed,
  DestroyRef,
  effect,
  inject,
  Injectable,
  linkedSignal,
  signal,
  Signal,
  untracked,
  WritableSignal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  DEFAULT_SORT_ORDER,
  getPinLimitTooltip,
  getPinLimitWarning,
  MAX_PIN_LIMIT,
  RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS,
} from '@sagebionetworks/explorers/constants';
import {
  ComparisonToolColumn,
  ComparisonToolConfig,
  ComparisonToolConfigColumn,
  ComparisonToolConfigFilter,
  ComparisonToolFilter,
  ComparisonToolNouns,
  ComparisonToolPage,
  ComparisonToolQuery,
  ComparisonToolUrlParams,
  ComparisonToolViewConfig,
  HeatmapDetailsPanelData,
  PinnedItemsQuery,
  PinnedResultsCounts,
  SortOrder,
} from '@sagebionetworks/explorers/models';
import { isEqual, xor } from 'lodash';
import { SortMeta } from 'primeng/api';
import { TableLazyLoadEvent } from 'primeng/table';
import type { Observable } from 'rxjs';
import {
  catchError,
  combineLatest,
  defaultIfEmpty,
  defer,
  EMPTY,
  finalize,
  map,
  of,
  Subject,
  switchMap,
} from 'rxjs';
import { VALID_PAGE_SIZES } from './app-storage.constants';
import { AppStorageService } from './app-storage.service';
import { ComparisonToolCoordinatorService } from './comparison-tool-coordinator.service';
import { ComparisonToolHelperService } from './comparison-tool-helper.service';
import { ComparisonToolUrlService } from './comparison-tool-url.service';
import { ErrorOverlayService } from './error-overlay.service';
import { HttpErrorReportLevelEnum, isBadRequestError, reportHttpError } from './http-request-error';
import { LoggerService } from './logger.service';
import { ToastNotificationService } from './toast-notification.service';

/**
 * Fallback width applied when a column's configured column_width is invalid (non-positive). The
 * OpenAPI contract declares column_width as `minimum: 1`, so any value <= 0 is treated as bad config.
 */
export const DEFAULT_COLUMN_WIDTH_PX = 300;

export const RESERVED_FILTER_KEY_MESSAGE =
  'Filter query_param_key collides with a reserved comparison tool URL param; the filter cannot round-trip through the URL.';

export const UNMATCHED_URL_CATEGORIES_MESSAGE =
  'URL categories match no comparison tool config; falling back to the default selection.';

export const UNMATCHED_KEEP_STATE_LINK_CATEGORIES_MESSAGE =
  'Link categories match no comparison tool config; keeping the current selection.';

export const COMPARISON_TOOL_CONFIG_ERROR_MESSAGE = 'Error retrieving comparison tool config';

export const UNPINNED_FETCH_ERROR_MESSAGE = 'Error fetching unpinned rows';

export const PINNED_FETCH_ERROR_MESSAGE = 'Error fetching pinned rows';

export const PIN_ALL_ERROR_MESSAGE = 'Error pinning all matching rows';

export const SELECTED_ROW_NOT_FOUND_MESSAGE = 'Selected row not found in the loaded rows';

export const SELECTED_ROW_FETCH_ERROR_MESSAGE = 'Error fetching the selected row';

export const UNMATCHED_URL_SELECTED_ROW_MESSAGE =
  'URL selected row matches no row in the results; falling back to the first row.';

export const ComparisonToolSentryTagEnum = {
  Page: 'comparison_tool.page',
  DropdownSelection: 'comparison_tool.dropdown_selection',
} as const;

export const DROPDOWN_SELECTION_TAG_SEPARATOR = ' / ';

/**
 * Result of a comparison tool data fetch. `data` is the rows to render; `totalCount` is the value
 * the corresponding results-count signal should be set to (unpinned: total matching rows across
 * pages; pinned: the number of pinned rows returned). `hasRowsForPrebudgetedParents` is read from
 * unpinned results only: whether any row of the pinned parents is still unpinned, or null when the
 * request sent no prebudgeted parents. `selectedRowLookup` is also read from unpinned results only:
 * whether the row the request asked about is anywhere in the results, not just on this page, or
 * absent when the request didn't ask.
 */
export interface ComparisonToolFetchResult<T> {
  data: T[];
  totalCount: number;
  hasRowsForPrebudgetedParents?: boolean | null;
  selectedRowLookup?: SelectedRowLookup;
}

export interface SelectedRowLookup {
  rowId: string;
  inResults: boolean;
}

/**
 * A pinned fetch result tagged with the view identity, dropdown selection, and cached pins that were
 * current when it was requested.
 */
interface PinnedFetchResult<T> extends ComparisonToolFetchResult<T> {
  identity: ViewIdentity;
  dropdownSelection: string[];
  requestedPins: string[];
}

/**
 * The pair of data keys that identifies a view's id space. Views that share a row key can still
 * differ by parent key (e.g. RNA and Protein both key rows by `composite_id`), so only the pair
 * tells them apart.
 */
interface ViewIdentity {
  rowIdDataKey: string;
  parentIdDataKey: string | null;
}

/**
 * Checks whether the view is a child view, i.e. it has a parent key that differs from its row key.
 * A view whose parent key equals its row key is self-parented, not a child view, because its rows
 * are their own parents.
 */
const isChildIdentity = (
  identity: ViewIdentity,
): identity is ViewIdentity & { parentIdDataKey: string } =>
  !!identity.parentIdDataKey && identity.parentIdDataKey !== identity.rowIdDataKey;

/**
 * Fetches the rows matching the current query across all pages, capped at `remainingBudget`, so
 * "pin all" can pin matches the browser is not currently holding. `totalElements` is the full match
 * count, which is what makes truncation detectable: `totalElements > rows.length` means the budget
 * ran out before every match was returned.
 *
 * In a child view the budget counts new parents instead of rows, and `prebudgetedParentIds`
 * holds the pinned parents, whose children come back without spending it.
 */
export type PinAllFetch<T> = (
  query: ComparisonToolQuery,
  remainingBudget: number,
  prebudgetedParentIds?: string[],
) => Observable<{ rows: T[]; totalElements: number }>;

/**
 * Fetches one row by its id, under the query's filters, for a selected row that isn't among the
 * loaded rows, such as a URL's row on another page or a pin the pin limit cut. Emits undefined when
 * no row in the results has that id.
 */
export type SelectedRowFetch<T> = (
  query: ComparisonToolQuery,
  rowId: string,
) => Observable<T | undefined>;

// How a lookup of the selected row ended. `failed` is a request that may succeed later, such as a
// 503, so the row stays selected. A 400 means the id can't name a row, so it ends `invalid`.
type SelectedRowLookupOutcome<T> =
  | { kind: 'found'; row: T }
  | { kind: 'missing' }
  | { kind: 'invalid' }
  | { kind: 'failed' };

/** Core state management service for comparison tool pages. */
@Injectable()
export class ComparisonToolService<T> {
  private readonly toastNotificationService = inject(ToastNotificationService);
  private readonly urlService = inject(ComparisonToolUrlService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly helperService = inject(ComparisonToolHelperService);
  private readonly coordinatorService = inject(ComparisonToolCoordinatorService);
  private readonly appStorageService = inject(AppStorageService);
  private readonly errorOverlayService = inject(ErrorOverlayService);
  private readonly logger = inject(LoggerService).forSource('ComparisonToolService');

  // Cache column selections only for dropdown selections up to this length
  // Currently, Differential Expression has 3 dropdowns, but we only want to cache selections
  // for the first 2 levels. Disease Correlation has 2 dropdowns, so all selections are cached.
  // If future tools have more dropdowns and different column selection caching requirements,
  // this depth value may need to be included in the ui_config instead, so the cutoff can be set per tool.
  private readonly COLUMN_CACHE_DEPTH = 2;
  private readonly DEFAULT_MULTI_SORT_META: SortMeta[] = [];
  readonly FIRST_PAGE_NUMBER = 0;
  private readonly DEFAULT_VIEW_CONFIG: ComparisonToolViewConfig = {
    selectorsWikiParams: {},
    headerTitle: '',
    filterResultsButtonTooltip: 'Filter results',
    showSignificanceControls: true,
    viewDetailsTooltip: 'View detailed results',
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    viewDetailsClick: (_rowData: unknown) => {
      return;
    },
    legendEnabled: true,
    legendPanelConfig: {
      colorChartLowerLabel: '',
      colorChartUpperLabel: '',
      colorChartText: '',
      sizeChartLowerLabel: '',
      sizeChartUpperLabel: '',
      sizeChartText: '',
    },
    rowIdDataKey: '_id',
    allowPinnedImageDownload: true,
    linkExportField: 'link_url',
    showTableSearch: true,
  };

  // Private State Signals
  private readonly viewConfigSignal = signal<ComparisonToolViewConfig>(this.DEFAULT_VIEW_CONFIG);
  private readonly configsSignal = signal<ComparisonToolConfig[]>([]);
  private readonly isLegendVisibleSignal = signal(false);
  private readonly isTutorialVisibleSignal = signal(!this.appStorageService.isTutorialHidden());
  // A pin edit held until the user confirms it may drop hidden pins (see `editPinsConfirmingOverwrite`)
  private readonly pendingPinEditSignal = signal<(() => void) | null>(null);
  private readonly pinLimitSignal = signal<number>(MAX_PIN_LIMIT);
  private readonly columnsForDropdownsSignal = signal<Map<string, ComparisonToolColumn[]>>(
    new Map(),
  );
  private readonly unpinnedDataSignal = signal<T[]>([]);
  private readonly hasCompletedUnpinnedFetchSignal = signal(false);
  private readonly pinnedDataSignal = signal<T[]>([]);
  private readonly querySignal = signal<ComparisonToolQuery>({
    categories: [],
    pinnedItems: [],
    pageNumber: this.FIRST_PAGE_NUMBER,
    pageSize: this.appStorageService.getPageSize(),
    multiSortMeta: this.DEFAULT_MULTI_SORT_META,
    searchTerm: null,
    filters: [],
  });
  // The view the pinned items cache was recorded under. Only a pin write changes it, so after a view
  // switch it stays on the view the pins were made in, even once the new view's pinned rows land.
  // That is what tells `pinnedItemsQuery` to send the cached pins' parents in place of their ids.
  private readonly pinnedItemsIdentitySignal = signal<ViewIdentity | null>(null);
  // The view the pinned rows on screen were fetched under, set when a pinned fetch lands. Null until
  // then. Unlike the cache's identity, it moves to each new view once that view's pinned rows land,
  // so it tells whether `visiblePinIds` are ids of the active view.
  private readonly pinnedDataIdentitySignal = signal<ViewIdentity | null>(null);
  // The dropdown selection the pinned items cache was last written in, written with the cache.
  private readonly cachedPinsViewSignal = signal<string[] | null>(null);
  // Set when URL pins are written, until their rows land in the URL's view and the pins that match
  // no row are dropped (see `applyPinnedData`). Any other write replaces them, so it clears this.
  private hasUnconfirmedUrlPins = false;
  // Compared as a set: the same parents in any order, with or without duplicates, are unchanged.
  private readonly pinnedParentsSignal = signal<string[]>([], {
    equal: (a, b) => xor(a, b).length === 0,
  });
  // The parent of each cached pin, when the pins were made in a child view. Once another view's rows
  // land, the cached child rows are no longer on screen, so this is the only place their parents
  // survive. Replaced on every write of the cache, and filled in as rows land in the view the pins
  // were made in (see `writePinnedItems`).
  private readonly cachedPinParentByIdSignal = signal<ReadonlyMap<string, string>>(new Map());
  private readonly isInitializedSignal = signal(false);
  private readonly heatmapDetailsPanelDataSignal = signal<{
    data: HeatmapDetailsPanelData;
    event: Event;
  } | null>(null);
  private readonly isFilterPanelOpenSignal = signal(false);
  // Counters, not flags: `switchMap` runs a superseded fetch's `finalize` after the fetch that
  // superseded it has already started, so a stream briefly has two fetches pending.
  private readonly pendingUnpinnedFetchesSignal = signal(0);
  private readonly pendingPinnedFetchesSignal = signal(0);
  private readonly selectedRowIdSignal = signal<string | null>(null);
  // The selected row while it's being fetched by id, to check that it's still in the results, or,
  // once it's pinned during that fetch, until its pinned row lands.
  private readonly pendingSelectedRowIdSignal = signal<string | null>(null);
  private readonly fetchedSelectedRowSignal = signal<T | undefined>(undefined);
  private readonly selectedRowLookup$ = new Subject<{
    id: string | null;
    query: ComparisonToolQuery;
  }>();
  private readonly hoveredRowIdSignal = signal<string | null>(null);
  // Falls back to the selected row fetched by id, and then to the last matching row, since a sort
  // or page change can move the selected row off the rows on screen without deselecting it.
  private readonly selectedRowSignal = linkedSignal<
    { selectedRowId: string | null; rows: T[]; fetchedRow: T | undefined },
    T | undefined
  >({
    source: () => ({
      selectedRowId: this.selectedRowIdSignal(),
      rows: [...this.pinnedDataSignal(), ...this.unpinnedDataSignal()],
      fetchedRow: this.fetchedSelectedRowSignal(),
    }),
    computation: ({ selectedRowId, rows, fetchedRow }, previous) => {
      if (selectedRowId === null) return undefined;
      const isSelected = (row: T | undefined): row is T =>
        row !== undefined && this.rowId(row) === selectedRowId;
      return [...rows, fetchedRow, previous?.value].find(isSelected);
    },
  });
  // The pending row to look up. A row pinned while it's looked up, such as by Pin All, comes with the
  // pinned fetch instead. It stays pending until its pinned row lands, so it isn't reported missing
  // before then.
  private readonly selectedRowLookupId = computed(() => {
    const id = this.pendingSelectedRowIdSignal();
    return id !== null && !this.isPinned(id) ? id : null;
  });
  // The parts of the query that can change whether a row is in the results. A page, sort, or pin
  // change can't, so it doesn't send the lookup again.
  private readonly selectedRowLookupScope = computed(
    () => {
      const { categories, filters, searchTerm } = this.querySignal();
      return { categories, filters, searchTerm };
    },
    { equal: isEqual },
  );
  private readonly isPinningAllSignal = signal(false);
  private readonly pinnedFetchFailedSignal = signal(false);
  private readonly unpinnedFetchFailedSignal = signal(false);

  // Fetch streams: each fetch pushes a result observable onto these subjects, and switchMap keeps
  // only the latest in flight. A newer query cancels (unsubscribes) the prior request, so responses
  // can never be applied out of order. Unpinned and pinned are independent streams.
  //
  // Typed with `unknown` rather than `T`: the coordinator tracks the active CT service as
  // ComparisonToolService<unknown>, and a `Subject<...T...>` field would make that assignment
  // a compile error. The public fetch methods stay strongly typed, and each stream's apply callback
  // casts the result data back to `T[]`.
  private readonly unpinnedFetch$ = new Subject<Observable<ComparisonToolFetchResult<unknown>>>();
  private readonly pinnedFetch$ = new Subject<Observable<PinnedFetchResult<unknown>>>();
  private lastPinnedSource$: Observable<PinnedFetchResult<unknown>> | null = null;
  private lastUnpinnedSource$: Observable<ComparisonToolFetchResult<unknown>> | null = null;

  // Connect-Time Dependencies
  private pinAllFetch?: PinAllFetch<T>;
  private selectedRowFetch?: SelectedRowFetch<T>;
  private initialSelection: string[] | undefined;
  private page: ComparisonToolPage | undefined;

  // URL Sync State
  // What the URL holds as far as this service knows, to tell its own URL changes from external ones.
  private lastSyncedUrlParamsState: ComparisonToolUrlParams | null = null;
  // The latest state built while the pinned rows on screen matched the active view. After a switch to
  // a view with different id keys, the URL keeps it until that view's pinned rows land (see
  // `resolveUrlSyncState`).
  private lastConsistentUrlState: ComparisonToolUrlParams | null = null;
  // The missing selected row last reported, so a row that stays missing across fetches is reported
  // once rather than after every fetch. Selecting another row resets it.
  private lastReportedMissingRowId: string | null = null;
  // The selected row whose lookup failed, such as on a 503. It isn't missing, so it isn't reported
  // as missing; the next unpinned fetch says whether it's still in the results.
  private failedLookupRowId: string | null = null;

  // Public Readonly Signals
  readonly viewConfig = this.viewConfigSignal.asReadonly();
  readonly configs = this.configsSignal.asReadonly();
  readonly isLegendVisible = this.isLegendVisibleSignal.asReadonly();
  readonly isTutorialVisible = this.isTutorialVisibleSignal.asReadonly();
  readonly isOverwriteConfirmationVisible = computed(() => this.pendingPinEditSignal() !== null);
  readonly pinLimit = this.pinLimitSignal.asReadonly();
  readonly unpinnedData = this.unpinnedDataSignal.asReadonly();
  readonly hasCompletedUnpinnedFetch = this.hasCompletedUnpinnedFetchSignal.asReadonly();
  readonly pinnedData = this.pinnedDataSignal.asReadonly();
  // Unique parent ids of the pinned rows on screen, in row order. Empty if their view has no parent
  // key. Unlike `cachedPinParentIds`, it leaves out cached pins with no rows in this view.
  readonly pinnedParents = this.pinnedParentsSignal.asReadonly();
  readonly cachedPinsView = this.cachedPinsViewSignal.asReadonly();
  readonly isInitialized = this.isInitializedSignal.asReadonly();
  readonly heatmapDetailsPanelData = this.heatmapDetailsPanelDataSignal.asReadonly();
  readonly isFilterPanelOpen = this.isFilterPanelOpenSignal.asReadonly();
  readonly selectedRowId = this.selectedRowIdSignal.asReadonly();
  // The selected row, pinned or unpinned. Undefined when nothing is selected, or when the selected
  // row is neither among the loaded rows nor fetched by id.
  readonly selectedRow = this.selectedRowSignal.asReadonly();
  readonly hoveredRowId = this.hoveredRowIdSignal.asReadonly();
  readonly isPinningAll = this.isPinningAllSignal.asReadonly();
  // Set when the latest pinned fetch failed, until a pinned fetch succeeds or the pins are rewritten.
  // The pins stay cached, so `retryPinnedFetch` can still load them.
  readonly pinnedFetchFailed = this.pinnedFetchFailedSignal.asReadonly();
  // Set when the latest unpinned fetch failed, until an unpinned fetch succeeds
  readonly unpinnedFetchFailed = this.unpinnedFetchFailedSignal.asReadonly();
  readonly pendingFetches = computed(
    () =>
      this.pendingUnpinnedFetchesSignal() +
      this.pendingPinnedFetchesSignal() +
      (this.isPinningAllSignal() ? 1 : 0),
  );
  readonly isLoadingTableData = computed(() => this.pendingFetches() > 0);
  readonly isLoadingPinnedData = computed(() => this.pendingPinnedFetchesSignal() > 0);
  readonly isLoadingUnpinnedData = computed(() => this.pendingUnpinnedFetchesSignal() > 0);

  // Computed Query Accessors
  readonly query = this.querySignal.asReadonly();
  readonly dropdownSelection = computed(() => this.querySignal().categories);
  // set used to quickly check if an item is pinned
  readonly pinnedItemsSet = computed(() => new Set(this.querySignal().pinnedItems));
  // array exposed separately from query() to allow effects to depend only on pinnedItems changes
  readonly pinnedItems = computed(() => this.querySignal().pinnedItems);
  readonly pageNumber = computed(() => this.querySignal().pageNumber);
  readonly pageSize = computed(() => this.querySignal().pageSize);
  readonly pageSizeOptions = VALID_PAGE_SIZES;
  readonly multiSortMeta = computed(() => this.querySignal().multiSortMeta);
  readonly searchTerm = computed(() => this.querySignal().searchTerm);
  readonly filters = computed(() => this.querySignal().filters);
  readonly selectedFilters = computed(() => this.helperService.getSelectedFilters(this.filters()));
  readonly first = computed(() => this.pageNumber() * this.pageSize());

  // Row ids of the pinned rows on screen, which are what the URL records. They are the current
  // view's row ids once its pinned rows arrive. Usually a subset of the pinned items cache, but after
  // a switch to a view with different id keys, the cache holds a different view's row ids
  readonly visiblePinIds = computed(() => this.extractRowIds(this.pinnedData()));
  private readonly visiblePinIdsSet = computed(() => new Set(this.visiblePinIds()));

  // Config-Driven Signals
  readonly currentConfig: Signal<ComparisonToolConfig | null> = computed(() => {
    return this.findConfigForSelection(this.configsSignal(), this.dropdownSelection());
  });

  readonly rowIdDataKey = computed(
    () => this.currentConfig()?.row_id_data_key || this.viewConfig().rowIdDataKey,
  );
  readonly parentIdDataKey = computed(() => this.currentConfig()?.parent_id_data_key || null);
  readonly isChildView = computed(() => isChildIdentity(this.activeIdentity()));
  readonly nouns = computed<ComparisonToolNouns>(
    () => ({
      viewNoun: this.currentConfig()?.view_noun ?? null,
      parentNoun: this.isChildView() ? (this.currentConfig()?.parent_noun ?? null) : null,
    }),
    { equal: isEqual },
  );

  private readonly activeIdentity = computed<ViewIdentity>(
    () => ({ rowIdDataKey: this.rowIdDataKey(), parentIdDataKey: this.parentIdDataKey() }),
    { equal: isEqual },
  );

  readonly columns: Signal<ComparisonToolColumn[]> = computed(() => {
    const config = this.currentConfig();
    if (!config) return [];

    const configColumns = config.columns;
    if (!configColumns || configColumns.length === 0) return [];

    const savedColumns = this.columnsForDropdownsSignal().get(this.dropdownKey(config.dropdowns));
    return this.applyColumnPreferences(configColumns, savedColumns);
  });

  selectedColumns = computed(() => {
    return this.columns().filter((col) => col.selected);
  });

  // Results & Pin State Signals
  loadingRowCount = computed(() => this.currentConfig()?.row_count ?? '');
  unpinnedRowCount = signal<number>(0);
  hasRowsForPrebudgetedParents = signal<boolean | null>(null);
  pinnedRowCount = computed(() => this.pinnedData().length);
  private readonly pinnedParentsSet = computed(() => new Set(this.pinnedParents()));
  private readonly pinnedParentCount = computed(() => this.pinnedParents().length);
  // Count parents in any view with a parent key, not just child views.
  // Counting rows in the parent view would be wrong right after a switch from a child view:
  // until the parent rows land, pinnedData() still holds the child rows, so the row count could
  // exceed the pin limit.
  // Only the pins on screen count. Cached pins the active view can't show, including every pin
  // after a failed pinned fetch, don't count toward the limit, since the next pin edit replaces them
  readonly pinCount = computed(() =>
    this.parentIdDataKey() ? this.pinnedParentCount() : this.pinnedRowCount(),
  );
  // The cached pins the active view isn't showing, or null while that is unknown: while pinned rows
  // load, or after a switch until the active view's pinned rows land. After a failed pinned fetch,
  // every cached pin is hidden. In parent space, a pin is hidden when its parent has no rows on screen
  // or isn't known yet, including a parent the pin limit cut from the query.
  private readonly hiddenPins = computed<string[] | null>(() => {
    if (this.isLoadingPinnedData()) return null;
    const cachedPins = this.pinnedItems();
    if (this.pinnedFetchFailed()) return cachedPins;
    if (!isEqual(this.pinnedDataIdentitySignal(), this.activeIdentity())) return null;
    if (this.pinnedItemsQuery().itemIdSpace === 'row') {
      const visiblePinIdsSet = this.visiblePinIdsSet();
      return cachedPins.filter((id) => !visiblePinIdsSet.has(id));
    }
    const pinnedParentsSet = this.pinnedParentsSet();
    return cachedPins.filter((id) => {
      const parent = this.cachedPinParent(id);
      return parent === undefined || !pinnedParentsSet.has(parent);
    });
  });
  // Cached pins the active view isn't showing, counted as rows of the view they were pinned in
  readonly hiddenPinCount = computed(() => this.hiddenPins()?.length ?? null);
  // The distinct parents of the hidden pins. A pin with no known parent counts as its own parent,
  // which overcounts when several of them share one
  readonly hiddenParentPinCount = computed(() => {
    const hiddenPins = this.hiddenPins();
    if (hiddenPins === null) return null;
    return new Set(hiddenPins.map((id) => this.cachedPinParent(id) ?? id)).size;
  });

  /**
   * The counts to show in the pinned results header, unknown while any pinned fetch is in flight.
   * Both shown counts are read from `pinnedData()` (`pinCount` through the pinned parents), which
   * still holds the previous fetch's rows until the new ones land, e.g. RNA rows right after a switch
   * to Protein. `pinCount` itself stays numeric, since the pin limit and pin-all need a value while
   * rows load.
   *
   * `hiddenCount` is in the unit of the space the pins were made in. Pins made in the active view's
   * own row space, e.g. under another dropdown selection, count as rows, so a partly shown parent
   * counts once as pinned and its missing rows count as hidden. Pins made in another view count as
   * parents, since a hidden parent can have any number of rows in the active view.
   *
   * After a failed pinned fetch nothing is shown. The row count is then 0 when the pins are the
   * active view's own rows, and unknown when they were made in another view, for the same reason.
   */
  readonly pinnedResultsCounts = computed<PinnedResultsCounts>(
    () => {
      const hiddenCountUnit = this.pinnedItemsQuery().itemIdSpace;
      if (this.isLoadingPinnedData()) {
        return { pinCount: null, pinnedRowCount: null, hiddenCount: null, hiddenCountUnit };
      }
      const isRowCountUnknown = this.pinnedFetchFailed() && hiddenCountUnit === 'parent';
      return {
        pinCount: this.pinCount(),
        pinnedRowCount: isRowCountUnknown ? null : this.pinnedRowCount(),
        hiddenCount:
          hiddenCountUnit === 'row' ? this.hiddenPinCount() : this.hiddenParentPinCount(),
        hiddenCountUnit,
      };
    },
    { equal: isEqual },
  );

  // Pins from another view are counted as parents, and in a child view a parent can have any number
  // of rows, so no count of them is a count of the active view's rows
  private readonly isHiddenRowCountUnknown = computed(
    () => this.pinnedItemsQuery().itemIdSpace === 'parent' && this.isChildView(),
  );

  /**
   * The hidden pins counted as rows of the active view, to word messages about them. Null while the
   * hidden pins are unknown, and in a child view showing another view's pins. In a self-parented view
   * each parent is one row, so its hidden parent count is a row count.
   */
  readonly hiddenRowCount = computed<number | null>(() =>
    this.isHiddenRowCountUnknown() ? null : this.pinnedResultsCounts().hiddenCount,
  );

  /**
   * The number of active view rows a failed pinned fetch would have shown, to word its message. The
   * same as `hiddenRowCount`, since every cached pin is hidden after a failure, except that the cached
   * row ids are counted directly, so the count stays known while the fetch is retried.
   */
  readonly failedPinnedRowCount = computed<number | null>(() => {
    if (!this.pinnedFetchFailed() || this.isHiddenRowCountUnknown()) return null;
    return this.pinnedItemsQuery().itemIdSpace === 'row'
      ? this.pinnedItems().length
      : this.hiddenParentPinCount();
  });

  /**
   * The dropdown selection to go back to for the hidden pins, or null when the pins were made in the
   * current selection, so there is no other view to send the user to. That covers a failed pinned
   * fetch in the pins' own view, and every CT without dropdowns, whose selection is always empty.
   */
  readonly hiddenPinsReturnView = computed<string[] | null>(
    () => {
      const cachedPinsView = this.cachedPinsView();
      const isPinnedView =
        cachedPinsView === null || isEqual(cachedPinsView, this.dropdownSelection());
      return isPinnedView ? null : cachedPinsView;
    },
    { equal: isEqual },
  );

  // The parent of a cached pin, or undefined when it has none or it isn't known yet. If the pins were
  // made in a self-parented view, each cached id is its own parent. If they were made in a child
  // view, the parent comes from `cachedPinParentByIdSignal`, and a pin whose rows haven't landed yet
  // has no known parent. A view without a parent key has no parents to translate through.
  private cachedPinParent(id: string): string | undefined {
    const identity = this.pinnedItemsIdentitySignal();
    if (!identity?.parentIdDataKey) return undefined;
    return isChildIdentity(identity) ? this.cachedPinParentByIdSignal().get(id) : id;
  }

  // The parents of every cached pin, in cache order, up to the pin limit. Capped because URL pins are
  // only trimmed to the limit once their rows land. A switch before then would otherwise ask the
  // other view for more parents than its pinned fetch is sized for.
  private readonly cachedPinParentIds = computed<string[]>(() =>
    this.firstPinnableParents(this.pinnedItems().flatMap((id) => this.cachedPinParent(id) ?? [])),
  );

  /**
   * The pins to send with a query, and the id space they are in. By default this is the pinned items
   * cache, sent as row ids. The exception is a view whose identity differs from the one the cache
   * was recorded under, such as Protein after pinning in RNA. The cache holds the other view's row
   * ids, so the parents of the cached pins are sent instead, matched against the active view's parent
   * key.
   *
   * Those parents are read from the cache, not from the pinned rows on screen. So a parent with no
   * rows in one view is still sent in the next, e.g. pins made in Protein still return in RNA
   * Hemibrain after a switch through RNA Cerebral Cortex, where they have no rows.
   */
  readonly pinnedItemsQuery = computed<PinnedItemsQuery>(
    () => {
      const identity = this.pinnedItemsIdentitySignal();
      if (identity === null || isEqual(identity, this.activeIdentity())) {
        return { items: this.pinnedItems(), itemIdSpace: 'row' };
      }
      return { items: this.cachedPinParentIds(), itemIdSpace: 'parent' };
    },
    { equal: isEqual },
  );

  hasReachedPinLimit = computed(() => {
    return this.pinCount() >= this.pinLimit();
  });

  disabledPinTooltip = computed(() => getPinLimitTooltip(this.pinLimit(), this.nouns()));

  /**
   * The pinned parents to send with the unpinned fetch as `prebudgetedParentIds`, so its
   * `hasRowsForPrebudgetedParents` tells whether pin-all still has children of pinned parents to
   * pin. Only set at the pin limit in a child view, since that is the only time pin-all
   * depends on it.
   *
   * It reads the pinned parents from the pinned rows, not from the pinned items cache. So a pin edit
   * that moves the parent count across the limit fires the unpinned fetch once with the old parents,
   * and again when the pinned rows arrive (`switchMap` cancels the first if it is still in flight).
   * The unpinned fetch reruns on every pin edit anyway, and deriving the parents from the edit would
   * add a second writer to `pinnedParents`.
   */
  readonly prebudgetedParentIdsForUnpinnedFetch = computed(
    () => (this.hasReachedPinLimit() && this.isChildView() ? this.pinnedParents() : undefined),
    { equal: isEqual },
  );

  readonly canPinAll = computed(() =>
    this.hasReachedPinLimit()
      ? // At the pin limit, pin-all can only pin children of pinned parents, so one must still be unpinned.
        this.hasRowsForPrebudgetedParents() === true
      : this.unpinnedRowCount() > 0,
  );

  constructor() {
    // Unpinned rows are paged, so totalCount is the cross-page total used for pagination.
    this.subscribeToFetchStream(
      UNPINNED_FETCH_ERROR_MESSAGE,
      this.unpinnedFetch$,
      this.pendingUnpinnedFetchesSignal,
      (result) => this.applyUnpinnedData(result),
      () => this.applyUnpinnedFetchFailure(),
    );

    // Pinned rows are never paged: applyPinnedData enforces the pin cap and the count comes from
    // pinnedData(), so totalCount from the response is unused and therefore is omitted intentionally.
    this.subscribeToFetchStream(
      PINNED_FETCH_ERROR_MESSAGE,
      this.pinnedFetch$,
      this.pendingPinnedFetchesSignal,
      ({ data, identity, dropdownSelection, requestedPins }) =>
        this.applyPinnedData(data as T[], identity, dropdownSelection, requestedPins),
      () => this.applyPinnedFetchFailure(),
    );

    // switchMap cancels a lookup that a newer one supersedes, so only the latest answer applies, and
    // a null id cancels the lookup in flight.
    this.selectedRowLookup$
      .pipe(
        switchMap(({ id, query }) => (id === null ? EMPTY : this.lookUpSelectedRow(id, query))),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ id, outcome }) => this.applySelectedRowFetch(id, outcome));

    // Asks again whenever the filters change while the row is pending, so a filter change in that
    // window is answered under the new filters rather than by a lookup made under the old ones.
    effect(() => {
      const id = this.selectedRowLookupId();
      this.selectedRowLookupScope();
      const query = untracked(() => this.query());
      this.selectedRowLookup$.next({ id, query });
    });

    effect(() => {
      if (this.isLoadingTableData()) return;
      if (!this.viewConfig().rowSelectionEnabled) return;
      if (this.selectedRowIdSignal() !== null) return;
      this.autoSelectFirstRow();
    });

    effect(() => {
      const selectedRowId = this.selectedRowIdSignal();
      if (selectedRowId === null || this.selectedRowSignal()) return;
      if (selectedRowId === this.pendingSelectedRowIdSignal()) return;
      if (selectedRowId === this.failedLookupRowId) return;
      // A pinned row isn't missing when the pinned fetch failed; the pinned fetch's error says so.
      if (this.pinnedFetchFailed() && this.isPinned(selectedRowId)) return;
      // A row a URL names, pinned or not, arrives with the table's first fetches.
      if (!this.hasCompletedUnpinnedFetch() || this.isLoadingTableData()) return;
      if (selectedRowId === this.lastReportedMissingRowId) return;
      this.lastReportedMissingRowId = selectedRowId;
      this.logger.error(SELECTED_ROW_NOT_FOUND_MESSAGE, { data: { selectedRowId } });
    });

    // Close the filter panel when the current config has no filters to avoid showing an empty panel.
    effect(() => {
      const config = this.currentConfig();
      if (config !== null && !config.filters?.length && this.isFilterPanelOpenSignal()) {
        this.isFilterPanelOpenSignal.set(false);
      }
    });

    // Automatically sync state changes to URL.
    // This effect re-runs whenever any of the tracked signals change,
    // keeping the URL in sync with the component's state.
    effect(() => {
      const isInitialized = this.isInitialized();
      const isActive = this.coordinatorService.isActive(this);
      if (!isInitialized || !isActive) {
        return;
      }

      this.syncCurrentStateToUrl();
    });
  }

  // Lifecycle
  connect(options: {
    /** The page this tool's configs are requested for, to tag its failure reports with. */
    page: ComparisonToolPage | undefined;
    config$: Observable<ComparisonToolConfig[]>;
    queryParams$: Observable<ComparisonToolUrlParams>;
    pinAllFetch: PinAllFetch<T>;
    selectedRowFetch?: SelectedRowFetch<T>;
    initialSelection?: string[];
  }): void {
    this.coordinatorService.setActive(this);
    this.pinAllFetch = options.pinAllFetch;
    this.selectedRowFetch = options.selectedRowFetch;
    this.page = options.page;

    if (this.isInitialized()) {
      // Re-entering an already-initialized service (navigating back to this CT)
      // Sync the cached page size in case it was changed from another CT
      const cachedPageSize = this.appStorageService.getPageSize();
      if (cachedPageSize !== this.pageSize()) {
        this.updateQuery({ pageSize: cachedPageSize, pageNumber: this.FIRST_PAGE_NUMBER });
      }
      // Restore this CT's cached state and sync it to the URL. A marked link's categories are applied
      // on top of the cache.
      if (this.urlService.isKeepStateNavigation()) {
        this.applyKeepStateLinkCategories(this.urlService.currentParams().categories);
      }
      this.scheduleUrlSyncFromCurrentState();
      return;
    }

    this.initialSelection = options.initialSelection;

    // The tool can't render without its config, so a failed config request shows the error overlay
    // in place of a loading skeleton that never ends.
    const config$ = options.config$.pipe(
      catchError((error) => {
        this.errorOverlayService.reportAndShow(this.logger, COMPARISON_TOOL_CONFIG_ERROR_MESSAGE, {
          error,
          level: HttpErrorReportLevelEnum.Error,
          tags: this.failureTags(),
        });
        return EMPTY;
      }),
    );

    combineLatest([config$, options.queryParams$])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([configs, params]) => {
        if (!this.isInitializedSignal()) {
          this.initializeFromConfig(configs, params);
          return;
        }

        this.resolveUrlState(params, { isFirstLoad: false });
      });
  }

  disconnect(): void {
    this.hideHeatmapDetailsPanel();
    // The service outlives the CT on a navigation, so a held edit would come back stale on return
    this.cancelPinEdit();
    if (this.coordinatorService.isActive(this)) {
      this.coordinatorService.setActive(null);
    }
  }

  // Config & columns
  hasUnselectedColumns(): boolean {
    return this.columns().some((col) => !col.selected);
  }

  /**
   * MAX_PIN_LIMIT is the largest budget the CT search query schemas accept, so a configured limit
   * above it could not be filled by "pin all" without the API rejecting the request. Clamping here
   * keeps it a true ceiling, which is what lets the pin limit be quoted to the user as the maximum.
   */
  setPinLimit(count: number) {
    if (count > MAX_PIN_LIMIT) {
      this.logger.warn(`Requested pin limit exceeds MAX_PIN_LIMIT; using ${MAX_PIN_LIMIT}.`, {
        requested: count,
        max: MAX_PIN_LIMIT,
      });
    }
    this.pinLimitSignal.set(Math.min(count, MAX_PIN_LIMIT));
  }

  private initializeFromConfig(
    configs: ComparisonToolConfig[],
    params: ComparisonToolUrlParams,
  ): void {
    // Normalize column widths once at the ingestion boundary so all downstream reads (including
    // the `columns` computed) can trust the value without re-validating or re-logging.
    const sanitizedConfigs = (configs ?? []).map((config) => ({
      ...config,
      columns: config.columns.map((column) => this.sanitizeColumnWidth(column)),
    }));
    this.configsSignal.set(sanitizedConfigs);
    this.warnOnReservedFilterKeys(sanitizedConfigs);

    const selection = this.resolveInitialDropdownSelection(params, sanitizedConfigs);
    const initialSort = this.resolveInitialSortMeta(params);
    const initialFilters = this.resolveInitialFilters(params, sanitizedConfigs, selection);

    this.updateQuery({
      categories: selection,
      multiSortMeta: initialSort,
      filters: initialFilters,
    });

    // Initialize column preferences cache for all configs
    const columnsMap = new Map<string, ComparisonToolColumn[]>();
    for (const config of sanitizedConfigs) {
      columnsMap.set(
        this.dropdownKey(config.dropdowns),
        this.applyColumnPreferences(config.columns),
      );
    }

    this.columnsForDropdownsSignal.set(columnsMap);
    this.initialSelection = undefined;

    this.resolveUrlState(params, { isFirstLoad: true });

    this.isInitializedSignal.set(true);
  }

  private resolveInitialDropdownSelection(
    params: ComparisonToolUrlParams,
    configs: ComparisonToolConfig[],
  ): string[] {
    const urlCategories = params.categories ?? undefined;
    if (urlCategories) {
      return this.normalizeUrlSelection(urlCategories, configs);
    }
    return this.normalizeSelection(this.initialSelection ?? [], configs);
  }

  private resolveInitialSortMeta(params: ComparisonToolUrlParams): SortMeta[] {
    if (params.sortFields && params.sortFields.length > 0) {
      return this.convertArraysToSortMeta(params.sortFields, params.sortOrders ?? []);
    }

    const defaultSort = this.viewConfigSignal().defaultSort;
    if (defaultSort && defaultSort.length > 0) {
      return defaultSort as SortMeta[];
    }

    return [];
  }

  private resolveInitialFilters(
    params: ComparisonToolUrlParams,
    configs: ComparisonToolConfig[],
    selection: string[],
  ): ComparisonToolFilter[] {
    const targetConfig = this.findConfigForSelection(configs, selection);
    const filters = this.convertFiltersFromConfig(targetConfig?.filters);
    return this.createFiltersWithSelections(filters, params.filterSelections);
  }

  private findConfigForSelection(
    configs: ComparisonToolConfig[],
    selection: string[],
  ): ComparisonToolConfig | null {
    if (!configs.length) {
      return null;
    }

    if (!selection.length) {
      return configs[0];
    }

    return this.findMatchingConfig(selection, configs) ?? configs[0];
  }

  private findMatchingConfig(
    selection: string[],
    configs: ComparisonToolConfig[],
  ): ComparisonToolConfig | null {
    const exactMatch = configs.find((config) => isEqual(config.dropdowns ?? [], selection));
    if (exactMatch) {
      return exactMatch;
    }

    return configs.find((config) => this.isPrefix(selection, config.dropdowns)) ?? null;
  }

  /**
   * Filter keys are open-ended data keys that share the URL with the tool's reserved params, so a
   * filter keyed like one of them would be read back as that param instead.
   */
  private warnOnReservedFilterKeys(configs: ComparisonToolConfig[]): void {
    const reservedKeys = new Set(
      configs
        .flatMap((config) => config.filters ?? [])
        .map((filter) => filter.query_param_key)
        .filter((queryParamKey) => RESERVED_COMPARISON_TOOL_QUERY_PARAM_KEYS.has(queryParamKey)),
    );

    for (const queryParamKey of reservedKeys) {
      this.logger.warn(RESERVED_FILTER_KEY_MESSAGE, { queryParamKey });
    }
  }

  /**
   * Returns the base filter structure for a given dropdown selection.
   * All filter options are initialized with `selected: false`.
   */
  private getFiltersForSelection(selection: string[]): ComparisonToolFilter[] {
    const config = this.findConfigForSelection(this.configsSignal(), selection);
    return this.convertFiltersFromConfig(config?.filters);
  }

  private convertFiltersFromConfig(
    filterConfigs: ComparisonToolConfigFilter[] | undefined,
  ): ComparisonToolFilter[] {
    if (!filterConfigs || filterConfigs.length === 0) {
      return [];
    }

    return filterConfigs.map((config) => ({
      name: config.name,
      short_name: config.short_name,
      query_param_key: config.query_param_key,
      options: config.values.map((value) => ({
        label: value,
        selected: false,
      })),
    }));
  }

  /**
   * Creates a new filter array with selections applied from the given selection map.
   * Uses the filter structure from `filters` but sets selection state based on `selections`.
   * If no selections are provided, all options are deselected.
   */
  private createFiltersWithSelections(
    filters: ComparisonToolFilter[],
    selections: Record<string, string[]> | null | undefined,
  ): ComparisonToolFilter[] {
    const selectionMap = selections ?? {};

    return filters.map((filter) => {
      const selectedValues = selectionMap[filter.query_param_key];
      const selectedSet = new Set(selectedValues ?? []);

      return {
        ...filter,
        options: filter.options.map((option) => ({
          ...option,
          selected: selectedSet.has(option.label),
        })),
      };
    });
  }

  setDropdownSelection(selection: string[]) {
    const configs = this.configsSignal();
    if (!configs.length) {
      this.updateDropdownSelectionIfChanged(selection ?? []);
      return;
    }

    const normalizedSelection = this.normalizeSelection(selection, configs);
    this.updateDropdownSelectionIfChanged(normalizedSelection);

    const config = this.currentConfig();
    if (config?.columns && config.columns.length > 0) {
      const key = this.dropdownKey(config.dropdowns);

      this.columnsForDropdownsSignal.update((columnsMap) => {
        const next = new Map(columnsMap);
        const savedColumns = columnsMap.get(key);

        next.set(key, this.applyColumnPreferences(config.columns, savedColumns));

        return next;
      });
    }
  }

  setLegendVisibility(visible: boolean) {
    this.isLegendVisibleSignal.set(visible);
  }

  toggleLegend() {
    this.isLegendVisibleSignal.update((visible) => !visible);
  }

  setTutorialVisibility(visible: boolean) {
    this.isTutorialVisibleSignal.set(visible);
  }

  toggleTutorial() {
    this.isTutorialVisibleSignal.update((visible) => !visible);
  }

  showHeatmapDetailsPanel(rowData: T, cellData: unknown, columnKey: string, event: Event): void {
    const transform = this.viewConfig().heatmapCircleClickTransformFn;
    if (!transform) {
      return;
    }

    const data = transform({
      rowData,
      cellData,
      columnKey,
    });

    if (!data) {
      return;
    }

    this.heatmapDetailsPanelDataSignal.set({ data, event });
  }

  hideHeatmapDetailsPanel(): void {
    this.heatmapDetailsPanelDataSignal.set(null);
  }

  // Filter panel
  toggleFilterPanel(): void {
    this.isFilterPanelOpenSignal.update((isOpen) => !isOpen);
  }

  openFilterPanel(): void {
    this.isFilterPanelOpenSignal.set(true);
  }

  closeFilterPanel(): void {
    this.isFilterPanelOpenSignal.set(false);
  }

  // View config & tutorial
  setViewConfig(viewConfig: Partial<ComparisonToolViewConfig>) {
    this.viewConfigSignal.set({ ...this.DEFAULT_VIEW_CONFIG, ...viewConfig });
    this.setLegendVisibility(false);

    // If the user checked the option to hide the overview, do not auto-show it
    const isHiddenByUser = this.isTutorialHiddenByUser();
    if (!isHiddenByUser) {
      this.setTutorialVisibility(true);
    }
  }

  /**
   * Checks localStorage to determine if the user has chosen to hide
   * the tutorial panel across all comparison tools.
   */
  isTutorialHiddenByUser(): boolean {
    return this.appStorageService.isTutorialHidden();
  }

  setTutorialHiddenByUser(hidden: boolean): void {
    this.appStorageService.setTutorialHidden(hidden);
  }

  setOverwriteConfirmationHiddenByUser(hidden: boolean): void {
    this.appStorageService.setOverwritePinsConfirmationHidden(hidden);
  }

  // Pinning
  /**
   * By default the pinned items cache holds the active view's row ids. When it was recorded under
   * another view, the pinned rows were fetched by parent, so only those rows hold active view ids.
   */
  isPinned(id: string): boolean {
    if (this.pinnedItemsQuery().itemIdSpace === 'row') {
      return this.pinnedItemsSet().has(id);
    }
    return this.visiblePinIdsSet().has(id);
  }

  /**
   * At the pin limit, a row can still be pinned when its parent is already pinned, since pinning it
   * adds no parent to the count.
   */
  canPin(row: T): boolean {
    if (!this.hasReachedPinLimit()) return true;
    const parentIdDataKey = this.parentIdDataKey();
    return (
      parentIdDataKey !== null &&
      this.pinnedParentsSet().has(this.readDataKey(row, parentIdDataKey))
    );
  }

  /**
   * Disabled while table data loads, since a pin edit builds on the pinned rows on screen, and those
   * may still be another view's rows.
   */
  isPinToggleEnabled(row: T): boolean {
    if (this.isLoadingTableData()) return false;
    return this.isPinned(this.rowId(row)) || this.canPin(row);
  }

  togglePin(row: T) {
    const id = this.rowId(row);
    if (this.isPinned(id)) {
      this.unpinItem(id);
      return;
    }
    this.pinItem(row);
  }

  // Ignored while table data loads, for the reason given on `isPinToggleEnabled`.
  pinItem(row: T) {
    const id = this.rowId(row);
    this.editPinsConfirmingOverwrite(
      () => !this.isLoadingTableData() && this.canPin(row) && !this.isPinned(id),
      () => this.setPinnedItems([...this.visiblePinIds(), id], [...this.pinnedData(), row]),
    );
  }

  // Ignored while table data loads, for the reason given on `isPinToggleEnabled`.
  unpinItem(id: string) {
    this.editPinsConfirmingOverwrite(
      () => !this.isLoadingTableData(),
      () =>
        this.setPinnedItems(
          this.visiblePinIds().filter((item) => item !== id),
          this.pinnedData(),
        ),
    );
  }

  /**
   * Runs a pin edit, or holds it for the overwrite confirmation while cached pins are hidden, since
   * every pin edit rebuilds the cache from the pins on screen and so drops the hidden ones. Clearing
   * every pin and passive writes such as a URL load don't come through here, so they never prompt.
   *
   * A held edit keeps its intent rather than its result, and checks `canEdit` again when confirmed,
   * so it applies to the state at that point, or does nothing if it no longer can.
   */
  private editPinsConfirmingOverwrite(canEdit: () => boolean, edit: () => void) {
    if (!canEdit()) return;
    const isHidingPins = (this.hiddenPinCount() ?? 0) > 0;
    if (isHidingPins && !this.appStorageService.isOverwritePinsConfirmationHidden()) {
      this.pendingPinEditSignal.set(() => {
        if (canEdit()) edit();
      });
      return;
    }
    edit();
  }

  // Applies the pin edit held for the overwrite confirmation
  confirmPinEdit() {
    const edit = this.pendingPinEditSignal();
    this.pendingPinEditSignal.set(null);
    edit?.();
  }

  // Drops the pin edit held for the overwrite confirmation, leaving the pins as they were
  cancelPinEdit() {
    this.pendingPinEditSignal.set(null);
  }

  /**
   * Pins every row matching the current query, not just the rows on the current page. The matching
   * ids are discovered server-side, capped at the pins the user has left. In a child view the
   * cap counts parents, and the pinned parents are sent along so their children can still be pinned
   * at the limit.
   *
   * The guard below keeps this from running while the table is still being populated: the cap sent to
   * the server is how many more pins the user may add, counted from the pins on screen, and those are
   * not final until the in-flight fetch lands. Setting `isPinningAll` also serves as a re-entry
   * guard: `pendingFetches` counts it, so the `isLoadingTableData()` check at the top blocks any
   * concurrent call until the fetch completes.
   *
   * The category dropdowns are disabled while `isPinningAll()` is set, so the view cannot switch
   * while the fetch is in flight. A view switch that happens anyway still discards the result,
   * because the returned ids are row ids of the view it was requested in.
   */
  pinAll() {
    this.editPinsConfirmingOverwrite(
      () => !!this.pinAllFetch && !this.isLoadingTableData() && this.canPinAll(),
      () => this.startPinAll(),
    );
  }

  // Confirmed before it starts, so the fetch and its result never wait on the user
  private startPinAll() {
    const fetch = this.pinAllFetch;
    if (!fetch) return;

    const identity = this.activeIdentity();
    const currentPinIds = this.visiblePinIds();
    const currentPinnedRows = this.pinnedData();
    const remainingBudget = this.pinLimit() - this.pinCount();
    const prebudgetedParentIds = this.isChildView() ? this.pinnedParents() : undefined;

    this.isPinningAllSignal.set(true);
    fetch(this.query(), remainingBudget, prebudgetedParentIds)
      .pipe(
        takeUntilDestroyed(this.destroyRef),
        finalize(() => this.isPinningAllSignal.set(false)),
      )
      .subscribe({
        next: ({ rows, totalElements }) => {
          if (!isEqual(identity, this.activeIdentity())) {
            this.logger.warn('Discarded pin-all result after a view switch');
            return;
          }
          this.setPinnedItems(
            [...currentPinIds, ...this.extractRowIds(rows)],
            [...currentPinnedRows, ...rows],
          );
          if (totalElements > rows.length) {
            this.showPinLimitWarning(rows.length);
          }
        },
        error: (error) => {
          this.reportFailure(PIN_ALL_ERROR_MESSAGE, error);
          this.toastNotificationService.showError(
            'Something went wrong while pinning all matching rows. Please try again.',
          );
        },
      });
  }

  private showPinLimitWarning(pinnedCount: number) {
    this.toastNotificationService.showWarning(
      getPinLimitWarning(pinnedCount, this.pinLimit(), this.nouns()),
    );
  }

  /**
   * Updates the pinned ids, ignoring a write that matches what is already pinned.
   *
   * Changing this list makes both tables re-fetch: the pinned table asks for these ids, the unpinned
   * table asks for everything else. Ignoring an unchanged list avoids those two requests.
   *
   * `rows` are the rows the ids were taken from, when the caller has them (see `writePinnedItems`).
   */
  setPinnedItems(items: string[] | null, rows: T[] = []) {
    const deduplicatedItems = items ? Array.from(new Set(items)) : [];
    // applyPinnedData can re-send the same ids in a new array, so compare by value to avoid
    // triggering unnecessary refetches when the pin set hasn't actually changed.
    if (isEqual(deduplicatedItems, this.pinnedItems())) {
      return;
    }

    this.writePinnedItems(deduplicatedItems, rows);
  }

  /**
   * The only writer of the pinned items cache and of the view identity it is recorded under. Both
   * are always written together, and the identity is always the active view's, because pins are
   * always made against the active view's rows. That is what lets `pinnedItemsQuery` trust that the
   * cached ids are row ids of the recorded view. The dropdown selection is recorded with them, so the
   * pins' view can be named once they are hidden.
   *
   * The parents of the cached pins are replaced from `rows`, so a pin edit made in a child view can
   * be translated by a switch that comes before the edit's own rows land. Without rows, e.g. on a URL
   * load, they stay unknown until those rows land (see `fillInCachedPinParents`).
   *
   * A write replaces any pins a failed pinned fetch left unloaded, so it also clears the failure.
   */
  private writePinnedItems(items: string[], rows: T[] = []) {
    const identity = this.activeIdentity();
    this.querySignal.update((current) => ({ ...current, pinnedItems: items }));
    this.pinnedItemsIdentitySignal.set(identity);
    this.cachedPinsViewSignal.set(this.dropdownSelection());
    this.hasUnconfirmedUrlPins = false;
    this.cachedPinParentByIdSignal.set(new Map(this.cachedPinParentEntries(rows, identity)));
    this.pinnedFetchFailedSignal.set(false);
  }

  /**
   * The [row id, parent id] pair of each row that is a cached pin, read with the given view's keys.
   * Empty unless that view is a child view, since only a child view's parents differ from its ids.
   */
  private cachedPinParentEntries(rows: T[], identity: ViewIdentity): [string, string][] {
    if (!isChildIdentity(identity)) return [];
    const { rowIdDataKey, parentIdDataKey } = identity;
    const pinnedItemsSet = this.pinnedItemsSet();
    return rows
      .map((row): [string, string] => [
        this.readDataKey(row, rowIdDataKey),
        this.readDataKey(row, parentIdDataKey),
      ])
      .filter(([id]) => pinnedItemsSet.has(id));
  }

  resetPinnedItems() {
    this.setPinnedItems([]);
  }

  toggleColumn(column: ComparisonToolColumn) {
    const config = this.currentConfig();
    if (!config) return;

    this.columnsForDropdownsSignal.update((cols) => {
      const key = this.dropdownKey(config.dropdowns);
      const columns = cols.get(key);
      if (!columns) {
        return cols;
      }

      const targetIndex = columns.findIndex((col) => col.data_key === column.data_key);
      if (targetIndex === -1) {
        return cols;
      }

      const updatedColumns = [...columns];
      updatedColumns[targetIndex] = {
        ...updatedColumns[targetIndex],
        selected: !updatedColumns[targetIndex].selected,
      };

      const next = new Map(cols);
      next.set(key, updatedColumns);
      return next;
    });
  }

  // Table data
  /**
   * Caps pinned data at `pinLimit` rows. When `parentIdDataKey` is set, the cap counts parents
   * instead. Every pinned result flows through here, so the cap holds no matter where the pins came
   * from -- a hand-edited or shared URL can list more ids than the user is allowed to pin.
   *
   * Why cap here, after the fetch, instead of when parsing the URL: the pinned fetch sends the raw
   * ids to the API and gets back the matching rows already ordered by the user's current sort.
   * Keeping the first N of those rows (or the rows of the first N parents) drops the pins the user
   * would care about least. Trimming the URL ids before the fetch would instead drop an arbitrary
   * N, since the URL order is meaningless. The parent cap keeps every row of a kept parent, so a
   * parent is never split, and N parents fanned out into more than N rows are not trimmed.
   *
   * When the cap trims the set, we rewrite the pinned ids via `setPinnedItems` so the pin cache and
   * the URL agree on the trimmed list. That rewrite re-triggers BOTH data fetches, because the
   * pinned id list feeds both queries: the pinned fetch asks for those ids, and the unpinned fetch
   * asks for everything EXCEPT those ids (see the components' `itemFilterType: Exclude` query). So
   * dropping a pin genuinely changes what the unpinned table should show, and both must refetch --
   * this is correct, not wasteful. The follow-up pinned fetch is normally within the limit, so the
   * cap does not fire again.
   *
   * The one exception is a row cap over a collection where a row id is not unique -- one id can
   * match several rows. There, trimming to N rows can yield fewer than N unique ids (the dedup in
   * `setPinnedItems`), and refetching those ids returns more than N rows again, so the row count
   * never settles at the id count. That would loop forever, except `setPinnedItems` skips the
   * rewrite when the new id list equals the current pins -- which it does on the second pass -- so
   * the cycle stops.
   *
   * URL pins are rewritten the same way once their rows land in the URL's view, dropping any pin
   * that matched no row, such as a token from another view's space. Otherwise they would stay cached
   * and count as hidden pins the user never made. Rows that land in another view can't confirm them,
   * since a pin can be missing there for other reasons, so they wait for the URL's view. That
   * includes another dropdown selection with the same id keys, such as another tissue, whose rows
   * share the pins' tokens but not their rows. Rows requested for earlier pins can't confirm them
   * either, such as a response that lands after a URL change but before the new pinned fetch starts.
   */
  private applyPinnedData(
    pinnedData: T[],
    identity: ViewIdentity,
    dropdownSelection: string[],
    requestedPins: string[],
  ) {
    this.pinnedFetchFailedSignal.set(false);
    const { parentIdDataKey } = identity;
    const pinLimit = this.pinLimit();
    const cappedData = parentIdDataKey
      ? this.keepRowsOfFirstParents(pinnedData, parentIdDataKey)
      : pinnedData.slice(0, pinLimit);
    this.setPinnedData(cappedData, identity);
    this.clearPendingSelectedRowOnceLoaded(cappedData);
    const isTrimmed = cappedData.length < pinnedData.length;
    if (isTrimmed) {
      this.showPinLimitWarning(cappedData.length);
    }
    const confirmsUrlPins =
      this.hasUnconfirmedUrlPins &&
      isEqual(identity, this.pinnedItemsIdentitySignal()) &&
      isEqual(dropdownSelection, this.cachedPinsView()) &&
      isEqual(requestedPins, this.pinnedItems());
    if (confirmsUrlPins) {
      this.hasUnconfirmedUrlPins = false;
    }
    if (isTrimmed || (confirmsUrlPins && this.hasUnmatchedPins(cappedData))) {
      this.setPinnedItems(this.extractRowIds(cappedData), cappedData);
      // Right away, so the not-found check never runs before the lookup starts.
      this.lookUpMissingSelectedRow();
    }
  }

  // A row pinned while it was looked up, such as by Pin All, has loaded, so it's no longer pending.
  // Read untracked, since an empty pinned fetch lands inside the effect of the component that sent it.
  private clearPendingSelectedRowOnceLoaded(pinnedRows: T[]): void {
    untracked(() => {
      const pendingId = this.pendingSelectedRowIdSignal();
      if (pendingId === null || !this.isPinned(pendingId)) return;
      if (this.extractRowIds(pinnedRows).includes(pendingId)) {
        this.pendingSelectedRowIdSignal.set(null);
      }
    });
  }

  // Whether any cached pin has no row among `rows`. Compared as a set, since the rows come back in
  // the table's sort order rather than the cache's.
  private hasUnmatchedPins(rows: T[]): boolean {
    const rowIds = new Set(this.extractRowIds(rows));
    return this.pinnedItems().some((id) => !rowIds.has(id));
  }

  private keepRowsOfFirstParents(rows: T[], parentIdDataKey: string): T[] {
    const keptParents = new Set(
      this.firstPinnableParents(rows.map((row) => this.readDataKey(row, parentIdDataKey))),
    );
    return rows.filter((row) => keptParents.has(this.readDataKey(row, parentIdDataKey)));
  }

  // The first distinct parents, up to the pin limit, which counts parents in any view with a parent
  // key.
  private firstPinnableParents(parents: string[]): string[] {
    return Array.from(new Set(parents)).slice(0, this.pinLimit());
  }

  /**
   * Clears the pinned rows and their parents, but keeps the pinned items cache. The cache is what the
   * next pinned fetch asks for, so later fetches and `retryPinnedFetch` still load the pins once
   * requests succeed again. With no rows shown, nothing counts toward the pin limit (see `pinCount`).
   *
   * The pinned rows' view identity is kept too. Within one view, the URL then follows the emptied
   * rows and drops its pins. Right after a switch to a view with different id keys, the identity is
   * still the previous view's, so the URL keeps the pins it held before the switch (see
   * `resolveUrlSyncState`).
   */
  private applyPinnedFetchFailure() {
    this.pinnedDataSignal.set([]);
    this.pinnedParentsSignal.set([]);
    this.pinnedFetchFailedSignal.set(true);
  }

  /**
   * Clears the unpinned rows but leaves the pinned rows and the pinned items cache alone, so pins
   * cached for another view survive until a retry or a later fetch loads the rows again.
   */
  private applyUnpinnedFetchFailure() {
    this.applyUnpinnedData({ data: [], totalCount: 0 });
    this.unpinnedFetchFailedSignal.set(true);
  }

  private applyUnpinnedData({
    data,
    totalCount,
    hasRowsForPrebudgetedParents,
    selectedRowLookup,
  }: ComparisonToolFetchResult<unknown>) {
    this.unpinnedFetchFailedSignal.set(false);
    this.unpinnedDataSignal.set(data as T[]);
    this.unpinnedRowCount.set(totalCount);
    this.hasRowsForPrebudgetedParents.set(hasRowsForPrebudgetedParents ?? null);
    this.hasCompletedUnpinnedFetchSignal.set(true);
    // A click doesn't refetch, so the selection can move while this response is in flight.
    if (selectedRowLookup && selectedRowLookup.rowId === this.selectedRowIdSignal()) {
      this.notifySelectedRowValidity(selectedRowLookup.inResults);
    }
  }

  private setPinnedData(pinnedData: T[], identity: ViewIdentity) {
    const { parentIdDataKey } = identity;
    this.pinnedDataSignal.set(pinnedData);
    this.pinnedParentsSignal.set(
      parentIdDataKey ? this.extractUniqueDataKeyValues(pinnedData, parentIdDataKey) : [],
    );
    this.pinnedDataIdentitySignal.set(identity);
    this.fillInCachedPinParents(pinnedData, identity);
  }

  /**
   * Fills in the parents of cached pins that were written without their rows, such as pins loaded
   * from a URL, once those rows land in the view the pins were made in. Without it, a switch to
   * another view couldn't translate them. Pin edits record their parents when written, so for those
   * this adds nothing.
   *
   * Merged rather than replaced, since a view sharing that id space, e.g. the same child view on
   * another tissue, can return rows for only some of the cached pins, and the parents of the rest
   * must survive.
   */
  private fillInCachedPinParents(rows: T[], identity: ViewIdentity) {
    if (!isEqual(identity, this.pinnedItemsIdentitySignal())) return;
    const current = this.cachedPinParentByIdSignal();
    const newEntries = this.cachedPinParentEntries(rows, identity).filter(
      ([id, parentId]) => current.get(id) !== parentId,
    );
    if (newEntries.length === 0) return;
    this.cachedPinParentByIdSignal.set(new Map([...current, ...newEntries]));
  }

  // Row selection
  private autoSelectFirstRow(): void {
    const unpinned = this.unpinnedDataSignal();
    if (unpinned.length > 0) {
      this.setSelectedRowId(this.rowId(unpinned[0]));
    }
  }

  selectRow(id: string): void {
    if (!this.viewConfig().rowSelectionEnabled) return;
    if (this.selectedRowIdSignal() === id) return;
    this.setSelectedRowId(id);
  }

  // Every selection change goes through here, so a lookup stops once its row is no longer selected.
  // Read untracked, since a fetch that answers right away calls it inside its caller's effect.
  private setSelectedRowId(id: string | null): void {
    untracked(() => {
      this.selectedRowIdSignal.set(id);
      if (this.pendingSelectedRowIdSignal() !== id) {
        this.pendingSelectedRowIdSignal.set(null);
      }
      if (this.failedLookupRowId !== id) {
        this.failedLookupRowId = null;
      }
      if (this.lastReportedMissingRowId !== id) {
        this.lastReportedMissingRowId = null;
      }
      const fetchedRow = this.fetchedSelectedRowSignal();
      if (fetchedRow !== undefined && this.rowId(fetchedRow) !== id) {
        this.fetchedSelectedRowSignal.set(undefined);
      }
    });
  }

  /**
   * The selected row to send with the unpinned fetch as `selectedRowId`, so the response can say
   * whether it's still anywhere in the results. Null when nothing is selected, when the selected row
   * is pinned, since the request leaves pins out and would answer false for it, or while it's being
   * fetched by id, since that lookup answers for it.
   *
   * Read untracked, so selecting a row doesn't refetch the table that builds its request from this.
   */
  selectedRowIdForUnpinnedFetch(): string | null {
    return untracked(() => {
      const selectedId = this.selectedRowIdSignal();
      const isPending = selectedId === this.pendingSelectedRowIdSignal();
      return selectedId !== null && !this.isPinned(selectedId) && !isPending ? selectedId : null;
    });
  }

  /**
   * Selects the row a URL names. A pinned row comes with the pinned fetch, or, when the pinned rows
   * drop its pin, such as when the pin limit trims it, is fetched by id. Any other row may be on
   * another page, or no longer in the results, so it's fetched by id when the CT can, and falls back
   * to the first row when it isn't found. A lookup that fails, such as on a 503, leaves it selected,
   * so the next unpinned fetch can look it up again. Without a fetch, the unpinned fetch's selected
   * row lookup checks it.
   */
  private selectRowFromUrl(id: string | null): void {
    this.setSelectedRowId(id);
    if (id === null || this.isPinned(id) || !this.selectedRowFetch) return;

    this.pendingSelectedRowIdSignal.set(id);
  }

  // Fetches the selected row by id, when the CT can, if it's neither loaded nor fetched.
  private lookUpMissingSelectedRow(): void {
    const selectedId = this.selectedRowIdSignal();
    if (selectedId === null || this.selectedRowSignal() || !this.selectedRowFetch) return;

    this.pendingSelectedRowIdSignal.set(selectedId);
  }

  private lookUpSelectedRow(
    id: string,
    query: ComparisonToolQuery,
  ): Observable<{ id: string; outcome: SelectedRowLookupOutcome<T> }> {
    // Deferred, so a fetch that throws ends this lookup as failed rather than the lookup stream.
    return defer(() => this.selectedRowFetch?.(query, id) ?? EMPTY).pipe(
      defaultIfEmpty(undefined),
      map(
        (row): SelectedRowLookupOutcome<T> => (row ? { kind: 'found', row } : { kind: 'missing' }),
      ),
      catchError((error) => {
        reportHttpError(this.logger, SELECTED_ROW_FETCH_ERROR_MESSAGE, {
          error,
          level: HttpErrorReportLevelEnum.Warn,
          tags: this.failureTags(),
        });
        return of<SelectedRowLookupOutcome<T>>({
          kind: isBadRequestError(error) ? 'invalid' : 'failed',
        });
      }),
      map((outcome) => ({ id, outcome })),
    );
  }

  // An answer about a row that's no longer selected, after a click or another URL change, is ignored.
  private applySelectedRowFetch(id: string, outcome: SelectedRowLookupOutcome<T>): void {
    if (this.pendingSelectedRowIdSignal() === id) {
      this.pendingSelectedRowIdSignal.set(null);
    }
    if (this.selectedRowIdSignal() !== id) return;

    if (outcome.kind === 'found') {
      this.fetchedSelectedRowSignal.set(outcome.row);
      this.setSelectedRowId(this.rowId(outcome.row));
      return;
    }
    if (outcome.kind === 'failed') {
      this.failedLookupRowId = id;
      return;
    }
    if (outcome.kind === 'missing') {
      this.logger.warn(UNMATCHED_URL_SELECTED_ROW_MESSAGE, { selectedRowId: id });
    }
    // The auto-select effect picks the first row once the table isn't loading, so a URL change that
    // also changes the filters selects the first of the new results, not the old ones on screen.
    this.setSelectedRowId(null);
  }

  setHoveredRowId(id: string | null): void {
    if (!this.viewConfig().rowHoverEnabled) return;
    this.hoveredRowIdSignal.set(id);
  }

  /**
   * Acts on the unpinned fetch's answer about the selected row. If it's in the results but not
   * loaded, such as after a failed lookup, it's fetched by id when the CT can. If it isn't in the
   * results, keeps a pinned selection, otherwise selects the first unpinned row, or nothing when
   * there is none.
   */
  private notifySelectedRowValidity(isInResults: boolean): void {
    if (!this.viewConfig().rowSelectionEnabled) return;

    if (isInResults) {
      this.lookUpMissingSelectedRow();
      return;
    }

    const selectedId = this.selectedRowIdSignal();

    // The pins, not the pinned rows: an unpin's rows can arrive after the results that drop it.
    if (selectedId !== null && this.isPinned(selectedId)) return;

    this.setSelectedRowId(null);
    this.autoSelectFirstRow();
  }

  // Fetch streams
  /**
   * Subscribes a fetch stream once for the lifetime of the service. `switchMap` unsubscribes the
   * previous result observable whenever a newer one arrives, which aborts the superseded HTTP
   * request so responses are always applied latest-wins. `finalize` runs on completion, error, or
   * switchMap cancellation, keeping `pendingCounter` balanced; `catchError` reports a failed
   * request, hands it to `applyFailure`, and keeps the outer stream alive for the next fetch.
   */
  private subscribeToFetchStream<R extends ComparisonToolFetchResult<unknown>>(
    errorMessage: string,
    fetch$: Subject<Observable<R>>,
    pendingCounter: WritableSignal<number>,
    applyResult: (result: R) => void,
    applyFailure: () => void,
  ): void {
    fetch$
      .pipe(
        switchMap((source$) =>
          source$.pipe(
            finalize(() => this.completeFetch(pendingCounter)),
            catchError((error) => {
              this.reportFailure(errorMessage, error);
              applyFailure();
              return EMPTY;
            }),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(applyResult);
  }

  /** Reports a failed fetch that the tool recovers from, with `failureTags`. */
  private reportFailure(errorMessage: string, error: unknown): void {
    reportHttpError(this.logger, errorMessage, {
      error,
      level: HttpErrorReportLevelEnum.Error,
      tags: this.failureTags(),
    });
  }

  /**
   * The tags a failed fetch is reported with: the comparison tool page and, when the tool has
   * dropdowns, the selected view, so Sentry can filter failures by tool and view.
   */
  private failureTags(): Record<string, string> {
    const tags: Record<string, string> = {};
    // Taken from connect rather than the configs, which are still empty when their request fails.
    if (this.page) {
      tags[ComparisonToolSentryTagEnum.Page] = this.page;
    }
    const dropdownSelection = this.dropdownSelection();
    if (dropdownSelection.length > 0) {
      tags[ComparisonToolSentryTagEnum.DropdownSelection] = dropdownSelection.join(
        DROPDOWN_SELECTION_TAG_SEPARATOR,
      );
    }
    return tags;
  }

  /**
   * Fetches unpinned rows from the given result observable. A new call cancels any prior in-flight
   * unpinned fetch, guaranteeing the table reflects the most recent query.
   */
  fetchUnpinned(source$: Observable<ComparisonToolFetchResult<T>>): void {
    this.lastUnpinnedSource$ = source$;
    this.startFetch(this.pendingUnpinnedFetchesSignal);
    this.unpinnedFetch$.next(source$);
  }

  /**
   * Fetches pinned rows from the given result observable. Independent of the unpinned stream, so a
   * new pinned fetch does not cancel an in-flight unpinned fetch (and vice versa).
   *
   * A CT that syncs its URL must call this once it connects, even with no pins, since the URL is
   * not written until a pinned result lands (see `resolveUrlSyncState`).
   *
   * The view identity, dropdown selection, and cached pins are snapshotted now, when the request is
   * made, and travel with its result, so `pinnedParents` is always read with the parent key the rows
   * were fetched under, and URL pins are only confirmed by rows fetched for them in their own view.
   * `switchMap`
   * only applies the latest request's response, and that request was made under the latest config,
   * so the snapshot and the rows always agree.
   *
   * With no pins to ask for, the request is skipped, but an empty result still goes through the
   * stream rather than returning early. That way it supersedes any pinned fetch still in flight and
   * clears a previous failure.
   */
  fetchPinned(source$: Observable<ComparisonToolFetchResult<T>>): void {
    const identity = this.activeIdentity();
    const dropdownSelection = this.dropdownSelection();
    const requestedPins = this.pinnedItems();
    const request$: Observable<ComparisonToolFetchResult<unknown>> =
      this.pinnedItemsQuery().items.length > 0 ? source$ : of({ data: [], totalCount: 0 });
    this.lastPinnedSource$ = request$.pipe(
      map((result) => ({ ...result, identity, dropdownSelection, requestedPins })),
    );
    this.startFetch(this.pendingPinnedFetchesSignal);
    this.pinnedFetch$.next(this.lastPinnedSource$);
  }

  /**
   * Re-sends the pinned fetch that failed. HTTP observables are cold, so subscribing again makes the
   * same request, with the parent key snapshot it was made under. A pinned fetch for a newer query
   * supersedes it through `switchMap`, as with any other pinned fetch.
   */
  retryPinnedFetch(): void {
    const source$ = this.lastPinnedSource$;
    if (!this.pinnedFetchFailed() || source$ === null) return;
    this.startFetch(this.pendingPinnedFetchesSignal);
    this.pinnedFetch$.next(source$);
  }

  /**
   * Re-sends the unpinned fetch that failed. HTTP observables are cold, so subscribing again makes
   * the same request. An unpinned fetch for a newer query supersedes it through `switchMap`, as with
   * any other unpinned fetch.
   */
  retryUnpinnedFetch(): void {
    const source$ = this.lastUnpinnedSource$;
    if (!this.unpinnedFetchFailed() || source$ === null) return;
    this.startFetch(this.pendingUnpinnedFetchesSignal);
    this.unpinnedFetch$.next(source$);
  }

  /** Call before starting a data fetch to increment its loading counter */
  private startFetch(pendingCounter: WritableSignal<number>) {
    pendingCounter.update((count) => count + 1);
  }

  /** Call when a data fetch completes (success or error) to decrement its loading counter */
  private completeFetch(pendingCounter: WritableSignal<number>) {
    pendingCounter.update((count) => Math.max(0, count - 1));
  }

  // Query & pagination
  updateQuery(query: Partial<Omit<ComparisonToolQuery, 'pinnedItems'>>) {
    this.querySignal.update((current) => ({
      ...current,
      ...query,
    }));

    if (query.pageSize !== undefined) {
      this.appStorageService.setPageSize(query.pageSize);
    }
  }

  handleLazyLoad(event: TableLazyLoadEvent) {
    const defaultRowsPerPage = this.pageSize();
    const { pageNumber, pageSize } = this.helperService.getPaginationParams(
      event,
      defaultRowsPerPage,
    );

    // Skip if pagination hasn't actually changed
    const currentPageNumber = this.pageNumber();
    const currentPageSize = this.pageSize();
    if (pageNumber === currentPageNumber && pageSize === currentPageSize) {
      return;
    }

    this.updateQuery({ pageNumber, pageSize });
  }

  private updateDropdownSelectionIfChanged(selection: string[]) {
    if (isEqual(this.dropdownSelection(), selection)) {
      return;
    }

    // Preserve current filters when changing dropdown selection
    const selectedFilters = this.selectedFilters();

    // Load filters from the new config and attempt to apply any previous selections
    const newFilters = this.getFiltersForSelection(selection);
    const newFiltersWithSelections = this.createFiltersWithSelections(newFilters, selectedFilters);

    this.updateQuery({
      categories: selection,
      filters: newFiltersWithSelections,
      pageNumber: this.FIRST_PAGE_NUMBER,
    });
  }

  private normalizeSelection(selection: string[], configs: ComparisonToolConfig[]): string[] {
    if (!configs.length) {
      return [];
    }

    const defaultSelection = [...(configs[0].dropdowns ?? [])];

    if (!selection || selection.length === 0) {
      return defaultSelection;
    }

    const matchingConfig = this.findMatchingConfig(selection, configs);
    return matchingConfig ? [...matchingConfig.dropdowns] : defaultSelection;
  }

  /**
   * Normalizes categories read from the URL, reporting ones that match no config. A share link or
   * legacy URL translation whose categories no longer exist would otherwise silently land on the
   * default view.
   */
  private normalizeUrlSelection(
    urlCategories: string[],
    configs: ComparisonToolConfig[],
  ): string[] {
    const normalizedSelection = this.normalizeSelection(urlCategories, configs);

    const isUnmatched =
      urlCategories.length > 0 &&
      configs.length > 0 &&
      !this.findMatchingConfig(urlCategories, configs);

    if (isUnmatched) {
      this.logger.warn(UNMATCHED_URL_CATEGORIES_MESSAGE, {
        urlCategories,
        fallbackSelection: normalizedSelection,
      });
    }

    return normalizedSelection;
  }

  private isPrefix(prefix: string[], target: string[] | undefined): boolean {
    const normalizedTarget = target ?? [];
    if (prefix.length > normalizedTarget.length) {
      return false;
    }

    return prefix.every((value, index) => normalizedTarget[index] === value);
  }

  /**
   * Applies saved column selection preferences to config columns.
   * If no saved preferences exist, all columns are marked as selected.
   * This ensures we always show the columns from the config, but preserve user's show/hide preferences.
   */
  private applyColumnPreferences(
    configColumns: ComparisonToolConfigColumn[],
    savedColumns?: ComparisonToolColumn[],
  ): ComparisonToolColumn[] {
    const visibleColumns = configColumns.filter((column) => !column.is_hidden);

    if (!savedColumns?.length) {
      return visibleColumns.map((column) => ({ ...column, selected: true }));
    }

    const selectionMap = new Map(savedColumns.map((col) => [col.data_key, col.selected]));

    return visibleColumns.map((column) => ({
      ...column,
      selected: selectionMap.get(column.data_key) ?? true,
    }));
  }

  /**
   * Normalizes a column's configured width at the config-ingestion boundary. A non-positive
   * column_width is invalid config (the OpenAPI contract declares `minimum: 1`); such values are
   * logged and replaced with DEFAULT_COLUMN_WIDTH_PX so downstream layout can trust the value.
   */
  private sanitizeColumnWidth(column: ComparisonToolConfigColumn): ComparisonToolConfigColumn {
    if (column.column_width != null && column.column_width <= 0) {
      this.logger.warn(`Invalid column_width; falling back to ${DEFAULT_COLUMN_WIDTH_PX}px.`, {
        dataKey: column.data_key,
        columnWidth: column.column_width,
      });
      return { ...column, column_width: DEFAULT_COLUMN_WIDTH_PX };
    }
    return column;
  }

  private dropdownKey(dropdowns: string[] | undefined): string {
    const normalized = dropdowns ?? [];
    if (normalized.length <= this.COLUMN_CACHE_DEPTH) {
      return JSON.stringify(normalized);
    }
    return JSON.stringify(normalized.slice(0, this.COLUMN_CACHE_DEPTH));
  }

  // Sort
  setSort(multiSortMeta: SortMeta[]) {
    const newSort = multiSortMeta || this.DEFAULT_MULTI_SORT_META;
    const currentSort = this.querySignal().multiSortMeta;

    // Early return if arrays are reference-equal
    if (currentSort === newSort || isEqual(currentSort, newSort)) {
      return;
    }

    // If clearing sort (empty array), apply default sort if configured
    if (newSort.length === 0) {
      const defaultSort = this.viewConfigSignal().defaultSort;
      if (defaultSort && defaultSort.length > 0) {
        this.updateQuery({
          pageNumber: this.FIRST_PAGE_NUMBER,
          multiSortMeta: defaultSort as SortMeta[],
        });
        return;
      }
    }

    // Deep clone to create new object references for Angular change detection
    // This ensures immutability and prevents external mutations from affecting our state
    const clonedSort = newSort.map((s) => ({ field: s.field, order: s.order }));

    // reset page to the first page when sort changes
    this.updateQuery({
      pageNumber: this.FIRST_PAGE_NUMBER,
      multiSortMeta: clonedSort,
    });
  }

  // URL sync
  private resolveUrlState(
    params: ComparisonToolUrlParams,
    options: { isFirstLoad: boolean },
  ): void {
    // If this service is not active, ignore URL changes from other CTs
    if (!this.coordinatorService.isActive(this)) {
      return;
    }

    // A marked link replaces the whole query string, so its missing pins, filters and selected row
    // are not a request to clear them. It is handled like a dropdown change, then the full state is
    // written back.
    if (!options.isFirstLoad && this.urlService.isKeepStateNavigation()) {
      this.applyKeepStateLinkCategories(params.categories);
      this.scheduleUrlSyncFromCurrentState();
      return;
    }

    // Batch all query changes to avoid multiple updateQuery() calls
    const queryUpdates: Partial<Omit<ComparisonToolQuery, 'pinnedItems'>> = {};

    // On first load, categories/sort/filters are already initialized in initializeFromConfig.
    // Only pinned items need to be resolved here. For subsequent navigations, all values
    // are resolved from URL changes.
    if (!options.isFirstLoad) {
      const resolvedCategories = this.resolveCategoriesFromUrl(params.categories);
      if (resolvedCategories) {
        queryUpdates.categories = resolvedCategories;
        queryUpdates.pageNumber = this.FIRST_PAGE_NUMBER;

        // When categories change, load filters from the new config and apply URL selections
        const newFilters = this.getFiltersForSelection(resolvedCategories);
        queryUpdates.filters = this.createFiltersWithSelections(
          newFilters,
          params.filterSelections,
        );
      } else {
        // Categories unchanged, just apply URL filter selections to current filters
        const resolvedFilters = this.resolveFiltersFromUrl(params.filterSelections);
        if (resolvedFilters) {
          queryUpdates.filters = resolvedFilters;
        }
      }

      const resolvedSort = this.resolveSortFromUrl(params.sortFields, params.sortOrders);
      if (resolvedSort) {
        queryUpdates.multiSortMeta = resolvedSort;
      }
    }

    // Apply all batched changes in a single update
    const hasQueryUpdates = Object.keys(queryUpdates).length > 0;
    if (hasQueryUpdates) {
      this.updateQuery(queryUpdates);
    }

    // Written after the category update, so URL pins are recorded in the row space of the view the
    // URL selects. Tokens from another view's space then match nothing, and are dropped once the
    // pinned rows land, so they never count as hidden pins.
    const resolvedPinnedItems = this.resolvePinnedItemsFromUrl(params.pinnedItems);
    if (resolvedPinnedItems !== null) {
      this.writePinnedItems(resolvedPinnedItems);
      this.hasUnconfirmedUrlPins = true;
    }

    const resolvedSelectedRowId = this.resolveSelectedRowIdFromUrl(params.selectedRowId);
    if (resolvedSelectedRowId !== undefined) {
      this.selectRowFromUrl(resolvedSelectedRowId);
    }

    // A URL that changes nothing is an echo of the last write, so any difference from the cache is
    // a change made since, which the next sync still has to write.
    const appliedFromUrl =
      hasQueryUpdates || resolvedPinnedItems !== null || resolvedSelectedRowId !== undefined;
    if (!options.isFirstLoad && appliedFromUrl) {
      this.updateSyncedStateCache();
    }
  }

  private applyKeepStateLinkCategories(categories: string[] | null | undefined): void {
    if (!categories) {
      return;
    }

    if (!this.findMatchingConfig(categories, this.configsSignal())) {
      this.logger.warn(UNMATCHED_KEEP_STATE_LINK_CATEGORIES_MESSAGE, {
        linkCategories: categories,
        keptSelection: this.dropdownSelection(),
      });
      return;
    }

    this.setDropdownSelection(categories);
    this.updateSyncedStateCache();
  }

  private resolveFiltersFromUrl(
    urlFilterSelections: Record<string, string[]> | null | undefined,
  ): ComparisonToolFilter[] | null {
    const selections = urlFilterSelections ?? {};
    const lastSyncedSelections = this.lastSyncedUrlParamsState?.filterSelections ?? {};

    if (isEqual(selections, lastSyncedSelections)) {
      return null;
    }

    return this.createFiltersWithSelections(this.filters(), selections);
  }

  private resolveSortFromUrl(
    sortFields: string[] | null | undefined,
    sortOrders: SortOrder[] | null | undefined,
  ): SortMeta[] | null {
    if (!sortFields?.length) {
      return null;
    }

    const sortMeta = this.convertArraysToSortMeta(sortFields, sortOrders ?? []);
    const lastSyncedSortMeta = this.convertArraysToSortMeta(
      this.lastSyncedUrlParamsState?.sortFields ?? [],
      this.lastSyncedUrlParamsState?.sortOrders ?? [],
    );

    if (isEqual(sortMeta, lastSyncedSortMeta) || isEqual(sortMeta, this.multiSortMeta())) {
      return null;
    }

    return sortMeta;
  }

  /**
   * Resolves categories from URL params.
   * Returns updated categories if URL differs from last synced state, null otherwise.
   */
  private resolveCategoriesFromUrl(urlCategories: string[] | null | undefined): string[] | null {
    if (!urlCategories) {
      return null;
    }

    const normalizedSelection = this.normalizeUrlSelection(urlCategories, this.configsSignal());
    const categoriesMatchLastSync = isEqual(
      normalizedSelection,
      this.lastSyncedUrlParamsState?.categories ?? [],
    );

    if (categoriesMatchLastSync || isEqual(normalizedSelection, this.dropdownSelection())) {
      return null;
    }

    return normalizedSelection;
  }

  /**
   * Resolves pinned items from URL params.
   * Returns updated pinned items if URL differs from last synced state, null otherwise.
   *
   * Logic:
   * - If URL pins match what we last synced, this is a self-triggered change - skip update
   *   to preserve the full pinned items cache
   * - If URL pins differ, this is an external change (user edited URL, link navigation) -
   *   accept the new pins
   */
  private resolvePinnedItemsFromUrl(urlPinnedItems: string[] | null | undefined): string[] | null {
    const pinnedItems = urlPinnedItems ?? [];
    const urlPinsMatchLastSync = isEqual(
      pinnedItems,
      this.lastSyncedUrlParamsState?.pinnedItems ?? [],
    );

    if (urlPinsMatchLastSync) {
      return null;
    }

    return pinnedItems.length > 0 ? Array.from(new Set(pinnedItems)) : [];
  }

  /**
   * Resolves the selected row from URL params.
   * Returns the row id to select, null to clear the selection, or undefined to leave it as it is.
   *
   * Logic:
   * - If the URL's row matches what we last synced, this is a self-triggered change - skip update
   * - If it differs, this is an external change (user edited URL, link navigation) - select the
   *   URL's row, or clear the selection when the URL has none, so the first row is selected
   */
  private resolveSelectedRowIdFromUrl(
    urlSelectedRowId: string | null | undefined,
  ): string | null | undefined {
    if (!this.viewConfigSignal().rowSelectionEnabled) {
      return undefined;
    }

    const selectedRowId = urlSelectedRowId ?? null;
    const lastSyncedSelectedRowId = this.lastSyncedUrlParamsState?.selectedRowId ?? null;
    return selectedRowId === lastSyncedSelectedRowId ? undefined : selectedRowId;
  }

  private syncStateToUrl(state: ComparisonToolUrlParams): void {
    if (isEqual(this.lastSyncedUrlParamsState, state)) {
      return;
    }

    this.lastSyncedUrlParamsState = state;
    this.urlService.syncToUrl(state);
  }

  private serializeSyncState(options: {
    dropdownSelection: string[];
    visiblePinIds: string[];
    multiSortMeta: SortMeta[];
    selectedFilters: Record<string, string[]>;
    selectedRowId: string | null;
  }): ComparisonToolUrlParams {
    const pinned = options.visiblePinIds;
    const { sortFields, sortOrders } = this.convertSortMetaToArrays(options.multiSortMeta);
    const defaultSort = this.viewConfigSignal().defaultSort;
    const isDefaultSort = defaultSort && isEqual(options.multiSortMeta, defaultSort as SortMeta[]);
    const hasFilters = Object.keys(options.selectedFilters).length > 0;
    const isRowSelectionEnabled = this.viewConfigSignal().rowSelectionEnabled;

    return {
      pinnedItems: pinned.length ? pinned : null,
      categories: options.dropdownSelection.length ? options.dropdownSelection : null,
      sortFields: !isDefaultSort && sortFields.length ? sortFields : null,
      sortOrders: !isDefaultSort && sortOrders.length ? sortOrders : null,
      filterSelections: hasFilters ? options.selectedFilters : null,
      selectedRowId: isRowSelectionEnabled ? options.selectedRowId : null,
    };
  }

  /**
   * The state the URL should hold, or null to leave the URL as it is.
   *
   * The URL records pins by the row ids on screen, and those are only ids of the active view once
   * its pinned rows land. Until then, such as right after a switch from a parent view to a child
   * view (e.g. RNA to Protein), the rows on screen are the previous view's, and a URL pairing them
   * with the new view would match no pins on reload. So while the rows on screen were fetched under
   * another view, the URL keeps the last state written while they matched, and catches up when the
   * rows land. Before any pinned rows have landed, there is no such state, and the URL is left as
   * loaded.
   */
  private resolveUrlSyncState(): ComparisonToolUrlParams | null {
    if (!isEqual(this.pinnedDataIdentitySignal(), this.activeIdentity())) {
      return this.lastConsistentUrlState;
    }

    this.lastConsistentUrlState = this.serializeSyncState({
      dropdownSelection: this.dropdownSelection(),
      visiblePinIds: this.visiblePinIds(),
      multiSortMeta: this.multiSortMeta(),
      selectedFilters: this.selectedFilters(),
      selectedRowId: this.selectedRowIdSignal(),
    });
    return this.lastConsistentUrlState;
  }

  private syncCurrentStateToUrl(): void {
    const state = this.resolveUrlSyncState();
    if (state !== null) {
      this.syncStateToUrl(state);
    }
  }

  private extractRowIds(rows: T[]): string[] {
    return rows.map((row) => this.rowId(row));
  }

  private extractUniqueDataKeyValues(rows: T[], key: string): string[] {
    return Array.from(new Set(rows.map((row) => this.readDataKey(row, key))));
  }

  rowId(row: T): string {
    return this.readDataKey(row, this.rowIdDataKey());
  }

  private readDataKey(row: T, key: string): string {
    return String((row as Record<string, unknown>)[key]);
  }

  convertSortMetaToArrays(multiSortMeta: SortMeta[]): {
    sortFields: string[];
    sortOrders: SortOrder[];
  } {
    if (!multiSortMeta || multiSortMeta.length === 0) {
      return { sortFields: [], sortOrders: [] };
    }

    const sortFields: string[] = [];
    const sortOrders: SortOrder[] = [];

    for (const meta of multiSortMeta) {
      if (meta.field) {
        sortFields.push(meta.field);
        sortOrders.push((meta.order ?? DEFAULT_SORT_ORDER) as SortOrder);
      }
    }

    return { sortFields, sortOrders };
  }

  /**
   * Pagination or budget, never both: the server ignores pageNumber/pageSize once remainingBudget
   * is set, so a query sends whichever one applies.
   */
  buildPaginationOrBudget(
    currentQuery: ComparisonToolQuery,
    remainingBudget?: number,
  ): { pageNumber?: number; pageSize?: number; remainingBudget?: number } {
    return remainingBudget === undefined
      ? { pageNumber: currentQuery.pageNumber, pageSize: currentQuery.pageSize }
      : { remainingBudget };
  }

  private convertArraysToSortMeta(sortFields: string[], sortOrders: SortOrder[]): SortMeta[] {
    return sortFields.map((field, index) => ({
      field,
      order: sortOrders[index] ?? DEFAULT_SORT_ORDER,
    }));
  }

  private updateSyncedStateCache(): void {
    const state = this.resolveUrlSyncState();
    if (state !== null) {
      this.lastSyncedUrlParamsState = state;
    }
  }

  /**
   * Schedules URL sync to run after the current navigation completes.
   *
   * This is needed when re-entering an already-initialized comparison tool.
   * The router navigation that triggered connect() must complete before we
   * can update the URL, otherwise our changes would be overwritten.
   */
  private scheduleUrlSyncFromCurrentState(): void {
    queueMicrotask(() => {
      if (!this.coordinatorService.isActive(this)) {
        return;
      }
      this.lastSyncedUrlParamsState = null;
      this.syncCurrentStateToUrl();
    });
  }
}
