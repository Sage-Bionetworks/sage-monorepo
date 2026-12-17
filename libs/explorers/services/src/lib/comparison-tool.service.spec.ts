import { HttpErrorResponse, HttpStatusCode } from '@angular/common/http';
import { effect, signal, WritableSignal } from '@angular/core';
import { fakeAsync, TestBed, tick } from '@angular/core/testing';
import { ActivatedRoute, Navigation, NavigationExtras, Router } from '@angular/router';
import {
  KEEP_COMPARISON_TOOL_STATE,
  MAX_PIN_LIMIT,
  NO_NOUNS,
  SELECTED_ROW_QUERY_PARAM_KEY,
} from '@sagebionetworks/explorers/constants';
import {
  ComparisonToolColumn,
  ComparisonToolConfig,
  ComparisonToolNoun,
  ComparisonToolNouns,
  ComparisonToolQuery,
  ComparisonToolUrlParams,
} from '@sagebionetworks/explorers/models';
import {
  mockComparisonToolDataConfig,
  mockComparisonToolDataConfigWithDropdowns,
} from '@sagebionetworks/explorers/testing';
import * as Sentry from '@sentry/angular';
import { MessageService } from 'primeng/api';
import { BehaviorSubject, defer, EMPTY, Observable, of, Subject, throwError } from 'rxjs';
import { AppStorageService } from './app-storage.service';
import { deserializeComparisonToolUrlParams } from './comparison-tool-url-params';
import {
  ComparisonToolFetchResult,
  COMPARISON_TOOL_CONFIG_ERROR_MESSAGE,
  ComparisonToolSentryTagEnum,
  ComparisonToolService,
  DEFAULT_COLUMN_WIDTH_PX,
  DROPDOWN_SELECTION_TAG_SEPARATOR,
  PIN_ALL_ERROR_MESSAGE,
  PinAllFetch,
  PINNED_FETCH_ERROR_MESSAGE,
  RESERVED_FILTER_KEY_MESSAGE,
  SELECTED_ROW_FETCH_ERROR_MESSAGE,
  SELECTED_ROW_NOT_FOUND_MESSAGE,
  UNMATCHED_URL_SELECTED_ROW_MESSAGE,
  SelectedRowFetch,
  SelectedRowLookup,
  UNMATCHED_KEEP_STATE_LINK_CATEGORIES_MESSAGE,
  UNMATCHED_URL_CATEGORIES_MESSAGE,
  UNPINNED_FETCH_ERROR_MESSAGE,
} from './comparison-tool.service';
import { provideComparisonToolService } from './comparison-tool.service.providers';
import { ErrorOverlayService } from './error-overlay.service';
import { formatHttpErrorReportMessage, HttpRequestError } from './http-request-error';
import { SourceLogger } from './logger.service';
import { ToastNotificationService } from './toast-notification.service';

type Row = Record<string, unknown>;

describe('ComparisonToolService', () => {
  let service: ComparisonToolService<Row>;
  let mockRouter: Partial<Router>;
  let mockActivatedRoute: Partial<ActivatedRoute>;
  let queryParamsSubject: BehaviorSubject<any>;
  let paramsSubject: BehaviorSubject<ComparisonToolUrlParams>;
  let currentNavigation: WritableSignal<Navigation | null>;
  let lastSuccessfulNavigation: Navigation | null;

  // The URL service reads only a navigation's extras
  const navigationWithExtras = (extras: NavigationExtras) => ({ extras }) as unknown as Navigation;
  const keepStateNavigation = navigationWithExtras({ state: KEEP_COMPARISON_TOOL_STATE });

  beforeEach(() => {
    queryParamsSubject = new BehaviorSubject<any>({});
    currentNavigation = signal(null);
    lastSuccessfulNavigation = null;

    mockRouter = {
      currentNavigation,
      get lastSuccessfulNavigation() {
        return lastSuccessfulNavigation;
      },
      navigate: jest.fn().mockImplementation((_, options) => {
        if (mockActivatedRoute.snapshot && options?.queryParams) {
          Object.assign(mockActivatedRoute.snapshot.queryParams, options.queryParams);
        }
        currentNavigation.set(null);
        lastSuccessfulNavigation = navigationWithExtras(options ?? {});
      }),
    };

    mockActivatedRoute = {
      queryParams: queryParamsSubject.asObservable(),
      snapshot: {
        queryParams: {},
      } as any,
    };

    TestBed.configureTestingModule({
      providers: [
        MessageService,
        ...provideComparisonToolService({ urlSync: true }),
        { provide: Router, useValue: mockRouter },
        { provide: ActivatedRoute, useValue: mockActivatedRoute },
      ],
    });
  });

  afterEach(() => {
    jest.clearAllMocks();
    jest.restoreAllMocks();
  });

  // Inject inside each test so fakeAsync zones include the service's timer setup
  const injectService = () => {
    service = TestBed.inject(ComparisonToolService);
    return service;
  };

  const row = (id: string): Row => ({ _id: id });
  const rows = (...ids: string[]) => ids.map(row);

  const landUnpinned = ({
    totalCount = 1,
    hasRowsForPrebudgetedParents,
  }: { totalCount?: number; hasRowsForPrebudgetedParents?: boolean | null } = {}) =>
    service.fetchUnpinned(of({ data: [], totalCount, hasRowsForPrebudgetedParents }));

  const noMatchingRows: PinAllFetch<Row> = () => of({ rows: [], totalElements: 0 });

  const requestError = new HttpRequestError(
    new HttpErrorResponse({
      status: HttpStatusCode.ServiceUnavailable,
      url: 'https://modeladexplorer.org/api/v1/comparison-tools/gene-expression',
    }),
    'GET',
  );

  const failedRequest = () => throwError(() => requestError);

  const badRequestError = new HttpRequestError(
    new HttpErrorResponse({
      status: HttpStatusCode.BadRequest,
      url: 'https://qtlexplorer.org/api/v1/comparison-tools/eqtl',
    }),
    'GET',
  );

  // A cold source like an HTTP request: the first subscription fails, and each later one (a retry)
  // gets `retried()`
  const failsOnce = <R>(retried: () => Observable<R>) => {
    let subscriptions = 0;
    const source$ = defer(() => (subscriptions++ === 0 ? failedRequest() : retried()));
    return { source$, subscriptions: () => subscriptions };
  };

  const connectService = (
    configs: ComparisonToolConfig[] = mockComparisonToolDataConfig,
    options: {
      selection?: string[];
      initialParams?: ComparisonToolUrlParams;
      pinAllFetch?: PinAllFetch<Row>;
      selectedRowFetch?: SelectedRowFetch<Row>;
    } = {},
  ) => {
    paramsSubject = new BehaviorSubject<ComparisonToolUrlParams>(options.initialParams ?? {});
    injectService().connect({
      page: configs[0]?.page,
      config$: of(configs),
      queryParams$: paramsSubject.asObservable(),
      pinAllFetch: options.pinAllFetch ?? noMatchingRows,
      selectedRowFetch: options.selectedRowFetch,
      initialSelection: options.selection,
    });
  };

  it('should create', () => {
    injectService();
    expect(service).toBeDefined();
  });

  it('excludes hidden columns from columns and cached dropdown columns', () => {
    connectService();

    const columns = service.columns();
    expect(columns.every((column) => !column.is_hidden)).toBe(true);
    expect(columns.find((column) => column.data_key === 'available_data')).toBeUndefined();

    const columnsForDropdowns: Map<string, ComparisonToolColumn[]> = (
      service as any
    ).columnsForDropdownsSignal();
    const cachedColumns = columnsForDropdowns.get(JSON.stringify([]));

    expect(cachedColumns).toBeDefined();
    expect(cachedColumns?.find((column) => column.data_key === 'available_data')).toBeUndefined();
    expect(cachedColumns?.every((column) => column.selected)).toBe(true);
  });

  describe('column_width sanitization', () => {
    const configWithWidths: ComparisonToolConfig[] = [
      {
        page: 'Mouse Model Overview',
        dropdowns: [],
        row_count: null,
        columns: [
          { type: 'primary', data_key: 'name', is_exported: true, is_hidden: false },
          {
            type: 'text',
            data_key: 'good',
            column_width: 200,
            is_exported: true,
            is_hidden: false,
          },
          { type: 'text', data_key: 'bad', column_width: -50, is_exported: true, is_hidden: false },
        ],
        filters: [],
      },
    ];

    it('normalizes a non-positive column_width to the default and warns once', () => {
      const warnSpy = jest
        .spyOn(SourceLogger.prototype, 'warn')
        .mockImplementation(() => undefined);

      connectService(configWithWidths);

      const columns = service.columns();
      expect(columns.find((column) => column.data_key === 'good')?.column_width).toBe(200);
      expect(columns.find((column) => column.data_key === 'bad')?.column_width).toBe(
        DEFAULT_COLUMN_WIDTH_PX,
      );
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(expect.stringContaining('Invalid column_width'), {
        dataKey: 'bad',
        columnWidth: -50,
      });
    });

    it('leaves a positive column_width untouched without warning', () => {
      const warnSpy = jest
        .spyOn(SourceLogger.prototype, 'warn')
        .mockImplementation(() => undefined);

      connectService(configWithWidths);

      expect(service.columns().find((column) => column.data_key === 'good')?.column_width).toBe(
        200,
      );
      expect(warnSpy).not.toHaveBeenCalledWith(
        expect.any(String),
        expect.objectContaining({ dataKey: 'good' }),
      );
    });
  });

  describe('row and parent id keys', () => {
    const VIEW_CONFIG_ROW_ID_DATA_KEY = '_id';
    const UI_CONFIG_ROW_ID_DATA_KEY = 'composite_id';
    const UI_CONFIG_PARENT_ID_DATA_KEY = 'rna_composite_id';

    const connectWithDataKeys = (keys: Partial<ComparisonToolConfig>) => {
      connectService([{ ...mockComparisonToolDataConfig[0], ...keys }]);
      service.setViewConfig({ rowIdDataKey: VIEW_CONFIG_ROW_ID_DATA_KEY });
    };

    it.each([
      ['no keys', {}],
      ['null keys', { row_id_data_key: null, parent_id_data_key: null }],
      ['undefined keys', { row_id_data_key: undefined, parent_id_data_key: undefined }],
    ])(
      'falls back to the view config row key and no parent key when the ui config has %s',
      (_, keys) => {
        connectWithDataKeys(keys);

        expect(service.rowIdDataKey()).toBe(VIEW_CONFIG_ROW_ID_DATA_KEY);
        expect(service.parentIdDataKey()).toBeNull();
      },
    );

    it('prefers the ui config keys over the view config when set', () => {
      expect(UI_CONFIG_ROW_ID_DATA_KEY).not.toBe(VIEW_CONFIG_ROW_ID_DATA_KEY);

      connectWithDataKeys({
        row_id_data_key: UI_CONFIG_ROW_ID_DATA_KEY,
        parent_id_data_key: UI_CONFIG_PARENT_ID_DATA_KEY,
      });

      expect(service.rowIdDataKey()).toBe(UI_CONFIG_ROW_ID_DATA_KEY);
      expect(service.parentIdDataKey()).toBe(UI_CONFIG_PARENT_ID_DATA_KEY);
    });

    const rowWithBothIdKeys = {
      [VIEW_CONFIG_ROW_ID_DATA_KEY]: 'view-config-id',
      [UI_CONFIG_ROW_ID_DATA_KEY]: 'ui-config-id',
    };

    it('reads rowId from the view config row key when the ui config has none', () => {
      connectWithDataKeys({});
      expect(service.rowId(rowWithBothIdKeys)).toBe('view-config-id');
    });

    it('reads rowId from the ui config row key when set', () => {
      connectWithDataKeys({ row_id_data_key: UI_CONFIG_ROW_ID_DATA_KEY });
      expect(service.rowId(rowWithBothIdKeys)).toBe('ui-config-id');
    });
  });

  describe('pinned items cache identity and pinned parents', () => {
    // Mirrors the Model-AD DE CT: the parent view is RNA and the child view is Protein.
    const UI_CONFIG_ROW_ID_DATA_KEY = 'id';
    const UI_CONFIG_PARENT_VIEW_PARENT_ID_DATA_KEY = 'id';
    const UI_CONFIG_CHILD_VIEW_PARENT_ID_DATA_KEY = 'parent_id';

    const PARENT_VIEW = ['Parent', 'A'];
    const OTHER_PARENT_VIEW = ['Parent', 'B'];
    const CHILD_VIEW = ['Child', 'A'];
    const OTHER_CHILD_VIEW = ['Child', 'B'];

    const PARENT_VIEW_IDENTITY = {
      rowIdDataKey: UI_CONFIG_ROW_ID_DATA_KEY,
      parentIdDataKey: UI_CONFIG_PARENT_VIEW_PARENT_ID_DATA_KEY,
    };
    const CHILD_VIEW_IDENTITY = {
      rowIdDataKey: UI_CONFIG_ROW_ID_DATA_KEY,
      parentIdDataKey: UI_CONFIG_CHILD_VIEW_PARENT_ID_DATA_KEY,
    };

    const parentViewConfig = (dropdowns: string[]): ComparisonToolConfig => ({
      ...mockComparisonToolDataConfig[0],
      dropdowns,
      row_id_data_key: UI_CONFIG_ROW_ID_DATA_KEY,
      parent_id_data_key: UI_CONFIG_PARENT_VIEW_PARENT_ID_DATA_KEY,
    });
    const childViewConfig = (dropdowns: string[]): ComparisonToolConfig => ({
      ...mockComparisonToolDataConfig[0],
      dropdowns,
      row_id_data_key: UI_CONFIG_ROW_ID_DATA_KEY,
      parent_id_data_key: UI_CONFIG_CHILD_VIEW_PARENT_ID_DATA_KEY,
    });
    const viewConfigs: ComparisonToolConfig[] = [
      parentViewConfig(PARENT_VIEW),
      parentViewConfig(OTHER_PARENT_VIEW),
      childViewConfig(CHILD_VIEW),
      childViewConfig(OTHER_CHILD_VIEW),
    ];

    const NO_PARENT_KEY_VIEW = ['None', 'A'];
    const NO_PARENT_KEY_VIEW_CONFIG: ComparisonToolConfig = {
      ...mockComparisonToolDataConfig[0],
      dropdowns: NO_PARENT_KEY_VIEW,
      row_id_data_key: UI_CONFIG_ROW_ID_DATA_KEY,
    };

    const parentRow = (id: string): Row => ({ [UI_CONFIG_ROW_ID_DATA_KEY]: id });
    const childRow = (id: string, parentId: string): Row => ({
      [UI_CONFIG_ROW_ID_DATA_KEY]: id,
      [UI_CONFIG_CHILD_VIEW_PARENT_ID_DATA_KEY]: parentId,
    });
    const landPinned = (...rows: Row[]) =>
      service.fetchPinned(of({ data: rows, totalCount: rows.length }));
    const recordedIdentity = () => (service as any).pinnedItemsIdentitySignal();

    const pinInParentView = (...ids: string[]) => {
      service.setPinnedItems(ids);
      landPinned(...ids.map(parentRow));
    };
    const pinInChildView = (...rows: Row[]) => {
      service.setPinnedItems(rows.map((pinnedRow) => service.rowId(pinnedRow)));
      landPinned(...rows);
    };

    it('tells the parent and child views apart only by the parent key', () => {
      expect(PARENT_VIEW_IDENTITY.rowIdDataKey).toBe(CHILD_VIEW_IDENTITY.rowIdDataKey);
      expect(PARENT_VIEW_IDENTITY.parentIdDataKey).not.toBe(CHILD_VIEW_IDENTITY.parentIdDataKey);
    });

    describe('identity', () => {
      it('records the active pair on a pin edit', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        service.pinItem(childRow('child1a', 'parent1'));

        expect(recordedIdentity()).toEqual(CHILD_VIEW_IDENTITY);
      });

      it('records the pair of the view a URL change selects', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });

        paramsSubject.next({ categories: CHILD_VIEW, pinnedItems: ['child1a'] });

        expect(service.dropdownSelection()).toEqual(CHILD_VIEW);
        expect(recordedIdentity()).toEqual(CHILD_VIEW_IDENTITY);
      });

      it('records the active pair on a pin-all', () => {
        const pinAllFetch: PinAllFetch<Row> = () =>
          of({ rows: [childRow('child1a', 'parent1')], totalElements: 1 });
        connectService(viewConfigs, { selection: CHILD_VIEW, pinAllFetch });
        landUnpinned();

        service.pinAll();

        expect(service.pinnedItems()).toEqual(['child1a']);
        expect(recordedIdentity()).toEqual(CHILD_VIEW_IDENTITY);
      });

      it('leaves the recorded pair alone on a dropdown change', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');

        service.setDropdownSelection(CHILD_VIEW);

        expect(recordedIdentity()).toEqual(PARENT_VIEW_IDENTITY);
      });

      it('records the URL view pair before initialization completes', () => {
        const isInitializedSignal = (injectService() as any).isInitializedSignal;
        const setInitialized = isInitializedSignal.set.bind(isInitializedSignal);
        let identityWhenInitialized: unknown;
        jest.spyOn(isInitializedSignal, 'set').mockImplementation((value) => {
          identityWhenInitialized = recordedIdentity();
          setInitialized(value);
        });

        connectService(viewConfigs, {
          initialParams: { categories: CHILD_VIEW, pinnedItems: ['child1a'] },
        });

        expect(identityWhenInitialized).toEqual(CHILD_VIEW_IDENTITY);
      });
    });

    describe('pinnedItemsQuery', () => {
      it('sends empty items in row space with no pins and no URL', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        expect(recordedIdentity()).toBeNull();
        expect(service.pinnedItemsQuery()).toEqual({ items: [], itemIdSpace: 'row' });
      });

      it('keeps the cache in row space while the recorded view is active', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');

        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'row',
        });
      });

      it('keeps the cache in row space across a dropdown change to another view with the same identity', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');

        service.setDropdownSelection(OTHER_PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'row',
        });
      });

      it('sends the pinned parents in parent space after switching from the parent view to the child view', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');

        service.setDropdownSelection(CHILD_VIEW);

        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'parent',
        });
      });

      it('does not change when the child rows land with the same parents in another order', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);
        const queryBeforeLanding = service.pinnedItemsQuery();

        landPinned(
          childRow('child2a', 'parent2'),
          childRow('child1a', 'parent1'),
          childRow('child1b', 'parent1'),
        );

        expect(service.pinnedItemsQuery()).toBe(queryBeforeLanding);
      });

      it('re-records the child view pair on a pin edit in the child view', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);
        landPinned(
          childRow('child1a', 'parent1'),
          childRow('child1b', 'parent1'),
          childRow('child2a', 'parent2'),
        );

        service.unpinItem('child1b');

        expect(recordedIdentity()).toEqual(CHILD_VIEW_IDENTITY);
        expect(service.pinnedItemsQuery()).toEqual({
          items: ['child1a', 'child2a'],
          itemIdSpace: 'row',
        });
      });

      it('sends URL pins in the row space of the active view', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        service.setDropdownSelection(CHILD_VIEW);

        paramsSubject.next({ categories: CHILD_VIEW, pinnedItems: ['child2a'] });

        expect(service.pinnedItemsQuery()).toEqual({ items: ['child2a'], itemIdSpace: 'row' });
      });

      it('keeps sending a parent with no rows in the child view, and restores it in the parent view', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);
        const queryBeforeLanding = service.pinnedItemsQuery();

        landPinned(childRow('child1a', 'parent1'));
        expect(service.pinnedItemsQuery()).toBe(queryBeforeLanding);
        expect(queryBeforeLanding).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'parent',
        });

        service.setDropdownSelection(PARENT_VIEW);
        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'row',
        });
      });
    });

    describe('parents of the cached pins', () => {
      const parentQuery = (...items: string[]) => ({ items, itemIdSpace: 'parent' });

      it('sends every cached parent after a switch through a parent view where some have no rows', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(
          childRow('child1a', 'parent1'),
          childRow('child1b', 'parent1'),
          childRow('child2a', 'parent2'),
        );
        service.setDropdownSelection(PARENT_VIEW);
        landPinned(parentRow('parent1'));

        service.setDropdownSelection(OTHER_PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1', 'parent2'));
      });

      it('sends every cached parent after a switch through a parent view where none have rows', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'));
        service.setDropdownSelection(OTHER_PARENT_VIEW);
        landPinned();

        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1'));
      });

      it('knows the parent of a child pin before its rows land', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        service.pinItem(childRow('child1a', 'parent1'));
        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1'));
      });

      it('drops the parent of an unpinned child', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'), childRow('child2a', 'parent2'));

        service.unpinItem('child2a');
        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1'));
      });

      it('knows the parents of the rows pin-all adds', () => {
        const pinAllFetch: PinAllFetch<Row> = () =>
          of({ rows: [childRow('child2a', 'parent2')], totalElements: 1 });
        connectService(viewConfigs, { selection: CHILD_VIEW, pinAllFetch });
        pinInChildView(childRow('child1a', 'parent1'));
        landUnpinned();

        service.pinAll();
        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1', 'parent2'));
      });

      it('keeps only the parents of the pins a pin-limit trim keeps', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        service.setPinLimit(1);
        pinInChildView(childRow('child1a', 'parent1'), childRow('child2a', 'parent2'));

        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItems()).toEqual(['child1a']);
        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1'));
      });

      it('knows no parents for URL pins until their rows land', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'));
        paramsSubject.next({ categories: CHILD_VIEW, pinnedItems: ['child2a'] });

        service.setDropdownSelection(PARENT_VIEW);
        expect(service.pinnedItemsQuery()).toEqual(parentQuery());

        service.setDropdownSelection(CHILD_VIEW);
        landPinned(childRow('child2a', 'parent2'));
        service.setDropdownSelection(PARENT_VIEW);
        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent2'));
      });

      it('keeps the parents of cached pins that have no rows in the latest landing', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'), childRow('child2a', 'parent2'));

        landPinned(childRow('child1a', 'parent1'));
        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1', 'parent2'));
      });

      it('caps the parents at the pin limit when a switch comes before URL pins are trimmed', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinLimit(2);
        paramsSubject.next({
          categories: PARENT_VIEW,
          pinnedItems: ['parent1', 'parent2', 'parent3'],
        });

        service.setDropdownSelection(CHILD_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery('parent1', 'parent2'));
      });

      it('sends no parents when the pins were recorded in a view without a parent key', () => {
        connectService([...viewConfigs, NO_PARENT_KEY_VIEW_CONFIG], {
          selection: NO_PARENT_KEY_VIEW,
        });
        service.setPinnedItems(['id1']);

        service.setDropdownSelection(PARENT_VIEW);

        expect(service.pinnedItemsQuery()).toEqual(parentQuery());
      });
    });

    describe('hidden pins', () => {
      const hiddenCounts = () => ({
        hiddenPinCount: service.hiddenPinCount(),
        hiddenParentPinCount: service.hiddenParentPinCount(),
        hiddenCount: service.pinnedResultsCounts().hiddenCount,
        hiddenCountUnit: service.pinnedResultsCounts().hiddenCountUnit,
      });

      it('hides a parent pin with no rows in the child view', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);

        landPinned(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 1,
          hiddenParentPinCount: 1,
          hiddenCount: 1,
          hiddenCountUnit: 'parent',
        });
      });

      it('counts hidden child pins by row and by parent in the parent view', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(
          childRow('child1a', 'parent1'),
          childRow('child2a', 'parent2'),
          childRow('child2b', 'parent2'),
          childRow('child3a', 'parent3'),
          childRow('child3b', 'parent3'),
          childRow('child3c', 'parent3'),
        );
        service.setDropdownSelection(PARENT_VIEW);

        landPinned(parentRow('parent1'));

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 5,
          hiddenParentPinCount: 2,
          hiddenCount: 2,
          hiddenCountUnit: 'parent',
        });
      });

      it('counts hidden child pins by row in another child view with the same identity', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(
          childRow('child1a', 'parent1'),
          childRow('child2a', 'parent2'),
          childRow('child2b', 'parent2'),
        );
        service.setDropdownSelection(OTHER_CHILD_VIEW);

        landPinned(childRow('child1a', 'parent1'));

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 2,
          hiddenParentPinCount: 1,
          hiddenCount: 2,
          hiddenCountUnit: 'row',
        });
      });

      it('counts a partly shown parent once as pinned and its missing rows as hidden', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
        service.setDropdownSelection(OTHER_CHILD_VIEW);

        landPinned(childRow('child1a', 'parent1'));

        expect(service.pinnedResultsCounts()).toEqual({
          pinCount: 1,
          pinnedRowCount: 1,
          hiddenCount: 1,
          hiddenCountUnit: 'row',
        });
      });

      it('counts no rows and every pin as a hidden row when a pinned fetch fails in the same identity', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        pinInChildView(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
        service.setDropdownSelection(OTHER_CHILD_VIEW);

        service.fetchPinned(failedRequest());

        expect(service.pinnedResultsCounts()).toEqual({
          pinCount: 0,
          pinnedRowCount: 0,
          hiddenCount: 2,
          hiddenCountUnit: 'row',
        });
      });

      it('hides no pins when every cached parent has rows', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        service.setDropdownSelection(CHILD_VIEW);

        landPinned(childRow('child1a', 'parent1'));

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 0,
          hiddenParentPinCount: 0,
          hiddenCount: 0,
          hiddenCountUnit: 'parent',
        });
      });

      it('is unknown after a switch until the active view rows land', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');

        service.setDropdownSelection(CHILD_VIEW);

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: null,
          hiddenParentPinCount: null,
          hiddenCount: null,
          hiddenCountUnit: 'parent',
        });
      });

      it('is unknown while pinned rows load', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);

        service.fetchPinned(new Subject<{ data: Row[]; totalCount: number }>());

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: null,
          hiddenParentPinCount: null,
          hiddenCount: null,
          hiddenCountUnit: 'parent',
        });
      });

      it('hides every cached pin when a pinned fetch fails right after a switch', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);

        service.fetchPinned(failedRequest());

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 2,
          hiddenParentPinCount: 2,
          hiddenCount: 2,
          hiddenCountUnit: 'parent',
        });
        expect(service.pinnedResultsCounts()).toEqual({
          pinCount: 0,
          pinnedRowCount: null,
          hiddenCount: 2,
          hiddenCountUnit: 'parent',
        });
      });

      it('counts each child pin with no known parent as its own parent', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        paramsSubject.next({ categories: CHILD_VIEW, pinnedItems: ['child1a', 'child1b'] });
        service.setDropdownSelection(PARENT_VIEW);

        landPinned();

        expect(hiddenCounts()).toEqual({
          hiddenPinCount: 2,
          hiddenParentPinCount: 2,
          hiddenCount: 2,
          hiddenCountUnit: 'parent',
        });
      });

      describe('failedPinnedRowCount', () => {
        it('is null when no pinned fetch failed', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          pinInChildView(childRow('child1a', 'parent1'));

          expect(service.failedPinnedRowCount()).toBeNull();
        });

        it('counts the cached rows when they are the active view rows', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          service.setPinnedItems(['child1a', 'child1b']);

          service.fetchPinned(failedRequest());

          expect(service.failedPinnedRowCount()).toBe(2);
        });

        it('counts the parents of child pins in a self-parented view', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          pinInChildView(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
          service.setDropdownSelection(PARENT_VIEW);

          service.fetchPinned(failedRequest());

          expect(service.failedPinnedRowCount()).toBe(1);
        });

        it('is null in a child view showing pins made in a parent view', () => {
          connectService(viewConfigs, { selection: PARENT_VIEW });
          pinInParentView('parent1');
          service.setDropdownSelection(CHILD_VIEW);

          service.fetchPinned(failedRequest());

          expect(service.failedPinnedRowCount()).toBeNull();
        });

        it('stays known while a failed fetch of the active view rows is retried', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          service.setPinnedItems(['child1a', 'child1b']);
          const { source$ } = failsOnce(() => new Subject<{ data: Row[]; totalCount: number }>());
          service.fetchPinned(source$);

          service.retryPinnedFetch();

          expect(service.failedPinnedRowCount()).toBe(2);
        });
      });

      describe('hiddenRowCount', () => {
        it('counts the hidden rows when the pins are the active view rows', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          pinInChildView(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
          service.setDropdownSelection(OTHER_CHILD_VIEW);

          landPinned(childRow('child1a', 'parent1'));

          expect(service.hiddenRowCount()).toBe(1);
        });

        it('counts the hidden parents as rows in a self-parented view', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          pinInChildView(childRow('child1a', 'parent1'), childRow('child2a', 'parent2'));
          service.setDropdownSelection(PARENT_VIEW);

          landPinned(parentRow('parent1'));

          expect(service.hiddenRowCount()).toBe(1);
        });

        it('is null in a child view showing pins made in a parent view', () => {
          connectService(viewConfigs, { selection: PARENT_VIEW });
          pinInParentView('parent1', 'parent2');
          service.setDropdownSelection(CHILD_VIEW);

          landPinned(childRow('child1a', 'parent1'));

          expect(service.hiddenRowCount()).toBeNull();
        });

        it('is null while pinned rows load', () => {
          connectService(viewConfigs, { selection: CHILD_VIEW });
          pinInChildView(childRow('child1a', 'parent1'));

          service.fetchPinned(new Subject<{ data: Row[]; totalCount: number }>());

          expect(service.hiddenRowCount()).toBeNull();
        });
      });
    });

    describe('overwrite confirmation', () => {
      const CACHED_PINS = ['parent1', 'parent2'];
      // parent2 has no rows in the child view, so it is hidden there
      const hideAPinInChildView = (options: { pinAllFetch?: PinAllFetch<Row> } = {}) => {
        connectService(viewConfigs, { selection: PARENT_VIEW, ...options });
        pinInParentView(...CACHED_PINS);
        service.setDropdownSelection(CHILD_VIEW);
        landPinned(childRow('child1a', 'parent1'));
        landUnpinned();
        expect(service.hiddenPinCount()).toBe(1);
      };

      it('holds a pin while pins are hidden, leaving the cache as it was', () => {
        hideAPinInChildView();

        service.pinItem(childRow('child1b', 'parent1'));

        expect(service.isOverwriteConfirmationVisible()).toBe(true);
        expect(service.pinnedItems()).toEqual(CACHED_PINS);
        expect(recordedIdentity()).toEqual(PARENT_VIEW_IDENTITY);
      });

      it('applies the held pin once confirmed', () => {
        hideAPinInChildView();
        service.pinItem(childRow('child1b', 'parent1'));

        service.confirmPinEdit();

        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual(['child1a', 'child1b']);
        expect(recordedIdentity()).toEqual(CHILD_VIEW_IDENTITY);
      });

      it('drops the held pin once cancelled, leaving the pins as they were', () => {
        hideAPinInChildView();
        const queryBeforeEdit = service.pinnedItemsQuery();
        service.pinItem(childRow('child1b', 'parent1'));

        service.cancelPinEdit();

        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual(CACHED_PINS);
        expect(recordedIdentity()).toEqual(PARENT_VIEW_IDENTITY);
        expect(service.pinnedItemsQuery()).toBe(queryBeforeEdit);
      });

      it('holds an unpin until confirmed', () => {
        hideAPinInChildView();

        service.unpinItem('child1a');
        expect(service.isOverwriteConfirmationVisible()).toBe(true);
        expect(service.pinnedItems()).toEqual(CACHED_PINS);

        service.confirmPinEdit();
        expect(service.pinnedItems()).toEqual([]);
      });

      it('holds pin-all before starting its fetch', () => {
        const pinAllFetch = jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(
          () => of({ rows: [childRow('child3a', 'parent3')], totalElements: 1 }),
        );
        hideAPinInChildView({ pinAllFetch });

        service.pinAll();
        expect(service.isOverwriteConfirmationVisible()).toBe(true);
        expect(pinAllFetch).not.toHaveBeenCalled();

        service.confirmPinEdit();
        expect(pinAllFetch).toHaveBeenCalledTimes(1);
        expect(service.pinnedItems()).toEqual(['child1a', 'child3a']);
      });

      it('does nothing on confirm when the held pin can no longer be made', () => {
        hideAPinInChildView();
        service.pinItem(childRow('child3a', 'parent3'));
        service.setPinLimit(1);

        service.confirmPinEdit();

        expect(service.pinnedItems()).toEqual(CACHED_PINS);
      });

      it('does not prompt when no pins are hidden', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        service.setDropdownSelection(CHILD_VIEW);
        landPinned(childRow('child1a', 'parent1'));

        service.pinItem(childRow('child1b', 'parent1'));

        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual(['child1a', 'child1b']);
      });

      it('does not prompt on a view switch or on clear all pins', () => {
        hideAPinInChildView();

        service.setDropdownSelection(OTHER_CHILD_VIEW);
        expect(service.isOverwriteConfirmationVisible()).toBe(false);

        service.resetPinnedItems();
        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual([]);
      });

      it('does not prompt once the user hides the confirmation', () => {
        const appStorageService = TestBed.inject(AppStorageService);
        jest.spyOn(appStorageService, 'isOverwritePinsConfirmationHidden').mockReturnValue(true);
        hideAPinInChildView();

        service.pinItem(childRow('child1b', 'parent1'));

        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual(['child1a', 'child1b']);
      });

      it('stores the user choice to hide the confirmation', () => {
        const appStorageService = TestBed.inject(AppStorageService);
        // Stubbed so the choice isn't written to localStorage, where it would leak into other tests
        const setHidden = jest
          .spyOn(appStorageService, 'setOverwritePinsConfirmationHidden')
          .mockImplementation(() => undefined);
        connectService(viewConfigs, { selection: PARENT_VIEW });

        service.setOverwriteConfirmationHiddenByUser(true);

        expect(setHidden).toHaveBeenCalledWith(true);
      });

      it('drops the held edit on disconnect', () => {
        hideAPinInChildView();
        service.pinItem(childRow('child1b', 'parent1'));

        service.disconnect();

        expect(service.isOverwriteConfirmationVisible()).toBe(false);
        expect(service.pinnedItems()).toEqual(CACHED_PINS);
      });
    });

    describe('URL pins that match no row', () => {
      const URL_PINS = ['parent1', 'child1a'];
      const loadUrlPins = () => {
        connectService(viewConfigs, { selection: OTHER_PARENT_VIEW });
        paramsSubject.next({ categories: PARENT_VIEW, pinnedItems: URL_PINS });
      };

      it('are dropped once the rows land in the URL view', () => {
        loadUrlPins();

        landPinned(parentRow('parent1'));

        expect(service.pinnedItems()).toEqual(['parent1']);
        expect(service.hiddenPinCount()).toBe(0);
      });

      it('are kept after a failed pinned fetch, then dropped once a retry lands', () => {
        loadUrlPins();
        const { source$ } = failsOnce(() => of({ data: [parentRow('parent1')], totalCount: 1 }));
        service.fetchPinned(source$);
        expect(service.pinnedItems()).toEqual(URL_PINS);

        service.retryPinnedFetch();

        expect(service.pinnedItems()).toEqual(['parent1']);
      });

      it('wait for the URL view rows rather than another view rows', () => {
        loadUrlPins();
        service.setDropdownSelection(CHILD_VIEW);

        landPinned(childRow('child1b', 'parent1'));
        expect(service.pinnedItems()).toEqual(URL_PINS);

        service.setDropdownSelection(PARENT_VIEW);
        landPinned(parentRow('parent1'));
        expect(service.pinnedItems()).toEqual(['parent1']);
      });

      it('wait for the URL view rows rather than rows of another selection with the same keys', () => {
        loadUrlPins();
        service.setDropdownSelection(OTHER_PARENT_VIEW);

        landPinned(parentRow('parent1'));
        expect(service.pinnedItems()).toEqual(URL_PINS);

        service.setDropdownSelection(PARENT_VIEW);
        landPinned(parentRow('parent1'));
        expect(service.pinnedItems()).toEqual(['parent1']);
      });

      it('are not confirmed by rows requested in another selection that land after a switch back', () => {
        loadUrlPins();
        service.setDropdownSelection(OTHER_PARENT_VIEW);
        const otherSelectionRows$ = new Subject<ComparisonToolFetchResult<Row>>();
        service.fetchPinned(otherSelectionRows$);
        service.setDropdownSelection(PARENT_VIEW);

        otherSelectionRows$.next({ data: [parentRow('parent1')], totalCount: 1 });

        expect(service.pinnedItems()).toEqual(URL_PINS);
      });

      it('are not confirmed by rows requested for earlier pins that land after the URL change', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinnedItems(['parent2']);
        const earlierPinRows$ = new Subject<ComparisonToolFetchResult<Row>>();
        service.fetchPinned(earlierPinRows$);
        paramsSubject.next({ categories: PARENT_VIEW, pinnedItems: URL_PINS });

        earlierPinRows$.next({ data: [parentRow('parent2')], totalCount: 1 });

        expect(service.pinnedItems()).toEqual(URL_PINS);
      });

      it('are kept as they are when every one matches a row', () => {
        loadUrlPins();
        const pinsBeforeLanding = service.pinnedItems();

        landPinned(parentRow('child1a'), parentRow('parent1'));

        expect(service.pinnedItems()).toBe(pinsBeforeLanding);
      });

      it('leaves pins from a pin edit alone when some have no rows', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinnedItems(['parent1', 'parent2']);

        landPinned(parentRow('parent1'));

        expect(service.pinnedItems()).toEqual(['parent1', 'parent2']);
      });
    });

    describe('cachedPinsView', () => {
      it('records the dropdown selection on a pin edit', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        service.pinItem(childRow('child1a', 'parent1'));

        expect(service.cachedPinsView()).toEqual(CHILD_VIEW);
      });

      it('records the view a URL change selects', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });

        paramsSubject.next({ categories: CHILD_VIEW, pinnedItems: ['child1a'] });

        expect(service.cachedPinsView()).toEqual(CHILD_VIEW);
      });

      it('leaves the cached pins view alone on a dropdown change', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');

        service.setDropdownSelection(OTHER_PARENT_VIEW);

        expect(service.cachedPinsView()).toEqual(PARENT_VIEW);
      });
    });

    describe('hiddenPinsReturnView', () => {
      it('is the view the pins were made in after a switch', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');

        service.setDropdownSelection(CHILD_VIEW);

        expect(service.hiddenPinsReturnView()).toEqual(PARENT_VIEW);
      });

      it('is the view the pins were made in when their fetch fails after a switch', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        service.setDropdownSelection(CHILD_VIEW);

        service.fetchPinned(failedRequest());

        expect(service.hiddenPinsReturnView()).toEqual(PARENT_VIEW);
      });

      it('is null when the fetch fails in the view the pins were made in', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');

        service.fetchPinned(failedRequest());

        expect(service.hiddenPinsReturnView()).toBeNull();
      });

      it('is null when the fetch fails in a CT without dropdowns', () => {
        connectService(mockComparisonToolDataConfig);
        service.setPinnedItems(['id1']);

        service.fetchPinned(failedRequest());

        expect(service.hiddenPinsReturnView()).toBeNull();
      });

      it('is null when pins are hidden in the view they were made in without a failed fetch', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinnedItems(['parent1', 'parent2']);

        landPinned(parentRow('parent1'));

        expect(service.hiddenPinCount()).toBe(1);
        expect(service.hiddenPinsReturnView()).toBeNull();
      });

      it('is null when pins are hidden in a CT without dropdowns without a failed fetch', () => {
        connectService(mockComparisonToolDataConfig);
        service.setPinnedItems(['id1', 'id2']);

        service.fetchPinned(of({ data: rows('id1'), totalCount: 1 }));

        expect(service.hiddenPinCount()).toBe(1);
        expect(service.hiddenPinsReturnView()).toBeNull();
      });
    });

    describe('pinnedParents', () => {
      it('reads unique parents in row order with the parent key of the fetched view', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        service.setPinnedItems(['child2a', 'child1a', 'child2b']);

        landPinned(
          childRow('child2a', 'parent2'),
          childRow('child1a', 'parent1'),
          childRow('child2b', 'parent2'),
        );

        expect(service.pinnedParents()).toEqual(['parent2', 'parent1']);
      });

      it('reads the parent key active when the fetch was requested, not when it lands', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinnedItems(['parent1']);
        const pinnedResponse$ = new Subject<{ data: Row[]; totalCount: number }>();
        service.fetchPinned(pinnedResponse$);

        service.setDropdownSelection(CHILD_VIEW);
        pinnedResponse$.next({ data: [parentRow('parent1')], totalCount: 1 });

        expect(service.pinnedParents()).toEqual(['parent1']);
      });

      it('is empty when the view has no parent key', () => {
        connectService(mockComparisonToolDataConfig);

        landPinned({ _id: 'id1' }, { _id: 'id2' });

        expect(service.parentIdDataKey()).toBeNull();
        expect(service.pinnedParents()).toEqual([]);
      });
    });

    describe('isPinned after a view switch', () => {
      const fanOutParentToChildView = () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        service.setDropdownSelection(CHILD_VIEW);
        landPinned(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
        expect(service.pinnedItemsQuery().itemIdSpace).toBe('parent');
      };

      it('is true for the child rows a pinned parent fans out to', () => {
        fanOutParentToChildView();

        expect(service.isPinned('child1a')).toBe(true);
        expect(service.isPinned('child1b')).toBe(true);
        expect(service.isPinned('parent1')).toBe(false);
      });

      it('is true for the parent row pinned children collapse to', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        service.setPinnedItems(['child1a', 'child1b']);
        landPinned(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));
        service.setDropdownSelection(PARENT_VIEW);
        landPinned(parentRow('parent1'));
        expect(service.pinnedItemsQuery().itemIdSpace).toBe('parent');

        expect(service.isPinned('parent1')).toBe(true);
        expect(service.isPinned('child1a')).toBe(false);
      });

      it('unpins a fanned-out child row in one toggle', () => {
        fanOutParentToChildView();

        service.togglePin(childRow('child1a', 'parent1'));

        expect(service.pinnedItems()).toEqual(['child1b']);
      });
    });

    describe('after a failed pinned fetch in a view reached by a switch', () => {
      const PINNED_CHILD_ROWS = [childRow('child1a', 'parent1'), childRow('child2a', 'parent2')];

      const failPinnedFetchInChildView = (
        source$: Observable<{ data: Row[]; totalCount: number }> = failedRequest(),
      ) => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);
        service.fetchPinned(source$);
      };

      it('empties the pinned rows and parents but keeps the pinned items cache', () => {
        failPinnedFetchInChildView();

        expect(service.pinnedFetchFailed()).toBe(true);
        expect(service.pinnedData()).toEqual([]);
        expect(service.pinnedParents()).toEqual([]);
        expect(service.pinnedItems()).toEqual(['parent1', 'parent2']);
        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'parent',
        });
      });

      it('shows the pins again when the next pinned fetch succeeds', () => {
        failPinnedFetchInChildView();

        landPinned(...PINNED_CHILD_ROWS);

        expect(service.pinnedFetchFailed()).toBe(false);
        expect(service.pinnedData()).toEqual(PINNED_CHILD_ROWS);
      });

      it('shows the pins again when a retry succeeds', () => {
        const { source$, subscriptions } = failsOnce(() =>
          of({ data: PINNED_CHILD_ROWS, totalCount: PINNED_CHILD_ROWS.length }),
        );
        failPinnedFetchInChildView(source$);

        service.retryPinnedFetch();

        expect(subscriptions()).toBe(2);
        expect(service.pinnedFetchFailed()).toBe(false);
        expect(service.pinnedData()).toEqual(PINNED_CHILD_ROWS);
        expect(service.isLoadingTableData()).toBe(false);
      });

      it('stops counting the unloaded parents toward the pin limit', () => {
        failPinnedFetchInChildView();

        service.setPinLimit(2);

        expect(service.pinCount()).toBe(0);
        expect(service.hasReachedPinLimit()).toBe(false);
        expect(service.canPin(childRow('child3a', 'parent3'))).toBe(true);
      });

      it('replaces the unloaded pins and clears the failure on a confirmed pin edit', () => {
        failPinnedFetchInChildView();

        service.pinItem(childRow('child3a', 'parent3'));
        service.confirmPinEdit();

        expect(service.pinnedFetchFailed()).toBe(false);
        expect(service.pinnedItemsQuery()).toEqual({ items: ['child3a'], itemIdSpace: 'row' });
      });

      it('drops every pin and clears the failure on clear all pins', () => {
        failPinnedFetchInChildView();

        service.resetPinnedItems();

        expect(service.pinnedFetchFailed()).toBe(false);
        expect(service.pinnedItems()).toEqual([]);
      });
    });

    describe('after a failed unpinned fetch in a view reached by a switch', () => {
      it('keeps the pins cached for the previous view through a successful retry', () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1', 'parent2');
        service.setDropdownSelection(CHILD_VIEW);
        landPinned(childRow('child1a', 'parent1'));
        const { source$ } = failsOnce(() =>
          of({ data: [childRow('child2a', 'parent2')], totalCount: 1 }),
        );
        service.fetchUnpinned(source$);

        service.retryUnpinnedFetch();
        service.setDropdownSelection(PARENT_VIEW);

        expect(service.unpinnedFetchFailed()).toBe(false);
        expect(service.pinnedItems()).toEqual(['parent1', 'parent2']);
        expect(service.pinnedItemsQuery()).toEqual({
          items: ['parent1', 'parent2'],
          itemIdSpace: 'row',
        });
      });
    });

    describe('after a failed first pinned fetch', () => {
      const failFirstPinnedFetch = (selection: string[], pinnedItems: string[]) => {
        connectService(viewConfigs, { selection });
        service.setPinnedItems(pinnedItems);
        service.fetchPinned(failedRequest());
      };

      it('counts no pins in the parent view', () => {
        failFirstPinnedFetch(PARENT_VIEW, ['parent1', 'parent2']);

        expect(service.pinnedItems()).toEqual(['parent1', 'parent2']);
        expect(service.pinCount()).toBe(0);
      });

      it('counts no pins toward the pin limit in the child view', () => {
        failFirstPinnedFetch(CHILD_VIEW, ['child1a', 'child1b']);

        service.setPinLimit(2);

        expect(service.pinnedItems()).toEqual(['child1a', 'child1b']);
        expect(service.pinCount()).toBe(0);
        expect(service.hasReachedPinLimit()).toBe(false);
      });

      it('counts the pinned parents again when the next pinned fetch succeeds', () => {
        failFirstPinnedFetch(CHILD_VIEW, ['child1a', 'child1b']);

        landPinned(childRow('child1a', 'parent1'), childRow('child1b', 'parent1'));

        expect(service.pinCount()).toBe(1);
      });
    });

    describe('URL while the pinned rows on screen are from another view', () => {
      const PINNED_CHILD_ROW = childRow('child1a', 'parent1');
      const PARENT_VIEW_URL = { categories: PARENT_VIEW, pinnedItems: ['parent1'] };
      const CHILD_VIEW_URL = { categories: CHILD_VIEW, pinnedItems: ['child1a'] };

      const setUrl = (queryParams: Record<string, string>) => {
        (mockActivatedRoute.snapshot as { queryParams: Record<string, string> }).queryParams = {
          ...queryParams,
        };
      };
      const currentUrlParams = () =>
        deserializeComparisonToolUrlParams(mockActivatedRoute.snapshot?.queryParams ?? {});
      const currentUrl = () => {
        const { categories, pinnedItems } = currentUrlParams();
        return { categories, pinnedItems };
      };

      const pinInParentViewAndSync = () => {
        connectService(viewConfigs, { selection: PARENT_VIEW });
        pinInParentView('parent1');
        tick();
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);
      };

      const switchToChildView = () => {
        service.setDropdownSelection(CHILD_VIEW);
        tick();
      };

      it('keeps the parent view URL after a switch to the child view until its pinned rows land', fakeAsync(() => {
        pinInParentViewAndSync();

        switchToChildView();
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);

        landPinned(PINNED_CHILD_ROW);
        tick();
        expect(currentUrl()).toEqual(CHILD_VIEW_URL);
      }));

      it('keeps the child view URL after a switch to the parent view until its pinned rows land', fakeAsync(() => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        service.setPinnedItems(['child1a']);
        landPinned(PINNED_CHILD_ROW);
        tick();
        expect(currentUrl()).toEqual(CHILD_VIEW_URL);

        service.setDropdownSelection(PARENT_VIEW);
        tick();
        expect(currentUrl()).toEqual(CHILD_VIEW_URL);

        landPinned(parentRow('parent1'));
        tick();
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);
      }));

      it('writes a switch between views with the same id keys right away', fakeAsync(() => {
        pinInParentViewAndSync();

        service.setDropdownSelection(OTHER_PARENT_VIEW);
        tick();

        expect(currentUrl()).toEqual({ categories: OTHER_PARENT_VIEW, pinnedItems: ['parent1'] });
      }));

      it('writes a sort made before the child view pinned rows land once they land', fakeAsync(() => {
        const sort = [{ field: 'name', order: -1 }];
        pinInParentViewAndSync();
        switchToChildView();

        service.setSort(sort);
        tick();
        expect(currentUrlParams().sortFields).toBeUndefined();

        landPinned(PINNED_CHILD_ROW);
        tick();
        expect(currentUrlParams().sortFields).toEqual(['name']);
      }));

      it('writes the parent view URL back after a link to the child view that keeps comparison tool state', fakeAsync(() => {
        pinInParentViewAndSync();

        setUrl({ categories: 'Child,A' });
        lastSuccessfulNavigation = keepStateNavigation;
        paramsSubject.next({ categories: CHILD_VIEW });
        tick();
        expect(service.dropdownSelection()).toEqual(CHILD_VIEW);
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);

        landPinned(PINNED_CHILD_ROW);
        tick();
        expect(currentUrl()).toEqual(CHILD_VIEW_URL);
      }));

      it('keeps the parent view URL after a failed pinned fetch in the child view until a retry succeeds', fakeAsync(() => {
        const { source$ } = failsOnce(() => of({ data: [PINNED_CHILD_ROW], totalCount: 1 }));
        pinInParentViewAndSync();
        switchToChildView();

        service.fetchPinned(source$);
        tick();
        expect(service.pinnedFetchFailed()).toBe(true);
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);

        service.retryPinnedFetch();
        tick();
        expect(currentUrl()).toEqual(CHILD_VIEW_URL);
      }));

      it('drops the URL pins after a failed pinned fetch in the same view', fakeAsync(() => {
        pinInParentViewAndSync();

        service.fetchPinned(failedRequest());
        tick();

        expect(currentUrl()).toEqual({ categories: PARENT_VIEW, pinnedItems: undefined });
      }));

      it('keeps the URL pins on first load until the pinned rows land', fakeAsync(() => {
        setUrl({ categories: 'Parent,A', pinned: 'parent1' });
        connectService(viewConfigs, {
          initialParams: { categories: PARENT_VIEW, pinnedItems: ['parent1'] },
        });
        tick();
        expect(mockRouter.navigate).not.toHaveBeenCalled();

        landPinned(parentRow('parent1'));
        tick();
        expect(currentUrl()).toEqual(PARENT_VIEW_URL);
      }));
    });

    describe('pin limit by parent', () => {
      const childrenOf = (parentNumber: number, count: number): Row[] =>
        Array.from({ length: count }, (_, index) =>
          childRow(
            `child${parentNumber}${String.fromCharCode(97 + index)}`,
            `parent${parentNumber}`,
          ),
        );

      const PINNED_PARENT_COUNT = 2;
      const pinLimitFor = (hasReachedPinLimit: boolean) =>
        hasReachedPinLimit ? PINNED_PARENT_COUNT : PINNED_PARENT_COUNT + 1;

      type PinSetupOptions = { hasReachedPinLimit?: boolean; pinAllFetch?: PinAllFetch<Row> };

      const pinTwoParentsInChildView = ({
        hasReachedPinLimit = true,
        pinAllFetch,
      }: PinSetupOptions = {}) => {
        connectService(viewConfigs, { selection: CHILD_VIEW, pinAllFetch });
        service.setPinLimit(pinLimitFor(hasReachedPinLimit));
        pinInChildView(...childrenOf(1, 2), ...childrenOf(2, 1));
        expect(service.hasReachedPinLimit()).toBe(hasReachedPinLimit);
      };

      const pinTwoParentsInParentView = ({
        hasReachedPinLimit = true,
        pinAllFetch,
      }: PinSetupOptions = {}) => {
        connectService(viewConfigs, { selection: PARENT_VIEW, pinAllFetch });
        service.setPinLimit(pinLimitFor(hasReachedPinLimit));
        pinInParentView('parent1', 'parent2');
        expect(service.hasReachedPinLimit()).toBe(hasReachedPinLimit);
      };

      const pinTwoRowsInViewWithNoParentKey = ({
        hasReachedPinLimit = true,
        pinAllFetch,
      }: PinSetupOptions = {}) => {
        connectService(mockComparisonToolDataConfig, { pinAllFetch });
        service.setPinLimit(pinLimitFor(hasReachedPinLimit));
        service.setPinnedItems(['id1', 'id2']);
        landPinned(...rows('id1', 'id2'));
        expect(service.parentIdDataKey()).toBeNull();
        expect(service.hasReachedPinLimit()).toBe(hasReachedPinLimit);
      };

      describe('canPin', () => {
        describe('in the parent view', () => {
          it('lets a new parent be pinned below the limit', () => {
            pinTwoParentsInParentView({ hasReachedPinLimit: false });
            expect(service.canPin(parentRow('parent3'))).toBe(true);
          });

          it('does not let a new parent be pinned at the limit', () => {
            pinTwoParentsInParentView({ hasReachedPinLimit: true });
            expect(service.canPin(parentRow('parent3'))).toBe(false);
          });
        });

        describe('in the child view', () => {
          it('lets a child of a pinned parent be pinned below the limit', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: false });
            expect(service.canPin(childRow('child1c', 'parent1'))).toBe(true);
          });

          it('lets a child of a new parent be pinned below the limit', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: false });
            expect(service.canPin(childRow('child3a', 'parent3'))).toBe(true);
          });

          it('lets a child of a pinned parent be pinned at the limit', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: true });
            expect(service.canPin(childRow('child1c', 'parent1'))).toBe(true);
          });

          it('does not let a child of a new parent be pinned at the limit', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: true });
            expect(service.canPin(childRow('child3a', 'parent3'))).toBe(false);
          });
        });

        describe('in a view with no parent key', () => {
          it('lets a new row be pinned below the limit', () => {
            pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: false });
            expect(service.canPin(row('id3'))).toBe(true);
          });

          it('does not let a new row be pinned at the limit', () => {
            pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: true });
            expect(service.canPin(row('id3'))).toBe(false);
          });
        });
      });

      describe('prebudgetedParentIdsForUnpinnedFetch', () => {
        it('is unset below the limit in the parent view', () => {
          pinTwoParentsInParentView({ hasReachedPinLimit: false });
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toBeUndefined();
        });

        it('is unset at the limit in the parent view', () => {
          pinTwoParentsInParentView({ hasReachedPinLimit: true });
          expect(service.isChildView()).toBe(false);
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toBeUndefined();
        });

        it('is unset below the limit in the child view', () => {
          pinTwoParentsInChildView({ hasReachedPinLimit: false });
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toBeUndefined();
        });

        it('holds the pinned parents at the limit in the child view', () => {
          pinTwoParentsInChildView({ hasReachedPinLimit: true });
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toEqual(['parent1', 'parent2']);
        });

        it('is unset below the limit in a view with no parent key', () => {
          pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: false });
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toBeUndefined();
        });

        it('is unset at the limit in a view with no parent key', () => {
          pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: true });
          expect(service.prebudgetedParentIdsForUnpinnedFetch()).toBeUndefined();
        });
      });

      describe('canPinAll', () => {
        describe('in the parent view', () => {
          it('follows the unpinned row count below the limit', () => {
            pinTwoParentsInParentView({ hasReachedPinLimit: false });

            landUnpinned({ totalCount: 1 });
            expect(service.canPinAll()).toBe(true);

            landUnpinned({ totalCount: 0 });
            expect(service.canPinAll()).toBe(false);
          });

          it('is false at the limit', () => {
            pinTwoParentsInParentView({ hasReachedPinLimit: true });
            landUnpinned({ totalCount: 1 });
            expect(service.canPinAll()).toBe(false);
          });
        });

        describe('in the child view', () => {
          it('follows the unpinned row count below the limit', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: false });

            landUnpinned({ totalCount: 1, hasRowsForPrebudgetedParents: false });
            expect(service.canPinAll()).toBe(true);

            landUnpinned({ totalCount: 0, hasRowsForPrebudgetedParents: true });
            expect(service.canPinAll()).toBe(false);
          });

          it('is true at the limit when a child of a pinned parent is unpinned', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: true });
            landUnpinned({ totalCount: 1, hasRowsForPrebudgetedParents: true });
            expect(service.canPinAll()).toBe(true);
          });

          it('is false at the limit when no child of a pinned parent is unpinned', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: true });
            landUnpinned({ totalCount: 1, hasRowsForPrebudgetedParents: false });
            expect(service.canPinAll()).toBe(false);
          });

          it('is false at the limit when the unpinned result has no answer', () => {
            pinTwoParentsInChildView({ hasReachedPinLimit: true });
            landUnpinned({ totalCount: 1, hasRowsForPrebudgetedParents: null });
            expect(service.hasRowsForPrebudgetedParents()).toBeNull();
            expect(service.canPinAll()).toBe(false);
          });
        });

        describe('in a view with no parent key', () => {
          it('follows the unpinned row count below the limit', () => {
            pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: false });

            landUnpinned({ totalCount: 1 });
            expect(service.canPinAll()).toBe(true);

            landUnpinned({ totalCount: 0 });
            expect(service.canPinAll()).toBe(false);
          });

          it('is false at the limit', () => {
            pinTwoRowsInViewWithNoParentKey({ hasReachedPinLimit: true });
            landUnpinned({ totalCount: 1 });
            expect(service.canPinAll()).toBe(false);
          });
        });
      });

      describe('pinAll', () => {
        const stubFetch = () =>
          jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(() =>
            of({ rows: [], totalElements: 0 }),
          );

        it('counts the budget by parent and sends the pinned parents below the limit in the child view', () => {
          const pinAllFetch = stubFetch();
          pinTwoParentsInChildView({ hasReachedPinLimit: false, pinAllFetch });
          expect(service.pinnedRowCount()).toBeGreaterThan(service.pinCount());
          landUnpinned();

          service.pinAll();

          expect(pinAllFetch).toHaveBeenCalledWith(
            service.query(),
            service.pinLimit() - PINNED_PARENT_COUNT,
            ['parent1', 'parent2'],
          );
        });

        it('runs at a budget of 0 and sends the pinned parents at the limit in the child view', () => {
          const pinAllFetch = stubFetch();
          pinTwoParentsInChildView({ hasReachedPinLimit: true, pinAllFetch });
          landUnpinned({ hasRowsForPrebudgetedParents: true });

          service.pinAll();

          expect(pinAllFetch).toHaveBeenCalledWith(service.query(), 0, ['parent1', 'parent2']);
        });

        it('pins the children of pinned parents at the limit in the child view', () => {
          const pinAllFetch: PinAllFetch<Row> = () =>
            of({ rows: [childRow('child1c', 'parent1')], totalElements: 1 });
          pinTwoParentsInChildView({ hasReachedPinLimit: true, pinAllFetch });
          landUnpinned({ hasRowsForPrebudgetedParents: true });

          service.pinAll();

          expect(service.pinnedItems()).toEqual(['child1a', 'child1b', 'child2a', 'child1c']);
        });

        it('does nothing at the limit in the child view when no child of a pinned parent is unpinned', () => {
          const pinAllFetch = stubFetch();
          pinTwoParentsInChildView({ hasReachedPinLimit: true, pinAllFetch });
          landUnpinned({ hasRowsForPrebudgetedParents: false });

          service.pinAll();

          expect(pinAllFetch).not.toHaveBeenCalled();
        });

        it('never sends the pinned parents in the parent view', () => {
          const pinAllFetch = stubFetch();
          pinTwoParentsInParentView({ hasReachedPinLimit: false, pinAllFetch });
          landUnpinned();

          service.pinAll();

          expect(pinAllFetch).toHaveBeenCalledWith(
            service.query(),
            service.pinLimit() - PINNED_PARENT_COUNT,
            undefined,
          );
        });

        describe('when the view changes while the fetch is in flight', () => {
          const pinAllInParentView = () => {
            const pinAllResponse$ = new Subject<{ rows: Row[]; totalElements: number }>();
            pinTwoParentsInParentView({
              hasReachedPinLimit: false,
              pinAllFetch: () => pinAllResponse$,
            });
            landUnpinned();
            service.pinAll();
            return pinAllResponse$;
          };

          it('discards the result when the view identity changes', () => {
            const pinAllResponse$ = pinAllInParentView();
            const pinsBeforeSwitch = service.pinnedItems();
            const loggerWarnSpy = jest.spyOn(SourceLogger.prototype, 'warn');
            const toastWarnSpy = jest.spyOn(
              TestBed.inject(ToastNotificationService),
              'showWarning',
            );

            service.setDropdownSelection(CHILD_VIEW);
            pinAllResponse$.next({ rows: [parentRow('parent3')], totalElements: 2 });

            expect(service.pinnedItems()).toBe(pinsBeforeSwitch);
            expect(recordedIdentity()).toEqual(PARENT_VIEW_IDENTITY);
            expect(toastWarnSpy).not.toHaveBeenCalled();
            expect(loggerWarnSpy).toHaveBeenCalledTimes(1);
          });

          it('writes the result when the new view has the same identity', () => {
            const pinAllResponse$ = pinAllInParentView();

            service.setDropdownSelection(OTHER_PARENT_VIEW);
            pinAllResponse$.next({ rows: [parentRow('parent3')], totalElements: 1 });

            expect(service.pinnedItems()).toEqual(['parent1', 'parent2', 'parent3']);
          });
        });
      });

      it('counts pins by parent in a view with a parent key', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        pinInChildView(...childrenOf(1, 4), ...childrenOf(2, 4), ...childrenOf(3, 4));

        expect(service.pinnedRowCount()).toBe(12);
        expect(service.pinCount()).toBe(3);
      });

      it('lets a child of a pinned parent be pinned at the limit', () => {
        pinTwoParentsInChildView();
        const childOfPinnedParent = childRow('child1c', 'parent1');

        service.pinItem(childOfPinnedParent);

        expect(service.isPinned('child1c')).toBe(true);
      });

      it('does not let a row of a new parent be pinned at the limit', () => {
        pinTwoParentsInChildView();
        const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
        const childOfNewParent = childRow('child3a', 'parent3');

        expect(service.isPinToggleEnabled(childOfNewParent)).toBe(false);
        service.pinItem(childOfNewParent);

        expect(service.isPinned('child3a')).toBe(false);
        expect(warnSpy).not.toHaveBeenCalled();
      });

      it('always lets a pinned row be unpinned', () => {
        pinTwoParentsInChildView();
        const pinnedChild = childRow('child2a', 'parent2');

        expect(service.isPinToggleEnabled(pinnedChild)).toBe(true);
        service.togglePin(pinnedChild);

        expect(service.isPinned('child2a')).toBe(false);
      });

      it('keeps every row of a fan-out whose parents are within the limit', () => {
        const PIN_LIMIT = 50;
        const CHILDREN_PER_PARENT = 3;
        const parentNumbers = Array.from({ length: PIN_LIMIT }, (_, index) => index + 1);
        connectService(viewConfigs, { selection: PARENT_VIEW });
        service.setPinLimit(PIN_LIMIT);
        pinInParentView(...parentNumbers.map((parentNumber) => `parent${parentNumber}`));
        service.setDropdownSelection(CHILD_VIEW);
        const pinsBeforeFanOut = service.pinnedItems();
        const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');

        landPinned(
          ...parentNumbers.flatMap((parentNumber) => childrenOf(parentNumber, CHILDREN_PER_PARENT)),
        );

        expect(service.pinnedData()).toHaveLength(PIN_LIMIT * CHILDREN_PER_PARENT);
        expect(service.pinnedItems()).toBe(pinsBeforeFanOut);
        expect(warnSpy).not.toHaveBeenCalled();
      });

      it('caps by parent in response order without splitting a parent', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });
        service.setPinLimit(2);
        service.setPinnedItems(['child2a', 'child1a', 'child3a', 'child1b']);
        const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');

        landPinned(
          childRow('child2a', 'parent2'),
          childRow('child1a', 'parent1'),
          childRow('child3a', 'parent3'),
          childRow('child1b', 'parent1'),
        );

        expect(service.pinnedItems()).toEqual(['child2a', 'child1a', 'child1b']);
        expect(service.pinnedParents()).toEqual(['parent2', 'parent1']);
        expect(warnSpy).toHaveBeenCalledTimes(1);
      });
    });

    describe('nouns', () => {
      const PARENT_NOUN: ComparisonToolNoun = { singular: 'Parent', plural: 'Parents' };
      const CHILD_NOUN: ComparisonToolNoun = { singular: 'Child', plural: 'Children' };
      const CHILD_NOUNS: ComparisonToolNouns = { viewNoun: CHILD_NOUN, parentNoun: PARENT_NOUN };

      const configsWithNouns: ComparisonToolConfig[] = viewConfigs.map((config) => ({
        ...config,
        view_noun: config.dropdowns === CHILD_VIEW ? CHILD_NOUN : PARENT_NOUN,
        parent_noun: PARENT_NOUN,
      }));

      it('should fall back to no nouns when the config sets none', () => {
        connectService(viewConfigs, { selection: CHILD_VIEW });

        expect(service.nouns()).toEqual(NO_NOUNS);
      });

      it('should use the view noun and drop the parent noun outside a child view', () => {
        connectService(configsWithNouns, { selection: PARENT_VIEW });

        expect(service.nouns()).toEqual({ viewNoun: PARENT_NOUN, parentNoun: null });
      });

      it('should use the config nouns as stored in a child view', () => {
        connectService(configsWithNouns, { selection: CHILD_VIEW });

        expect(service.nouns()).toEqual(CHILD_NOUNS);
      });

      it('should keep the config nouns after a failed first fetch in a child view', () => {
        connectService(configsWithNouns, { selection: CHILD_VIEW });
        service.setPinnedItems(['child1a']);

        service.fetchPinned(failedRequest());

        expect(service.nouns()).toEqual(CHILD_NOUNS);
      });

      it('should word the pin limit tooltip by parent in a child view', () => {
        connectService(configsWithNouns, { selection: CHILD_VIEW });
        service.setPinLimit(2);

        expect(service.disabledPinTooltip()).toBe(
          'You have already pinned the maximum number of results (children for 2 parents). You must unpin all children for a parent before you can pin children for a new parent.',
        );
      });

      it('should word the pin limit toast by parent in a child view', () => {
        connectService(configsWithNouns, { selection: CHILD_VIEW });
        service.setPinLimit(1);
        service.setPinnedItems(['child1a', 'child1b', 'child2a']);
        const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');

        landPinned(
          childRow('child1a', 'parent1'),
          childRow('child1b', 'parent1'),
          childRow('child2a', 'parent2'),
        );

        expect(warnSpy).toHaveBeenCalledWith(
          'Only 2 children were pinned, because you reached the maximum of 1 pinned parent. Some children were skipped because they belong to a parent not already in your pinned list.',
        );
      });
    });
  });

  describe('global pinned items cache', () => {
    const mockConfigs: ComparisonToolConfig[] = [
      {
        ...mockComparisonToolDataConfig[0],
        dropdowns: ['category1', 'option1'],
      },
      {
        ...mockComparisonToolDataConfig[0],
        dropdowns: ['category1', 'option2'],
      },
      {
        ...mockComparisonToolDataConfig[0],
        dropdowns: ['category2', 'option1'],
      },
    ];

    beforeEach(() => {
      connectService(mockConfigs, { selection: ['category1', 'option1'] });
    });

    describe('hidden pins', () => {
      beforeEach(() => {
        service.setPinnedItems(['item1', 'item2']);
        service.fetchPinned(of({ data: rows('item1', 'item2'), totalCount: 2 }));
        service.setDropdownSelection(['category1', 'option2']);
      });

      it('counts cached ids with no row in another view', () => {
        service.fetchPinned(of({ data: rows('item1'), totalCount: 1 }));

        expect(service.hiddenPinCount()).toBe(1);
        expect(service.pinnedResultsCounts().hiddenCount).toBe(1);
      });

      it('counts every cached id when none have rows in another view', () => {
        service.fetchPinned(of({ data: [], totalCount: 0 }));

        expect(service.pinnedResultsCounts()).toEqual({
          pinCount: 0,
          pinnedRowCount: 0,
          hiddenCount: 2,
          hiddenCountUnit: 'row',
        });
      });
    });

    it('should carry over pinned items when switching dropdown selections', () => {
      service.pinItem(row('item1'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }], totalCount: 1 }));
      service.pinItem(row('item2'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }, { _id: 'item2' }], totalCount: 2 }));
      expect(service.pinnedItemsSet().size).toBe(2);

      service.setDropdownSelection(['category1', 'option2']);
      expect(service.pinnedItemsSet().size).toBe(2);
      expect(service.isPinned('item1')).toBe(true);
      expect(service.isPinned('item2')).toBe(true);
    });

    it('should preserve cache when switching selections without modifying pins', () => {
      service.pinItem(row('item1'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }], totalCount: 1 }));

      service.pinItem(row('item2'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }, { _id: 'item2' }], totalCount: 2 }));
      const initialPins = (service as any).querySignal().pinnedItems;

      service.setDropdownSelection(['category1', 'option2']);

      const pinsAfterSwitch = (service as any).querySignal().pinnedItems;
      expect(pinsAfterSwitch).toEqual(initialPins);
      expect(pinsAfterSwitch).toEqual(['item1', 'item2']);

      service.setDropdownSelection(['category1', 'option1']);

      const pinsAfterSwitchBack = (service as any).querySignal().pinnedItems;
      expect(pinsAfterSwitchBack).toEqual(initialPins);
    });

    it('should handle pinning/unpinning across different selections', () => {
      service.pinItem(row('item1'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }], totalCount: 1 }));
      service.pinItem(row('item2'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }, { _id: 'item2' }], totalCount: 2 }));
      expect(service.pinnedItemsSet().size).toBe(2);

      service.setDropdownSelection(['category1', 'option2']);
      expect(service.pinnedItemsSet().size).toBe(2);

      service.pinItem(row('item3'));
      service.fetchPinned(
        of({ data: [{ _id: 'item1' }, { _id: 'item2' }, { _id: 'item3' }], totalCount: 3 }),
      );
      expect(service.pinnedItemsSet().size).toBe(3);
      expect(service.isPinned('item1')).toBe(true);
      expect(service.isPinned('item2')).toBe(true);
      expect(service.isPinned('item3')).toBe(true);

      service.setDropdownSelection(['category1', 'option1']);
      expect(service.pinnedItemsSet().size).toBe(3);
      expect(service.isPinned('item1')).toBe(true);
      expect(service.isPinned('item2')).toBe(true);
      expect(service.isPinned('item3')).toBe(true);
    });

    it('should handle unpinning items and carry over changes', () => {
      service.pinItem(row('item1'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }], totalCount: 1 }));
      service.pinItem(row('item2'));
      service.fetchPinned(of({ data: [{ _id: 'item1' }, { _id: 'item2' }], totalCount: 2 }));
      service.pinItem(row('item3'));
      service.fetchPinned(
        of({ data: [{ _id: 'item1' }, { _id: 'item2' }, { _id: 'item3' }], totalCount: 3 }),
      );

      service.unpinItem('item1');
      service.fetchPinned(of({ data: [{ _id: 'item2' }, { _id: 'item3' }], totalCount: 2 }));
      expect(service.pinnedItemsSet().size).toBe(2);
      expect(service.isPinned('item1')).toBe(false);

      service.setDropdownSelection(['category1', 'option2']);
      expect(service.pinnedItemsSet().size).toBe(2);
      expect(service.isPinned('item1')).toBe(false);
      expect(service.isPinned('item2')).toBe(true);
      expect(service.isPinned('item3')).toBe(true);
    });

    it('should handle toggling pins correctly across selections', () => {
      service.togglePin(row('item1'));
      expect(service.isPinned('item1')).toBe(true);

      service.togglePin(row('item1'));
      expect(service.isPinned('item1')).toBe(false);

      service.togglePin(row('item1'));
      expect(service.isPinned('item1')).toBe(true);

      service.setDropdownSelection(['category1', 'option2']);

      expect(service.isPinned('item1')).toBe(true);

      service.setDropdownSelection(['category1', 'option1']);

      expect(service.isPinned('item1')).toBe(true);
    });

    it('should handle pinning multiple items at once', () => {
      service.setPinnedItems(['item1', 'item2', 'item3']);
      expect(service.pinnedItemsSet().size).toBe(3);

      service.setDropdownSelection(['category2', 'option1']);

      expect(service.pinnedItemsSet().size).toBe(3);
      expect(service.isPinned('item1')).toBe(true);
      expect(service.isPinned('item2')).toBe(true);
      expect(service.isPinned('item3')).toBe(true);

      service.setDropdownSelection(['category1', 'option1']);

      expect(service.pinnedItemsSet().size).toBe(3);
      expect(service.isPinned('item1')).toBe(true);
      expect(service.isPinned('item2')).toBe(true);
      expect(service.isPinned('item3')).toBe(true);
    });
  });

  describe('pin/unpin functionality', () => {
    it('should track pinned items correctly', () => {
      connectService();
      service.pinItem(row('id1'));

      expect(service.isPinned('id1')).toBe(true);
      expect(service.isPinned('id2')).toBe(false);
    });

    it('should toggle pin state', () => {
      connectService();
      service.togglePin(row('id1'));

      expect(service.isPinned('id1')).toBe(true);

      service.togglePin(row('id1'));

      expect(service.isPinned('id1')).toBe(false);
    });

    it('should not pin beyond the pin limit', () => {
      connectService();
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2']);
      service.fetchPinned(of({ data: [{ _id: 'id1' }, { _id: 'id2' }], totalCount: 2 }));

      service.pinItem(row('id3'));

      expect(service.isPinned('id1')).toBe(true);
      expect(service.isPinned('id2')).toBe(true);
      expect(service.isPinned('id3')).toBe(false);
    });

    it('should clamp the configured pin limit to MAX_PIN_LIMIT', () => {
      connectService();

      service.setPinLimit(MAX_PIN_LIMIT + 10);

      expect(service.pinLimit()).toBe(MAX_PIN_LIMIT);
    });

    it('should not add duplicate items when pinItem is called multiple times with same id', () => {
      connectService();

      service.pinItem(row('id1'));
      service.pinItem(row('id1'));
      service.pinItem(row('id1'));

      expect(service.pinnedItems()).toEqual(['id1']);
      expect(service.isPinned('id1')).toBe(true);
    });

    it('should deduplicate items when setPinnedItems receives array with duplicates', () => {
      connectService();

      service.setPinnedItems(['id1', 'id2', 'id1', 'id3', 'id2']);

      expect(service.pinnedItems()).toEqual(['id1', 'id2', 'id3']);
      expect(service.pinnedItemsSet().size).toBe(3);
      expect(service.isPinned('id1')).toBe(true);
      expect(service.isPinned('id2')).toBe(true);
      expect(service.isPinned('id3')).toBe(true);
    });

    it('should handle setPinnedItems with null and return empty array', () => {
      connectService();

      service.pinItem(row('id1'));
      expect(service.isPinned('id1')).toBe(true);

      service.setPinnedItems(null);

      expect(service.pinnedItems()).toEqual([]);
      expect(service.pinnedItemsSet().size).toBe(0);
    });

    it('should maintain data integrity when pinning, unpinning, and re-pinning same item', () => {
      connectService();

      service.pinItem(row('id1'));
      expect(service.isPinned('id1')).toBe(true);

      service.unpinItem('id1');
      expect(service.isPinned('id1')).toBe(false);

      service.pinItem(row('id1'));
      expect(service.isPinned('id1')).toBe(true);

      expect(service.pinnedItems()).toEqual(['id1']);
    });
  });

  describe('pinned data capping', () => {
    it('should trim pinned data down to the pin limit and warn', () => {
      connectService();
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2', 'id3']);

      service.fetchPinned(of({ data: rows('id1', 'id2', 'id3'), totalCount: 3 }));

      expect(service.pinnedData()).toEqual(rows('id1', 'id2'));
      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(warnSpy).toHaveBeenCalledWith(
        'Only 2 results were pinned, because you reached the maximum of 2 pinned results.',
      );
    });

    it('should use singular wording when only one item could be pinned', () => {
      connectService();
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
      service.setPinLimit(1);
      service.setPinnedItems(['id1', 'id2']);

      service.fetchPinned(of({ data: rows('id1', 'id2'), totalCount: 2 }));

      expect(warnSpy).toHaveBeenCalledWith(
        'Only 1 result was pinned, because you reached the maximum of 1 pinned result.',
      );
    });

    it('should leave pinned data at the pin limit untouched', () => {
      connectService();
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2']);

      service.fetchPinned(of({ data: rows('id1', 'id2'), totalCount: 2 }));

      expect(service.pinnedData()).toEqual(rows('id1', 'id2'));
      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should not republish the pins when the row id is not unique in the data', () => {
      connectService();
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2']);
      const pinsBeforeTrim = service.pinnedItems();

      // A duplicated row id means trimming can never bring the row count down to the id count, so
      // republishing the trimmed ids here would refetch the same over-limit data indefinitely
      service.fetchPinned(of({ data: rows('id1', 'id2', 'id2'), totalCount: 3 }));

      expect(service.pinnedItems()).toBe(pinsBeforeTrim);
    });

    it('should cap pins restored from the URL', () => {
      connectService(mockComparisonToolDataConfig, {
        initialParams: { pinnedItems: ['id1', 'id2', 'id3'] },
      });
      service.setPinLimit(2);
      expect(service.pinnedItems()).toEqual(['id1', 'id2', 'id3']);

      service.fetchPinned(of({ data: rows('id1', 'id2', 'id3'), totalCount: 3 }));

      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
    });
  });

  describe('pinAll', () => {
    const pinnedRows = (...ids: string[]) => {
      service.setPinnedItems(ids);
      service.fetchPinned(of({ data: rows(...ids), totalCount: ids.length }));
    };

    const stubFetch = (result: { rows: Row[]; totalElements: number }) =>
      jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(() => of(result));

    const connectWithMatchingRows = (pinAllFetch: PinAllFetch<Row>) => {
      connectService(mockComparisonToolDataConfig, { pinAllFetch });
      landUnpinned();
    };

    it('should union the returned rows with the existing pins', () => {
      const pinAllFetch = stubFetch({ rows: rows('id2', 'id3'), totalElements: 2 });
      connectWithMatchingRows(pinAllFetch);
      pinnedRows('id1');

      service.pinAll();

      expect(service.pinnedItems()).toEqual(['id1', 'id2', 'id3']);
    });

    it('should request only the pins the user has left', () => {
      const pinAllFetch = stubFetch({ rows: [], totalElements: 0 });
      connectWithMatchingRows(pinAllFetch);
      service.setPinLimit(3);
      pinnedRows('id1');

      service.pinAll();

      expect(pinAllFetch).toHaveBeenCalledWith(service.query(), 2, undefined);
    });

    it('should never request more than MAX_PIN_LIMIT', () => {
      const pinAllFetch = stubFetch({ rows: [], totalElements: 0 });
      connectWithMatchingRows(pinAllFetch);
      service.setPinLimit(MAX_PIN_LIMIT + 10);

      service.pinAll();

      expect(pinAllFetch).toHaveBeenCalledWith(service.query(), MAX_PIN_LIMIT, undefined);
    });

    it('should show an error when the fetch fails', () => {
      const pinAllFetch = jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(() =>
        throwError(() => new Error('boom')),
      );
      connectWithMatchingRows(pinAllFetch);
      const errorSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showError');

      service.pinAll();

      expect(errorSpy).toHaveBeenCalledWith(
        'Something went wrong while pinning all matching rows. Please try again.',
      );
    });

    it('should report a failed fetch under its endpoint and status', () => {
      connectWithMatchingRows(jest.fn(failedRequest));
      const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();

      service.pinAll();

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        formatHttpErrorReportMessage(PIN_ALL_ERROR_MESSAGE, requestError),
        expect.objectContaining({ error: requestError }),
      );
    });

    it('should warn when there were more matching rows than could be pinned', () => {
      const pinAllFetch = stubFetch({ rows: rows('id1', 'id2'), totalElements: 5 });
      connectWithMatchingRows(pinAllFetch);
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
      service.setPinLimit(2);

      service.pinAll();

      expect(warnSpy).toHaveBeenCalledWith(
        'Only 2 results were pinned, because you reached the maximum of 2 pinned results.',
      );
    });

    it('should not warn when every matching row was pinned', () => {
      const pinAllFetch = stubFetch({ rows: rows('id1', 'id2'), totalElements: 2 });
      connectWithMatchingRows(pinAllFetch);
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');

      service.pinAll();

      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      expect(warnSpy).not.toHaveBeenCalled();
    });

    it('should do nothing when already at the pin limit', () => {
      const pinAllFetch = stubFetch({ rows: rows('id2'), totalElements: 1 });
      connectWithMatchingRows(pinAllFetch);
      service.setPinLimit(1);
      pinnedRows('id1');

      service.pinAll();

      expect(pinAllFetch).not.toHaveBeenCalled();
      expect(service.pinnedItems()).toEqual(['id1']);
    });

    it('should do nothing when no rows match the query', () => {
      const pinAllFetch = stubFetch({ rows: [], totalElements: 0 });
      connectService(mockComparisonToolDataConfig, { pinAllFetch });
      landUnpinned({ totalCount: 0 });

      service.pinAll();

      expect(pinAllFetch).not.toHaveBeenCalled();
    });

    it('should do nothing while table data is loading', () => {
      const pinAllFetch = stubFetch({ rows: rows('id1'), totalElements: 1 });
      connectWithMatchingRows(pinAllFetch);
      service.fetchUnpinned(new Subject<never>());
      expect(service.canPinAll()).toBe(true);

      service.pinAll();

      expect(pinAllFetch).not.toHaveBeenCalled();
    });

    it('should report pinning all only while the fetch is in flight', () => {
      const response$ = new Subject<{ rows: Row[]; totalElements: number }>();
      const pinAllFetch = jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(
        () => response$,
      );
      connectWithMatchingRows(pinAllFetch);
      expect(service.isPinningAll()).toBe(false);

      service.pinAll();
      expect(service.isPinningAll()).toBe(true);

      response$.next({ rows: rows('id1'), totalElements: 1 });
      response$.complete();
      expect(service.isPinningAll()).toBe(false);
    });

    it('should clear the loading state when the fetch fails', () => {
      const pinAllFetch = jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(() =>
        throwError(() => new Error('boom')),
      );
      connectWithMatchingRows(pinAllFetch);

      service.pinAll();

      expect(pinAllFetch).toHaveBeenCalled();
      expect(service.isLoadingTableData()).toBe(false);
      expect(service.isPinningAll()).toBe(false);
      expect(service.pinnedItems()).toEqual([]);
    });

    it('should clear the loading state when the fetch completes without emitting', () => {
      const pinAllFetch = jest.fn<ReturnType<PinAllFetch<Row>>, Parameters<PinAllFetch<Row>>>(
        () => EMPTY,
      );
      connectWithMatchingRows(pinAllFetch);

      service.pinAll();

      expect(pinAllFetch).toHaveBeenCalled();
      expect(service.isLoadingTableData()).toBe(false);
    });
  });

  describe('URL synchronization', () => {
    // The URL is first written once a pinned fetch lands, as the CT components' initial one does.
    const flushInitialUrlSync = () => {
      service.fetchPinned(of({ data: [], totalCount: 0 }));
      tick();
    };

    const getLastNavigateCall = () => (mockRouter.navigate as jest.Mock).mock.calls.at(-1);

    describe('selected row sync', () => {
      const enableRowSelection = () =>
        service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });

      const showResults = (ids: string[], selectedRowLookup?: SelectedRowLookup) => {
        service.fetchUnpinned(
          of({ data: ids.map((id) => ({ _id: id })), totalCount: ids.length, selectedRowLookup }),
        );
        tick();
      };

      const lastSelectedParam = () =>
        getLastNavigateCall()?.[1]?.queryParams?.[SELECTED_ROW_QUERY_PARAM_KEY];

      it('should write the automatically selected first row to the URL', fakeAsync(() => {
        connectService();
        enableRowSelection();
        flushInitialUrlSync();

        showResults(['row-1', 'row-2']);

        expect(lastSelectedParam()).toEqual('row-1');
      }));

      it('should write a clicked row to the URL', fakeAsync(() => {
        connectService();
        enableRowSelection();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2']);

        service.selectRow('row-2');
        tick();

        expect(lastSelectedParam()).toEqual('row-2');
      }));

      it('should write a row clicked while the URL echoes the previous click', fakeAsync(() => {
        connectService();
        enableRowSelection();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2', 'row-3']);
        service.selectRow('row-2');
        tick();
        const echoedParams = deserializeComparisonToolUrlParams(
          getLastNavigateCall()?.[1]?.queryParams ?? {},
        );

        service.selectRow('row-3');
        paramsSubject.next(echoedParams);
        tick();

        expect(lastSelectedParam()).toEqual('row-3');
      }));

      it('should write a sort changed while the URL echoes the previous click', fakeAsync(() => {
        connectService();
        enableRowSelection();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2']);
        service.selectRow('row-2');
        tick();
        const echoedParams = deserializeComparisonToolUrlParams(
          getLastNavigateCall()?.[1]?.queryParams ?? {},
        );

        service.setSort([{ field: 'name', order: -1 }]);
        paramsSubject.next(echoedParams);
        tick();

        const queryParams = getLastNavigateCall()?.[1]?.queryParams;
        expect(queryParams?.sortFields).toEqual('name');
        expect(queryParams?.sortOrders).toEqual('-1');
      }));

      it.each([
        ['a header link', true],
        ['a plain navigation', false],
      ])(
        'should keep the selected row and write it to the URL when coming back to the CT through %s',
        (_, keepState) =>
          fakeAsync(() => {
            connectService();
            enableRowSelection();
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);
            service.selectRow('row-2');
            tick();

            service.disconnect();
            (mockActivatedRoute.snapshot as { queryParams: Record<string, string> }).queryParams =
              {};
            if (keepState) {
              currentNavigation.set(keepStateNavigation);
            }
            (mockRouter.navigate as jest.Mock).mockClear();
            connectService();
            tick();

            expect(service.selectedRowId()).toBe('row-2');
            expect(lastSelectedParam()).toEqual('row-2');
          })(),
      );

      it('should keep the selected row selected when Pin All pins it', fakeAsync(() => {
        const pinAllFetch: PinAllFetch<Row> = () =>
          of({ rows: [row('row-1'), row('row-2')], totalElements: 2 });
        connectService(mockComparisonToolDataConfig, { pinAllFetch });
        enableRowSelection();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2', 'row-3']);
        service.selectRow('row-2');
        tick();

        service.pinAll();
        tick();
        showResults(['row-3'], { rowId: 'row-2', inResults: false });

        expect(service.isPinned('row-2')).toBe(true);
        expect(service.selectedRowId()).toBe('row-2');
        expect(service.selectedRow()).toEqual(row('row-2'));
        expect(lastSelectedParam()).toEqual('row-2');
      }));

      it('should remove selected from the URL when nothing is selected', fakeAsync(() => {
        connectService();
        enableRowSelection();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2']);
        service.selectRow('row-2');
        tick();

        showResults([], { rowId: 'row-2', inResults: false });

        expect(service.selectedRowId()).toBeNull();
        expect(lastSelectedParam()).toBeNull();
      }));

      it('should never write a selected row when row selection is off', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();
        showResults(['row-1', 'row-2']);
        service.pinItem(row('row-1'));
        service.fetchPinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
        tick();

        const navigateCalls = (mockRouter.navigate as jest.Mock).mock.calls;
        expect(navigateCalls.length).toBeGreaterThan(0);
        for (const [, navigationExtras] of navigateCalls) {
          expect(navigationExtras.queryParams[SELECTED_ROW_QUERY_PARAM_KEY] ?? null).toBeNull();
        }
      }));

      describe('restored from the URL', () => {
        const connectWithUrl = (initialParams: ComparisonToolUrlParams) => {
          injectService();
          enableRowSelection();
          connectService(mockComparisonToolDataConfig, { initialParams });
        };

        it("should write back only the first of the URL's selected rows", fakeAsync(() => {
          (mockActivatedRoute.snapshot as { queryParams: Record<string, string> }).queryParams = {
            [SELECTED_ROW_QUERY_PARAM_KEY]: 'row-2,row-3',
          };
          connectWithUrl({ selectedRowId: 'row-2' });
          flushInitialUrlSync();
          showResults(['row-1', 'row-2', 'row-3']);

          expect(service.selectedRowId()).toBe('row-2');
          expect(lastSelectedParam()).toBe('row-2');
        }));

        it("should select the URL's row on load, without selecting the first row first", fakeAsync(() => {
          connectWithUrl({ selectedRowId: 'row-2' });
          expect(service.selectedRowId()).toBe('row-2');

          showResults(['row-1', 'row-2'], { rowId: 'row-2', inResults: true });

          expect(service.selectedRowId()).toBe('row-2');
        }));

        it("should keep the URL's row selected when it is on another page", fakeAsync(() => {
          connectWithUrl({ selectedRowId: 'row-30' });

          showResults(['row-1', 'row-2'], { rowId: 'row-30', inResults: true });

          expect(service.selectedRowId()).toBe('row-30');
        }));

        it("should select the first result when the URL's row is no longer in the results", fakeAsync(() => {
          connectWithUrl({ selectedRowId: 'row-30' });
          flushInitialUrlSync();

          showResults(['row-1', 'row-2'], { rowId: 'row-30', inResults: false });

          expect(service.selectedRowId()).toBe('row-1');
          expect(lastSelectedParam()).toEqual('row-1');
        }));

        it("should not report the URL's pinned row missing before the pinned rows land", fakeAsync(() => {
          const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
          connectWithUrl({ pinnedItems: ['row-2'], selectedRowId: 'row-2' });
          // Before the table's first fetches start
          tick();
          const pinnedRows$ = new Subject<ComparisonToolFetchResult<Row>>();
          service.fetchPinned(pinnedRows$);
          showResults(['row-1']);

          pinnedRows$.next({ data: [{ _id: 'row-2' }], totalCount: 1 });
          pinnedRows$.complete();
          tick();

          expect(service.selectedRow()).toEqual({ _id: 'row-2' });
          expect(loggerErrorSpy).not.toHaveBeenCalledWith(
            SELECTED_ROW_NOT_FOUND_MESSAGE,
            expect.anything(),
          );
        }));

        it("should keep the URL's row selected when the URL also pins it", fakeAsync(() => {
          connectWithUrl({ pinnedItems: ['row-2'], selectedRowId: 'row-2' });
          service.fetchPinned(of({ data: [{ _id: 'row-2' }], totalCount: 1 }));
          tick();

          showResults(['row-1']);

          expect(service.selectedRowId()).toBe('row-2');
        }));

        it('should select the row an external URL change names', fakeAsync(() => {
          connectWithUrl({});
          showResults(['row-1', 'row-2', 'row-3']);

          paramsSubject.next({ selectedRowId: 'row-3' });
          tick();

          expect(service.selectedRowId()).toBe('row-3');
        }));

        it('should select the first result when an external URL change removes selected', fakeAsync(() => {
          connectWithUrl({ selectedRowId: 'row-2' });
          flushInitialUrlSync();
          showResults(['row-1', 'row-2'], { rowId: 'row-2', inResults: true });

          paramsSubject.next({});
          tick();

          expect(service.selectedRowId()).toBe('row-1');
        }));

        it('should not reapply a selection the tool wrote to the URL itself', fakeAsync(() => {
          connectWithUrl({});
          flushInitialUrlSync();
          showResults(['row-1', 'row-2', 'row-3']);
          service.selectRow('row-2');
          tick();
          const writtenUrl = deserializeComparisonToolUrlParams(
            getLastNavigateCall()?.[1]?.queryParams ?? {},
          );
          service.selectRow('row-3');

          // The URL the tool wrote for row-2 arrives after row-3 was clicked
          paramsSubject.next(writtenUrl);
          tick();

          expect(service.selectedRowId()).toBe('row-3');
        }));

        describe('fetched by id', () => {
          const connectWithFetch = (
            initialParams: ComparisonToolUrlParams,
            selectedRowFetch: SelectedRowFetch<Row>,
          ) => {
            injectService();
            enableRowSelection();
            connectService(mockComparisonToolDataConfig, { initialParams, selectedRowFetch });
          };

          it("should show the fetched row when the URL's row is on another page", fakeAsync(() => {
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, () => of(row('row-30')));

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-30');
            expect(service.selectedRow()).toEqual(row('row-30'));
            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
          }));

          it("should select the fetched row under its own id when the URL's id differs in case", fakeAsync(() => {
            connectWithFetch({ selectedRowId: 'row-30~astro' }, () => of(row('row-30~Astro')));
            flushInitialUrlSync();

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-30~Astro');
            expect(service.selectedRow()).toEqual(row('row-30~Astro'));
            expect(lastSelectedParam()).toBe('row-30~Astro');
          }));

          it("should fetch the URL's pinned row once the pin limit trims it", fakeAsync(() => {
            const selectedRowFetch = jest.fn(() => of(row('row-3')));
            connectWithFetch(
              { pinnedItems: ['row-2', 'row-3'], selectedRowId: 'row-3' },
              selectedRowFetch,
            );
            service.setPinLimit(1);
            service.fetchPinned(of({ data: rows('row-2', 'row-3'), totalCount: 2 }));
            tick();

            showResults(['row-1'], { rowId: 'row-3', inResults: true });

            expect(selectedRowFetch).toHaveBeenCalledWith(expect.anything(), 'row-3');
            expect(service.selectedRow()).toEqual(row('row-3'));
          }));

          it('should fetch the selected row, without reporting it missing, when the pin limit trims its pin after the results land', fakeAsync(() => {
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            const selectedRowFetch = jest.fn(() => of(row('row-3')));
            connectWithFetch(
              { pinnedItems: ['row-2', 'row-3'], selectedRowId: 'row-3' },
              selectedRowFetch,
            );
            service.setPinLimit(1);
            const pinnedRows$ = new Subject<ComparisonToolFetchResult<Row>>();
            service.fetchPinned(pinnedRows$);
            showResults(['row-1']);

            pinnedRows$.next({ data: rows('row-2', 'row-3'), totalCount: 2 });
            pinnedRows$.complete();
            tick();

            expect(selectedRowFetch).toHaveBeenCalledWith(expect.anything(), 'row-3');
            expect(service.selectedRow()).toEqual(row('row-3'));
            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
          }));

          it("should select the pinned row under its own id when the URL's pin and selection differ in case", fakeAsync(() => {
            connectWithFetch({ pinnedItems: ['row-3~ASTRO'], selectedRowId: 'row-3~ASTRO' }, () =>
              of(row('row-3~astro')),
            );
            service.fetchPinned(of({ data: rows('row-3~astro'), totalCount: 1 }));
            tick();

            showResults(['row-1']);

            expect(service.selectedRowId()).toBe('row-3~astro');
            expect(service.selectedRow()).toEqual(row('row-3~astro'));
          }));

          it('should not fetch a selected row that is in the loaded results', fakeAsync(() => {
            const selectedRowFetch = jest.fn(() => of(row('row-2')));
            connectWithFetch({}, selectedRowFetch);
            showResults(['row-1', 'row-2']);
            service.selectRow('row-2');

            showResults(['row-1', 'row-2'], { rowId: 'row-2', inResults: true });

            expect(selectedRowFetch).not.toHaveBeenCalled();
          }));

          it('should warn and select the first result when the fetch finds no row', fakeAsync(() => {
            const loggerWarnSpy = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, () => of(undefined));

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-1');
            expect(loggerWarnSpy).toHaveBeenCalledWith(UNMATCHED_URL_SELECTED_ROW_MESSAGE, {
              selectedRowId: 'row-30',
            });
          }));

          it('should select the first result when the fetch completes without a row', fakeAsync(() => {
            jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, () => EMPTY);

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-1');
          }));

          // A lookup that never answers, and records when it's cancelled
          const hangingLookup = () => {
            const state = { isCancelled: false };
            const fetch = jest.fn<Observable<Row>, Parameters<SelectedRowFetch<Row>>>(
              () =>
                new Observable<Row>(() => () => {
                  state.isCancelled = true;
                }),
            );
            return { fetch, state };
          };

          const sortBy = (order: 1 | -1) => {
            service.setSort([{ field: 'name', order }]);
            tick();
          };

          it("should stop looking up the URL's row once another row is clicked", fakeAsync(() => {
            const lookup = hangingLookup();
            connectWithFetch({ selectedRowId: 'row-30' }, lookup.fetch);
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);

            service.selectRow('row-2');
            tick();
            sortBy(-1);
            sortBy(1);

            expect(lookup.state.isCancelled).toBe(true);
            expect(lookup.fetch).toHaveBeenCalledTimes(1);
          }));

          it("should stop looking up the URL's row once a URL change drops the selection", fakeAsync(() => {
            const lookup = hangingLookup();
            connectWithFetch({ selectedRowId: 'row-30' }, lookup.fetch);
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);

            paramsSubject.next({});
            tick();
            sortBy(-1);

            expect(lookup.state.isCancelled).toBe(true);
            expect(lookup.fetch).toHaveBeenCalledTimes(1);
          }));

          it('should stop looking up a row once Pin All pins it, without reporting it missing', fakeAsync(() => {
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            const lookup = hangingLookup();
            injectService();
            enableRowSelection();
            connectService(mockComparisonToolDataConfig, {
              initialParams: { selectedRowId: 'row-30' },
              selectedRowFetch: lookup.fetch,
              pinAllFetch: () => of({ rows: rows('row-1', 'row-30'), totalElements: 2 }),
            });
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);

            service.pinAll();
            tick();
            service.fetchPinned(of({ data: rows('row-1', 'row-30'), totalCount: 2 }));
            tick();
            sortBy(-1);

            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
            expect(lookup.state.isCancelled).toBe(true);
            expect(lookup.fetch).toHaveBeenCalledTimes(1);
            expect(service.selectedRow()).toEqual(row('row-30'));
          }));

          it('should not look the row up again once its pinned row loads and it is unpinned', fakeAsync(() => {
            const lookup = hangingLookup();
            injectService();
            enableRowSelection();
            connectService(mockComparisonToolDataConfig, {
              initialParams: { selectedRowId: 'row-30' },
              selectedRowFetch: lookup.fetch,
              pinAllFetch: () => of({ rows: rows('row-1', 'row-30'), totalElements: 2 }),
            });
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);
            service.pinAll();
            tick();
            service.fetchPinned(of({ data: rows('row-1', 'row-30'), totalCount: 2 }));
            tick();

            service.unpinItem('row-30');
            tick();

            expect(lookup.fetch).toHaveBeenCalledTimes(1);
            expect(service.selectedRowIdForUnpinnedFetch()).toBe('row-30');
          }));

          it('should not report a pinned row missing when the pinned fetch fails', fakeAsync(() => {
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            connectWithFetch({ pinnedItems: ['row-2'], selectedRowId: 'row-2' }, jest.fn());
            tick();

            service.fetchPinned(failedRequest());
            showResults(['row-1', 'row-3']);

            expect(service.pinnedFetchFailed()).toBe(true);
            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
          }));

          it('should not show the row fetched earlier once the URL selects it again', fakeAsync(() => {
            const lookups = [of(row('row-30')), new Subject<Row>()];
            connectWithFetch({ selectedRowId: 'row-30' }, () => lookups.shift() ?? EMPTY);
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);
            expect(service.selectedRow()).toEqual(row('row-30'));

            service.selectRow('row-1');
            tick();
            paramsSubject.next({ selectedRowId: 'row-30' });
            tick();

            expect(service.selectedRowId()).toBe('row-30');
            expect(service.selectedRow()).toBeUndefined();
          }));

          it('should keep looking up rows after a fetch throws', fakeAsync(() => {
            jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            const selectedRowFetch = jest
              .fn()
              .mockImplementationOnce(() => {
                throw requestError;
              })
              .mockReturnValue(of(row('row-40')));
            connectWithFetch({ selectedRowId: 'row-30' }, selectedRowFetch);
            tick();

            paramsSubject.next({ selectedRowId: 'row-40' });
            tick();

            expect(selectedRowFetch).toHaveBeenCalledTimes(2);
            expect(service.selectedRow()).toEqual(row('row-40'));
          }));

          it('should keep the row selected and warn when the fetch fails', fakeAsync(() => {
            const loggerWarnSpy = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, failedRequest);
            flushInitialUrlSync();

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-30');
            expect(lastSelectedParam()).toBe('row-30');
            expect(loggerWarnSpy).toHaveBeenCalledWith(
              formatHttpErrorReportMessage(SELECTED_ROW_FETCH_ERROR_MESSAGE, requestError),
              expect.anything(),
              requestError,
            );
          }));

          it('should not report the row missing after its fetch fails', fakeAsync(() => {
            jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, failedRequest);
            flushInitialUrlSync();
            showResults(['row-1', 'row-2']);

            sortBy(-1);
            showResults(['row-2', 'row-1']);
            showResults(['row-3'], { rowId: 'row-30', inResults: false });

            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
            expect(service.selectedRowId()).toBe('row-3');
          }));

          it('should not report a trimmed pin missing after its fetch fails', fakeAsync(() => {
            jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            connectWithFetch(
              { pinnedItems: ['row-2', 'row-3'], selectedRowId: 'row-3' },
              failedRequest,
            );
            service.setPinLimit(1);
            const pinnedRows$ = new Subject<ComparisonToolFetchResult<Row>>();
            service.fetchPinned(pinnedRows$);
            showResults(['row-1']);

            pinnedRows$.next({ data: rows('row-2', 'row-3'), totalCount: 2 });
            pinnedRows$.complete();
            tick();

            expect(service.selectedRowId()).toBe('row-3');
            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
          }));

          it('should look the row up again once the results say it is there after a failed fetch', fakeAsync(() => {
            jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            const { source$ } = failsOnce(() => of(row('row-30')));
            connectWithFetch({ selectedRowId: 'row-30' }, () => source$);
            showResults(['row-1', 'row-2']);

            showResults(['row-1', 'row-2'], { rowId: 'row-30', inResults: true });

            expect(service.selectedRow()).toEqual(row('row-30'));
          }));

          it('should select the first result when the fetch fails with a bad request', fakeAsync(() => {
            const loggerWarnSpy = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
            connectWithFetch({ selectedRowId: 'not~a~row' }, () =>
              throwError(() => badRequestError),
            );

            showResults(['row-1', 'row-2']);

            expect(service.selectedRowId()).toBe('row-1');
            expect(loggerWarnSpy).not.toHaveBeenCalledWith(
              UNMATCHED_URL_SELECTED_ROW_MESSAGE,
              expect.anything(),
            );
          }));

          it('should leave the row out of the results request until the fetch answers', fakeAsync(() => {
            const fetchedRow$ = new Subject<Row | undefined>();
            connectWithFetch({ selectedRowId: 'row-30' }, () => fetchedRow$);
            tick();

            expect(service.selectedRowIdForUnpinnedFetch()).toBeNull();

            fetchedRow$.next(row('row-30'));

            expect(service.selectedRowIdForUnpinnedFetch()).toBe('row-30');
          }));

          it('should not report the row missing while the fetch is pending', fakeAsync(() => {
            const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
            connectWithFetch({ selectedRowId: 'row-30' }, () => new Subject<Row | undefined>());

            showResults(['row-1', 'row-2']);

            expect(loggerErrorSpy).not.toHaveBeenCalledWith(
              SELECTED_ROW_NOT_FOUND_MESSAGE,
              expect.anything(),
            );
          }));

          it('should not fetch a row the URL also pins', fakeAsync(() => {
            const selectedRowFetch = jest.fn(() => of(row('row-2')));
            connectWithFetch({ pinnedItems: ['row-2'], selectedRowId: 'row-2' }, selectedRowFetch);
            tick();

            expect(selectedRowFetch).not.toHaveBeenCalled();
            expect(service.selectedRowId()).toBe('row-2');
          }));

          it('should select the first of the new results when the lookup misses before they land', fakeAsync(() => {
            connectWithFetch({}, () => of(undefined));
            showResults(['old-1', 'old-2']);
            const newResults$ = new Subject<ComparisonToolFetchResult<Row>>();
            service.fetchUnpinned(newResults$);

            paramsSubject.next({ selectedRowId: 'row-30' });
            tick();
            newResults$.next({ data: rows('new-1', 'new-2'), totalCount: 2 });
            newResults$.complete();
            tick();

            expect(service.selectedRowId()).toBe('new-1');
          }));

          // A lookup that records whether it was cancelled, the way an HTTP request is aborted
          const trackedLookup = () => {
            const lookups: { id: string; query: ComparisonToolQuery; cancelled: boolean }[] = [];
            const fetch: SelectedRowFetch<Row> = (query, id) =>
              new Observable<Row | undefined>(() => {
                const lookup = { id, query, cancelled: false };
                lookups.push(lookup);
                return () => (lookup.cancelled = true);
              });
            return { fetch, lookups };
          };

          it('should cancel a lookup that a newer one supersedes', fakeAsync(() => {
            const { fetch, lookups } = trackedLookup();
            connectWithFetch({ selectedRowId: 'row-30' }, fetch);
            tick();

            paramsSubject.next({ selectedRowId: 'row-31' });
            tick();

            expect(lookups.map(({ id, cancelled }) => ({ id, cancelled }))).toEqual([
              { id: 'row-30', cancelled: true },
              { id: 'row-31', cancelled: false },
            ]);
          }));

          it('should look the row up again under the new filters when they change while pending', fakeAsync(() => {
            const { fetch, lookups } = trackedLookup();
            connectWithFetch({ selectedRowId: 'row-30' }, fetch);
            tick();
            const [filter] = service.filters();
            const newFilters = [
              {
                ...filter,
                options: filter.options.map((option, i) => ({ ...option, selected: i === 0 })),
              },
            ];

            service.updateQuery({ filters: newFilters });
            tick();

            expect(lookups).toHaveLength(2);
            expect(lookups[0].cancelled).toBe(true);
            expect(lookups[1].query.filters).toEqual(newFilters);
          }));

          it('should keep the pending lookup when only the sort or page changes', fakeAsync(() => {
            const { fetch, lookups } = trackedLookup();
            connectWithFetch({ selectedRowId: 'row-30' }, fetch);
            tick();

            service.setSort([{ field: 'name', order: -1 }]);
            tick();
            service.updateQuery({ pageNumber: 1 });
            tick();

            expect(lookups).toHaveLength(1);
            expect(lookups[0].cancelled).toBe(false);
          }));

          it('should not look the row up again once the lookup has answered', fakeAsync(() => {
            const selectedRowFetch = jest.fn(() => of(row('row-30')));
            connectWithFetch({ selectedRowId: 'row-30' }, selectedRowFetch);
            tick();

            service.setSort([{ field: 'name', order: -1 }]);
            tick();

            expect(selectedRowFetch).toHaveBeenCalledTimes(1);
          }));

          it('should ignore an answer about a row that is no longer selected', fakeAsync(() => {
            const fetchedRow$ = new Subject<Row | undefined>();
            connectWithFetch({ selectedRowId: 'row-30' }, () => fetchedRow$);
            showResults(['row-1', 'row-2']);
            service.selectRow('row-2');

            fetchedRow$.next(undefined);
            tick();

            expect(service.selectedRowId()).toBe('row-2');
          }));
        });

        it('should ignore selected when row selection is off', fakeAsync(() => {
          injectService();
          connectService(mockComparisonToolDataConfig, {
            initialParams: { selectedRowId: 'row-2' },
          });

          showResults(['row-1', 'row-2']);

          expect(service.selectedRowId()).toBeNull();
        }));

        it('should remove selected from the URL when row selection is off', fakeAsync(() => {
          injectService();
          connectService(mockComparisonToolDataConfig, {
            initialParams: { selectedRowId: 'row-2' },
          });
          Object.assign(mockActivatedRoute.snapshot?.queryParams ?? {}, {
            [SELECTED_ROW_QUERY_PARAM_KEY]: 'row-2',
          });

          flushInitialUrlSync();

          expect(lastSelectedParam()).toBeNull();
        }));
      });
    });

    describe('pinned items sync', () => {
      it('should sync pinned items to URL', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }], totalCount: 1 }));
        tick();

        expect(mockRouter.navigate).toHaveBeenCalledWith(
          [],
          expect.objectContaining({
            queryParams: expect.objectContaining({
              pinned: 'id1',
            }),
          }),
        );
      }));

      it('should sync multiple pinned items', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.pinItem(row('id3'));
        service.fetchPinned(of({ data: [{ _id: 'id3' }], totalCount: 1 }));
        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id3' }, { _id: 'id1' }], totalCount: 2 }));
        service.pinItem(row('id2'));
        service.fetchPinned(
          of({ data: [{ _id: 'id3' }, { _id: 'id1' }, { _id: 'id2' }], totalCount: 3 }),
        );
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.pinned).toEqual('id3,id1,id2');
      }));

      it('should restore pinned items from URL', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        paramsSubject.next({ pinnedItems: ['id1', 'id2'] });
        tick();

        expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      }));

      it('should sync when unpinning items', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }], totalCount: 1 }));
        service.pinItem(row('id2'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }, { _id: 'id2' }], totalCount: 2 }));
        service.unpinItem('id1');
        service.fetchPinned(of({ data: [{ _id: 'id2' }], totalCount: 1 }));
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.pinned).toEqual('id2');
      }));

      it('should sync when pinning list of items', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.setPinnedItems(['id1', 'id2', 'id3']);
        service.fetchPinned(
          of({ data: [{ _id: 'id1' }, { _id: 'id2' }, { _id: 'id3' }], totalCount: 3 }),
        );
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.pinned).toEqual('id1,id2,id3');
      }));

      it('should sync when resetting pinned items', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }], totalCount: 1 }));
        tick();
        expect(getLastNavigateCall()?.[1]?.queryParams?.pinned).toEqual('id1');

        service.resetPinnedItems();
        service.fetchPinned(of({ data: [], totalCount: 0 }));
        tick();

        expect(getLastNavigateCall()?.[1]?.queryParams?.pinned).toBeNull();
      }));
    });

    describe('categories sync', () => {
      const mockConfigsWithDropdowns: ComparisonToolConfig[] = [
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 1'],
        },
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 2'],
        },
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category B', 'Option 1'],
        },
      ];

      it('should sync dropdown selection to URL as categories', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, { selection: ['Category A', 'Option 1'] });
        flushInitialUrlSync();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.categories).toEqual('Category%20A,Option%201');
      }));

      it('should restore categories from URL on initialization', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, {
          initialParams: { categories: ['Category B', 'Option 1'] },
        });
        flushInitialUrlSync();

        expect(service.dropdownSelection()).toEqual(['Category B', 'Option 1']);
      }));

      it('should sync when changing dropdown selection', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, { selection: ['Category A', 'Option 1'] });
        flushInitialUrlSync();

        service.setDropdownSelection(['Category A', 'Option 2']);
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.categories).toEqual('Category%20A,Option%202');
      }));

      it('should handle categories with special characters', fakeAsync(() => {
        const configsWithSpecialChars: ComparisonToolConfig[] = [
          {
            ...mockComparisonToolDataConfig[0],
            dropdowns: ['Category A', 'Option 1, with comma'],
          },
          {
            ...mockComparisonToolDataConfig[0],
            dropdowns: ['Category B', 'Option 2+plus'],
          },
        ];

        connectService(configsWithSpecialChars, {
          selection: ['Category A', 'Option 1, with comma'],
        });
        flushInitialUrlSync();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.categories).toContain('Option%201%2C%20with%20comma');
      }));

      it('should prioritize URL categories over initialSelection', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, {
          selection: ['Category A', 'Option 1'],
          initialParams: { categories: ['Category B', 'Option 1'] },
        });
        flushInitialUrlSync();

        expect(service.dropdownSelection()).toEqual(['Category B', 'Option 1']);
      }));

      it('should use initialSelection when no URL categories present', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, {
          selection: ['Category A', 'Option 2'],
        });
        flushInitialUrlSync();

        expect(service.dropdownSelection()).toEqual(['Category A', 'Option 2']);
      }));

      it('should fall back to default when categories are invalid', fakeAsync(() => {
        jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
        connectService(mockConfigsWithDropdowns, {
          initialParams: { categories: ['Invalid', 'Category'] },
        });
        flushInitialUrlSync();

        expect(service.dropdownSelection()).toEqual(['Category A', 'Option 1']);
      }));

      describe('warning for URL categories that match no config', () => {
        const UNMATCHED_URL_CATEGORIES = ['Category C', 'Option 1']; // no config has 'Category C'
        const MATCHING_URL_CATEGORIES = ['Category B', 'Option 1'];
        const DEFAULT_DROPDOWN_SELECTION = ['Category A', 'Option 1']; // the first config
        let warn: jest.SpyInstance;

        beforeEach(() => {
          warn = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
        });

        it('should warn once with the default selection used instead when the page loads with URL categories that match no config', fakeAsync(() => {
          connectService(mockConfigsWithDropdowns, {
            initialParams: { categories: UNMATCHED_URL_CATEGORIES },
          });
          flushInitialUrlSync();

          expect(warn).toHaveBeenCalledTimes(1);
          expect(warn).toHaveBeenCalledWith(UNMATCHED_URL_CATEGORIES_MESSAGE, {
            urlCategories: UNMATCHED_URL_CATEGORIES,
            fallbackSelection: DEFAULT_DROPDOWN_SELECTION,
          });
        }));

        it('should warn when the URL categories change to ones that match no config', fakeAsync(() => {
          connectService(mockConfigsWithDropdowns);
          flushInitialUrlSync();

          paramsSubject.next({ categories: UNMATCHED_URL_CATEGORIES });
          tick();

          expect(warn).toHaveBeenCalledWith(
            UNMATCHED_URL_CATEGORIES_MESSAGE,
            expect.objectContaining({ urlCategories: UNMATCHED_URL_CATEGORIES }),
          );
        }));

        it('should not warn when the URL categories match a config', fakeAsync(() => {
          connectService(mockConfigsWithDropdowns, {
            initialParams: { categories: MATCHING_URL_CATEGORIES },
          });
          flushInitialUrlSync();

          expect(warn).not.toHaveBeenCalled();
        }));

        it('should select the matching config without warning when the URL has only its first category', fakeAsync(() => {
          const FIRST_CATEGORY_ONLY = ['Category B'];
          const EXPECTED_SELECTION = ['Category B', 'Option 1']; // the only 'Category B' config

          connectService(mockConfigsWithDropdowns, {
            initialParams: { categories: FIRST_CATEGORY_ONLY },
          });
          flushInitialUrlSync();

          expect(service.dropdownSelection()).toEqual(EXPECTED_SELECTION);
          expect(warn).not.toHaveBeenCalled();
        }));

        it('should not warn when the app, rather than the URL, sets categories that match no config', fakeAsync(() => {
          connectService(mockConfigsWithDropdowns);
          flushInitialUrlSync();

          service.setDropdownSelection(UNMATCHED_URL_CATEGORIES);
          tick();

          // Only URL categories can come from outside the app, so only those are reported.
          expect(warn).not.toHaveBeenCalled();
        }));
      });

      describe('reserved filter key warning', () => {
        let warn: jest.SpyInstance;

        beforeEach(() => {
          warn = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
        });

        it('should warn when a filter uses a query param key the comparison tool already uses for other state', fakeAsync(() => {
          const RESERVED_QUERY_PARAM_KEY = 'pinned'; // the URL param that holds pinned items
          const [config] = mockComparisonToolDataConfig;
          const [filter, ...otherFilters] = config.filters;

          connectService([
            {
              ...config,
              filters: [{ ...filter, query_param_key: RESERVED_QUERY_PARAM_KEY }, ...otherFilters],
            },
          ]);
          flushInitialUrlSync();

          expect(warn).toHaveBeenCalledWith(RESERVED_FILTER_KEY_MESSAGE, {
            queryParamKey: RESERVED_QUERY_PARAM_KEY,
          });
        }));

        it('should not warn when no filter uses a query param key the comparison tool already uses', fakeAsync(() => {
          connectService(mockComparisonToolDataConfig);
          flushInitialUrlSync();

          expect(warn).not.toHaveBeenCalledWith(RESERVED_FILTER_KEY_MESSAGE, expect.anything());
        }));
      });

      describe('re-entering an initialized comparison tool', () => {
        const CACHED_SELECTION = ['Category A', 'Option 2'];
        const PINNED_ID = 'id1';

        const reEnterWithQueryParams = (
          queryParams: Record<string, string>,
          { keepState = true }: { keepState?: boolean } = {},
        ) => {
          connectService(mockConfigsWithDropdowns);
          flushInitialUrlSync();
          service.setDropdownSelection(CACHED_SELECTION);
          service.pinItem(row(PINNED_ID));
          service.fetchPinned(of({ data: [row(PINNED_ID)], totalCount: 1 }));
          tick();

          service.disconnect();
          (mockActivatedRoute.snapshot as { queryParams: Record<string, string> }).queryParams =
            queryParams;
          if (keepState) {
            currentNavigation.set(keepStateNavigation);
          }
          connectService(mockConfigsWithDropdowns);
          tick();
        };

        it('should apply URL categories that match a config while keeping cached pins', fakeAsync(() => {
          reEnterWithQueryParams({ categories: 'Category%20B,Option%201' });

          expect(service.dropdownSelection()).toEqual(['Category B', 'Option 1']);
          expect(service.pinnedItems()).toEqual([PINNED_ID]);
          const queryParams = getLastNavigateCall()?.[1]?.queryParams;
          expect(queryParams?.categories).toEqual('Category%20B,Option%201');
          expect(queryParams?.pinned).toEqual(PINNED_ID);
        }));

        it('should resolve URL categories with only the first category to the first matching config', fakeAsync(() => {
          reEnterWithQueryParams({ categories: 'Category%20A' });

          expect(service.dropdownSelection()).toEqual(['Category A', 'Option 1']);
        }));

        it('should restore and sync the cached selection when the URL has no params', fakeAsync(() => {
          reEnterWithQueryParams({});

          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(getLastNavigateCall()?.[1]?.queryParams?.categories).toEqual(
            'Category%20A,Option%202',
          );
        }));

        it('should ignore URL params other than categories', fakeAsync(() => {
          reEnterWithQueryParams({ pinned: 'id9' });

          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(service.pinnedItems()).toEqual([PINNED_ID]);
        }));

        it('should keep the cached selection rather than the default and warn when URL categories match no config', fakeAsync(() => {
          const warn = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();

          reEnterWithQueryParams({ categories: 'Category%20C,Option%201' });

          expect(warn).toHaveBeenCalledWith(UNMATCHED_KEEP_STATE_LINK_CATEGORIES_MESSAGE, {
            linkCategories: ['Category C', 'Option 1'],
            keptSelection: CACHED_SELECTION,
          });
          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(getLastNavigateCall()?.[1]?.queryParams?.categories).toEqual(
            'Category%20A,Option%202',
          );
        }));

        it('should ignore URL categories when the navigation does not keep comparison tool state', fakeAsync(() => {
          reEnterWithQueryParams({ categories: 'Category%20B,Option%201' }, { keepState: false });

          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(service.pinnedItems()).toEqual([PINNED_ID]);
        }));
      });

      describe('following a link to the open comparison tool', () => {
        const CACHED_SELECTION = ['Category A', 'Option 2'];
        const PINNED_IDS = ['id1', 'id2'];
        const FILTER_SELECTIONS = { age: ['4 months'] };

        const selectFilterOptions = (selections: Record<string, string[]>) =>
          service.filters().map((filter) => ({
            ...filter,
            options: filter.options.map((option) => ({
              ...option,
              selected: selections[filter.query_param_key]?.includes(option.label) ?? false,
            })),
          }));

        const setUpPinsAndFilters = () => {
          connectService(mockConfigsWithDropdowns);
          flushInitialUrlSync();
          service.setDropdownSelection(CACHED_SELECTION);
          service.setPinnedItems(PINNED_IDS);
          service.fetchPinned(of({ data: rows(...PINNED_IDS), totalCount: PINNED_IDS.length }));
          service.updateQuery({ filters: selectFilterOptions(FILTER_SELECTIONS) });
          tick();
        };

        // A link replaces the whole query string, so the URL holds only the link's params
        const followLink = (
          queryParams: Record<string, string>,
          { keepState }: { keepState: boolean },
        ) => {
          (mockActivatedRoute.snapshot as { queryParams: Record<string, string> }).queryParams = {
            ...queryParams,
          };
          if (keepState) {
            lastSuccessfulNavigation = keepStateNavigation;
          }
          paramsSubject.next(deserializeComparisonToolUrlParams(queryParams));
          tick();
        };

        const currentUrlParams = () =>
          deserializeComparisonToolUrlParams(mockActivatedRoute.snapshot?.queryParams ?? {});

        it('should apply the link categories and keep pins and filters', fakeAsync(() => {
          setUpPinsAndFilters();

          followLink({ categories: 'Category%20B,Option%201' }, { keepState: true });

          expect(service.dropdownSelection()).toEqual(['Category B', 'Option 1']);
          expect(service.pinnedItems()).toEqual(PINNED_IDS);
          expect(service.selectedFilters()).toEqual(FILTER_SELECTIONS);
          expect(currentUrlParams()).toEqual(
            expect.objectContaining({
              categories: ['Category B', 'Option 1'],
              filterSelections: FILTER_SELECTIONS,
            }),
          );
        }));

        it('should keep pins the new view cannot show', fakeAsync(() => {
          setUpPinsAndFilters();

          followLink({ categories: 'Category%20B,Option%201' }, { keepState: true });
          service.fetchPinned(of({ data: rows(PINNED_IDS[0]), totalCount: 1 }));
          tick();

          expect(service.pinnedItems()).toEqual(PINNED_IDS);
          expect(currentUrlParams().pinnedItems).toEqual([PINNED_IDS[0]]);
        }));

        it('should resolve link categories with only the first category to the first matching config', fakeAsync(() => {
          setUpPinsAndFilters();

          followLink({ categories: 'Category%20A' }, { keepState: true });

          expect(service.dropdownSelection()).toEqual(['Category A', 'Option 1']);
          expect(service.pinnedItems()).toEqual(PINNED_IDS);
        }));

        it('should keep the selection, pins, and filters and rewrite the URL when the link has no params', fakeAsync(() => {
          setUpPinsAndFilters();

          followLink({}, { keepState: true });

          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(service.pinnedItems()).toEqual(PINNED_IDS);
          expect(service.selectedFilters()).toEqual(FILTER_SELECTIONS);
          expect(currentUrlParams()).toEqual({
            categories: CACHED_SELECTION,
            pinnedItems: PINNED_IDS,
            filterSelections: FILTER_SELECTIONS,
          });
        }));

        it('should keep the selection, pins, and filters and warn when the link categories match no config', fakeAsync(() => {
          const warn = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
          setUpPinsAndFilters();

          followLink({ categories: 'Category%20C,Option%201' }, { keepState: true });

          expect(warn).toHaveBeenCalledWith(UNMATCHED_KEEP_STATE_LINK_CATEGORIES_MESSAGE, {
            linkCategories: ['Category C', 'Option 1'],
            keptSelection: CACHED_SELECTION,
          });
          expect(service.dropdownSelection()).toEqual(CACHED_SELECTION);
          expect(service.pinnedItems()).toEqual(PINNED_IDS);
          expect(service.selectedFilters()).toEqual(FILTER_SELECTIONS);
        }));

        it('should apply the URL pins and filters when the navigation does not keep comparison tool state', fakeAsync(() => {
          setUpPinsAndFilters();

          followLink({ categories: 'Category%20B,Option%201' }, { keepState: false });

          expect(service.dropdownSelection()).toEqual(['Category B', 'Option 1']);
          expect(service.pinnedItems()).toEqual([]);
          expect(service.selectedFilters()).toEqual({});
        }));

        it('should apply a later URL change that does not keep comparison tool state', fakeAsync(() => {
          setUpPinsAndFilters();
          followLink({}, { keepState: true });

          followLink({ categories: 'Category%20B,Option%201' }, { keepState: false });

          expect(service.pinnedItems()).toEqual([]);
        }));
      });
    });

    describe('combined pinned items and categories', () => {
      const mockConfigsWithDropdowns: ComparisonToolConfig[] = [
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 1'],
        },
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 2'],
        },
      ];

      it('should sync both categories and pinned items', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, { selection: ['Category A', 'Option 1'] });
        flushInitialUrlSync();

        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }], totalCount: 1 }));
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.categories).toEqual('Category%20A,Option%201');
        expect(lastCall?.[1]?.queryParams?.pinned).toEqual('id1');
      }));

      it('should restore both from URL', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, {
          initialParams: {
            categories: ['Category A', 'Option 2'],
            pinnedItems: ['id1', 'id2'],
          },
        });
        service.fetchPinned(of({ data: rows('id1', 'id2'), totalCount: 2 }));
        tick();

        expect(service.dropdownSelection()).toEqual(['Category A', 'Option 2']);
        expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      }));

      it('should carry over pinned items across dropdown selections', fakeAsync(() => {
        connectService(mockConfigsWithDropdowns, { selection: ['Category A', 'Option 1'] });
        flushInitialUrlSync();

        service.pinItem(row('id1'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }], totalCount: 1 }));
        tick();

        service.setDropdownSelection(['Category A', 'Option 2']);
        tick();
        expect(service.pinnedItems().length).toBe(1);
        expect(service.pinnedItems()).toEqual(['id1']);

        service.pinItem(row('id2'));
        service.fetchPinned(of({ data: [{ _id: 'id1' }, { _id: 'id2' }], totalCount: 2 }));
        tick();

        service.setDropdownSelection(['Category A', 'Option 1']);
        tick();
        expect(service.pinnedItems()).toEqual(['id1', 'id2']);

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.categories).toEqual('Category%20A,Option%201');
        expect(lastCall?.[1]?.queryParams?.pinned).toEqual('id1,id2');
      }));
    });

    describe('sort state sync', () => {
      it('should sync sort state to URL when not using default sort', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.setSort([{ field: 'name', order: 1 }]);
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.sortFields).toEqual('name');
        expect(lastCall?.[1]?.queryParams?.sortOrders).toEqual('1');
      }));

      it('should sync multiple sort fields to URL', fakeAsync(() => {
        connectService();
        flushInitialUrlSync();

        service.setSort([
          { field: 'name', order: 1 },
          { field: 'score', order: -1 },
        ]);
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.sortFields).toEqual('name,score');
        expect(lastCall?.[1]?.queryParams?.sortOrders).toEqual('1,-1');
      }));

      it('should restore sort state from URL on initialization', fakeAsync(() => {
        connectService(mockComparisonToolDataConfig, {
          initialParams: {
            sortFields: ['gene_symbol', 'name'],
            sortOrders: [-1, 1],
          },
        });
        flushInitialUrlSync();

        expect(service.multiSortMeta()).toEqual([
          { field: 'gene_symbol', order: -1 },
          { field: 'name', order: 1 },
        ]);
      }));

      it('should not include default sort in URL', fakeAsync(() => {
        service = injectService();
        service.setViewConfig({
          defaultSort: [
            { field: 'name', order: 1 },
            { field: 'age', order: -1 },
          ],
        });

        paramsSubject = new BehaviorSubject<ComparisonToolUrlParams>({});
        service.connect({
          page: mockComparisonToolDataConfig[0].page,
          config$: of(mockComparisonToolDataConfig),
          queryParams$: paramsSubject.asObservable(),
          pinAllFetch: noMatchingRows,
        });
        flushInitialUrlSync();

        // Default sort should not be in URL - check that sortFields is not included or is null
        const lastCall = getLastNavigateCall();
        const sortFields = lastCall?.[1]?.queryParams?.sortFields;
        // sortFields should either be null or undefined (not included in URL)
        expect(sortFields === null || sortFields === undefined).toBe(true);
      }));

      it('should include non-default sort in URL', fakeAsync(() => {
        service = injectService();
        service.setViewConfig({
          defaultSort: [{ field: 'name', order: 1 }],
        });

        paramsSubject = new BehaviorSubject<ComparisonToolUrlParams>({});
        service.connect({
          page: mockComparisonToolDataConfig[0].page,
          config$: of(mockComparisonToolDataConfig),
          queryParams$: paramsSubject.asObservable(),
          pinAllFetch: noMatchingRows,
        });
        flushInitialUrlSync();

        // Change to a different sort
        service.setSort([{ field: 'score', order: -1 }]);
        tick();

        const lastCall = getLastNavigateCall();
        expect(lastCall?.[1]?.queryParams?.sortFields).toEqual('score');
        expect(lastCall?.[1]?.queryParams?.sortOrders).toEqual('-1');
      }));
    });
  });

  describe('page number reset behavior', () => {
    it('should reset page to 0 when filter changes', () => {
      connectService();

      service.updateQuery({ pageNumber: 5 });
      expect(service.pageNumber()).toBe(5);

      const filters = [
        {
          name: 'Test Filter',
          query_param_key: 'testField',
          options: [
            { label: 'Option 1', selected: true },
            { label: 'Option 2', selected: false },
          ],
        },
      ];
      service.updateQuery({ filters, pageNumber: service.FIRST_PAGE_NUMBER });

      expect(service.pageNumber()).toBe(0);
    });

    it('should reset page to 0 when sort changes', () => {
      connectService();

      service.updateQuery({ pageNumber: 3 });
      expect(service.pageNumber()).toBe(3);

      service.setSort([{ field: 'name', order: 1 }]);

      expect(service.pageNumber()).toBe(0);
    });

    it('should reset page to 0 when search term changes', () => {
      connectService();

      service.updateQuery({ pageNumber: 4 });
      expect(service.pageNumber()).toBe(4);

      service.updateQuery({ searchTerm: 'test search', pageNumber: service.FIRST_PAGE_NUMBER });

      expect(service.pageNumber()).toBe(0);
    });

    it('should reset page to 0 when dropdown selection changes', () => {
      const mockConfigsWithDropdowns: ComparisonToolConfig[] = [
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 1'],
        },
        {
          ...mockComparisonToolDataConfig[0],
          dropdowns: ['Category A', 'Option 2'],
        },
      ];

      connectService(mockConfigsWithDropdowns, { selection: ['Category A', 'Option 1'] });

      expect(service.dropdownSelection()).toEqual(['Category A', 'Option 1']);

      service.updateQuery({ pageNumber: 2 });
      expect(service.pageNumber()).toBe(2);

      service.setDropdownSelection(['Category A', 'Option 2']);

      expect(service.pageNumber()).toBe(0);
      expect(service.dropdownSelection()).toEqual(['Category A', 'Option 2']);
    });

    it('should not reset page when item is pinned', () => {
      connectService();

      service.updateQuery({ pageNumber: 6 });
      expect(service.pageNumber()).toBe(6);

      service.pinItem(row('id1'));

      expect(service.pageNumber()).toBe(6);
    });

    it('should not reset page when item is unpinned', () => {
      connectService();

      service.pinItem(row('id1'));

      service.updateQuery({ pageNumber: 7 });
      expect(service.pageNumber()).toBe(7);

      service.unpinItem('id1');

      expect(service.pageNumber()).toBe(7);
    });

    it('should not reset page when multiple items are pinned at once', () => {
      connectService();

      service.updateQuery({ pageNumber: 3 });
      expect(service.pageNumber()).toBe(3);

      service.setPinnedItems(['id1', 'id2', 'id3']);

      expect(service.pageNumber()).toBe(3);
    });
  });

  describe('heatmap details panel', () => {
    const mockRowData = { _id: 'row-123', gene_symbol: 'APOE', tissue: 'cortex' };
    const mockCellData = { log2_fc: 1.5, adj_p_val: 0.01 };
    const mockEvent = new MouseEvent('click');

    it('should have null panel data initially', () => {
      connectService();
      expect(service.heatmapDetailsPanelData()).toBeNull();
    });

    it('should not show panel when no transform is configured', () => {
      connectService();
      service.showHeatmapDetailsPanel(mockRowData, mockCellData, 'age_4mo', mockEvent);
      expect(service.heatmapDetailsPanelData()).toBeNull();
    });

    it('should show panel with transformed data when transform is configured', () => {
      connectService();
      const mockTransform = jest.fn().mockReturnValue({
        heading: 'Test Heading',
        value: 1.5,
      });
      service.setViewConfig({
        heatmapCircleClickTransformFn: mockTransform,
      });

      service.showHeatmapDetailsPanel(mockRowData, mockCellData, 'age_4mo', mockEvent);

      expect(mockTransform).toHaveBeenCalledWith({
        rowData: mockRowData,
        cellData: mockCellData,
        columnKey: 'age_4mo',
      });
      expect(service.heatmapDetailsPanelData()).toEqual({
        data: { heading: 'Test Heading', value: 1.5 },
        event: mockEvent,
      });
    });

    it('should not select the row', () => {
      connectService();
      service.setViewConfig({
        rowSelectionEnabled: true,
        heatmapCircleClickTransformFn: jest.fn().mockReturnValue({ heading: 'Test' }),
      });

      service.showHeatmapDetailsPanel(mockRowData, mockCellData, 'age_4mo', mockEvent);

      expect(service.selectedRowId()).toBeNull();
    });

    it('should not show panel when transform returns null', () => {
      connectService();
      const mockTransform = jest.fn().mockReturnValue(null);
      service.setViewConfig({
        heatmapCircleClickTransformFn: mockTransform,
      });

      service.showHeatmapDetailsPanel(mockRowData, mockCellData, 'age_4mo', mockEvent);

      expect(mockTransform).toHaveBeenCalled();
      expect(service.heatmapDetailsPanelData()).toBeNull();
    });

    it('should hide panel and clear data', () => {
      connectService();
      const mockTransform = jest.fn().mockReturnValue({ heading: 'Test' });
      service.setViewConfig({
        heatmapCircleClickTransformFn: mockTransform,
      });
      service.showHeatmapDetailsPanel(mockRowData, mockCellData, 'age_4mo', mockEvent);
      expect(service.heatmapDetailsPanelData()).not.toBeNull();

      service.hideHeatmapDetailsPanel();

      expect(service.heatmapDetailsPanelData()).toBeNull();
    });
  });

  describe('filter panel', () => {
    it('should have filter panel closed initially', () => {
      connectService();
      expect(service.isFilterPanelOpen()).toBe(false);
    });

    it('should open filter panel', () => {
      connectService();
      service.openFilterPanel();
      expect(service.isFilterPanelOpen()).toBe(true);
    });

    it('should close filter panel', () => {
      connectService();
      service.openFilterPanel();
      expect(service.isFilterPanelOpen()).toBe(true);

      service.closeFilterPanel();
      expect(service.isFilterPanelOpen()).toBe(false);
    });

    it('should toggle filter panel', () => {
      connectService();
      expect(service.isFilterPanelOpen()).toBe(false);

      service.toggleFilterPanel();
      expect(service.isFilterPanelOpen()).toBe(true);

      service.toggleFilterPanel();
      expect(service.isFilterPanelOpen()).toBe(false);
    });
  });

  describe('row selection', () => {
    it('selectRow() sets selectedRowId', () => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true });
      service.selectRow('row-1');
      expect(service.selectedRowId()).toBe('row-1');
    });

    it('selectRow() is a no-op when same ID is already selected', () => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true });
      service.selectRow('row-1');
      expect(service.selectedRowId()).toBe('row-1');
      service.selectRow('row-1');
      expect(service.selectedRowId()).toBe('row-1');
    });

    it('selectRow() is a no-op when rowSelectionEnabled is false', () => {
      connectService();
      service.selectRow('row-1');
      expect(service.selectedRowId()).toBeNull();
    });

    it('setHoveredRowId() sets hoveredRowId', () => {
      connectService();
      service.setViewConfig({ rowHoverEnabled: true });
      service.setHoveredRowId('row-1');
      expect(service.hoveredRowId()).toBe('row-1');
    });

    it('setHoveredRowId() clears hoveredRowId when null is passed', () => {
      connectService();
      service.setViewConfig({ rowHoverEnabled: true });
      service.setHoveredRowId('row-1');
      service.setHoveredRowId(null);
      expect(service.hoveredRowId()).toBeNull();
    });

    it('setHoveredRowId() is a no-op when rowHoverEnabled is false', () => {
      connectService();
      service.setHoveredRowId('row-1');
      expect(service.hoveredRowId()).toBeNull();
    });

    describe('selectedRow', () => {
      const showUnpinnedRows = (...ids: string[]) => {
        connectService();
        service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
        service.fetchUnpinned(of({ data: rows(...ids), totalCount: ids.length }));
      };

      it('is undefined while nothing is selected', () => {
        showUnpinnedRows();
        expect(service.selectedRow()).toBeUndefined();
      });

      it('is the unpinned row with the selected id', () => {
        showUnpinnedRows('row-1', 'row-2');
        service.selectRow('row-2');
        expect(service.selectedRow()).toEqual(row('row-2'));
      });

      it('is the pinned row with the selected id', () => {
        showUnpinnedRows('row-1');
        service.setPinnedItems(['pinned-1']);
        service.fetchPinned(of({ data: [row('pinned-1')], totalCount: 1 }));
        service.selectRow('pinned-1');
        expect(service.selectedRow()).toEqual(row('pinned-1'));
      });

      it('stays the selected row after a page change moves it off the rows on screen', () => {
        showUnpinnedRows('row-1', 'row-2');
        service.selectRow('row-2');
        expect(service.selectedRow()).toEqual(row('row-2'));
        service.fetchUnpinned(
          of({
            data: [row('row-3')],
            totalCount: 3,
            selectedRowLookup: { rowId: 'row-2', inResults: true },
          }),
        );
        expect(service.selectedRow()).toEqual(row('row-2'));
      });

      it('is undefined once the selection is cleared', () => {
        showUnpinnedRows('row-1', 'row-2');
        service.selectRow('row-2');
        service.fetchUnpinned(
          of({ data: [], totalCount: 0, selectedRowLookup: { rowId: 'row-2', inResults: false } }),
        );
        expect(service.selectedRowId()).toBeNull();
        expect(service.selectedRow()).toBeUndefined();
      });

      it('reports an error when the selected row was never among the loaded rows', () => {
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
        const unloadedRowId = 'row-9';
        showUnpinnedRows('row-1');
        service.selectRow(unloadedRowId);
        TestBed.tick();
        expect(service.selectedRow()).toBeUndefined();
        expect(loggerErrorSpy).toHaveBeenCalledWith(SELECTED_ROW_NOT_FOUND_MESSAGE, {
          data: { selectedRowId: unloadedRowId },
        });
      });

      // Loads the rows again the way a sort or filter does, so the table goes through loading
      const refetchUnpinnedRows = (...ids: string[]) => {
        const results$ = new Subject<ComparisonToolFetchResult<Row>>();
        service.fetchUnpinned(results$);
        TestBed.tick();
        results$.next({ data: rows(...ids), totalCount: ids.length });
        results$.complete();
        TestBed.tick();
      };

      const missingRowReports = (spy: jest.SpyInstance) =>
        spy.mock.calls.filter(([message]) => message === SELECTED_ROW_NOT_FOUND_MESSAGE);

      it('reports a missing row once across fetches', () => {
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
        showUnpinnedRows('row-1');
        service.selectRow('row-9');
        TestBed.tick();

        refetchUnpinnedRows('row-1');
        refetchUnpinnedRows('row-1');

        expect(missingRowReports(loggerErrorSpy)).toHaveLength(1);
      });

      it('reports another missing row', () => {
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
        showUnpinnedRows('row-1');
        service.selectRow('row-9');
        TestBed.tick();

        service.selectRow('row-8');
        TestBed.tick();

        expect(loggerErrorSpy).toHaveBeenCalledWith(SELECTED_ROW_NOT_FOUND_MESSAGE, {
          data: { selectedRowId: 'row-8' },
        });
      });

      it('reports a missing row again once it is selected again after another row', () => {
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
        showUnpinnedRows('row-1');
        service.selectRow('row-9');
        TestBed.tick();

        service.selectRow('row-1');
        TestBed.tick();
        service.selectRow('row-9');
        TestBed.tick();

        expect(missingRowReports(loggerErrorSpy)).toHaveLength(2);
      });

      it('reports no error when the selected row is loaded', () => {
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
        showUnpinnedRows('row-1', 'row-2');
        service.selectRow('row-2');
        TestBed.tick();
        expect(loggerErrorSpy).not.toHaveBeenCalledWith(
          SELECTED_ROW_NOT_FOUND_MESSAGE,
          expect.anything(),
        );
      });
    });

    it('auto-selects first unpinned row when fetches complete and rowSelectionEnabled=true', fakeAsync(() => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }, { _id: 'row-2' }], totalCount: 2 }));
      tick();
      expect(service.selectedRowId()).toBe('row-1');
    }));

    it('selects nothing when only pinned rows are showing', fakeAsync(() => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.setPinnedItems(['pinned-1']);
      service.fetchPinned(of({ data: [{ _id: 'pinned-1' }], totalCount: 1 }));
      service.fetchUnpinned(of({ data: [], totalCount: 0 }));
      tick();
      expect(service.selectedRowId()).toBeNull();
    }));

    it('selects the first unpinned row once results return', fakeAsync(() => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.setPinnedItems(['pinned-1']);
      service.fetchPinned(of({ data: [{ _id: 'pinned-1' }], totalCount: 1 }));
      service.fetchUnpinned(of({ data: [], totalCount: 0 }));
      tick();
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
      tick();
      expect(service.selectedRowId()).toBe('row-1');
    }));

    it('auto-selects regardless of which fetch completes first', fakeAsync(() => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.setPinnedItems(['pinned-1']);
      // Keep pinned in flight while unpinned completes
      const pendingPinned$ = new Subject<{ data: Row[]; totalCount: number }>();
      service.fetchPinned(pendingPinned$);
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
      tick();
      expect(service.selectedRowId()).toBeNull();
      pendingPinned$.next({ data: [], totalCount: 0 });
      pendingPinned$.complete();
      tick();
      expect(service.selectedRowId()).toBe('row-1');
    }));

    it('auto-selects unpinned[0] whether pinned or unpinned data arrives first', fakeAsync(() => {
      // pinned arrives first
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.setPinnedItems(['pinned-1']);
      service.fetchPinned(of({ data: [{ _id: 'pinned-1' }], totalCount: 1 }));
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
      tick();
      expect(service.selectedRowId()).toBe('row-1');
    }));

    it('does not auto-select when rowSelectionEnabled is false', fakeAsync(() => {
      connectService();
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
      tick();
      expect(service.selectedRowId()).toBeNull();
    }));

    it('does not overwrite an existing selection when new data arrives', fakeAsync(() => {
      connectService();
      service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
      tick();
      expect(service.selectedRowId()).toBe('row-1');
      service.selectRow('row-2');
      service.fetchUnpinned(of({ data: [{ _id: 'row-1' }, { _id: 'row-2' }], totalCount: 2 }));
      tick();
      expect(service.selectedRowId()).toBe('row-2');
    }));

    describe('selectedRowIdForUnpinnedFetch', () => {
      const connectWithRows = () => {
        connectService();
        service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
        service.fetchUnpinned(of({ data: [{ _id: 'row-1' }, { _id: 'row-2' }], totalCount: 2 }));
      };

      it('is null when nothing is selected', () => {
        connectService();
        expect(service.selectedRowIdForUnpinnedFetch()).toBeNull();
      });

      it('is the selected row when it is not pinned', () => {
        connectWithRows();
        service.selectRow('row-2');
        expect(service.selectedRowIdForUnpinnedFetch()).toBe('row-2');
      });

      it('is null when the selected row is pinned', () => {
        connectWithRows();
        service.setPinnedItems(['pinned-1']);
        service.selectRow('pinned-1');
        expect(service.selectedRowIdForUnpinnedFetch()).toBeNull();
      });

      it('does not make a reading effect re-run when the selection changes', () => {
        connectWithRows();
        let runs = 0;
        TestBed.runInInjectionContext(() =>
          effect(() => {
            service.selectedRowIdForUnpinnedFetch();
            runs++;
          }),
        );
        TestBed.tick();
        const runsBefore = runs;
        service.selectRow('row-2');
        TestBed.tick();
        expect(runs).toBe(runsBefore);
      });
    });

    describe('selected row lookup from the unpinned fetch', () => {
      const selectRow2 = () => {
        connectService();
        service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
        service.fetchUnpinned(of({ data: [{ _id: 'row-1' }, { _id: 'row-2' }], totalCount: 2 }));
        service.selectRow('row-2');
      };

      it('selects the first new result when the selected row left the results', () => {
        selectRow2();
        service.fetchUnpinned(
          of({
            data: [{ _id: 'row-3' }],
            totalCount: 1,
            selectedRowLookup: { rowId: 'row-2', inResults: false },
          }),
        );
        expect(service.selectedRowId()).toBe('row-3');
      });

      it('selects nothing when the selected row left the results and none are left', () => {
        selectRow2();
        service.fetchUnpinned(
          of({ data: [], totalCount: 0, selectedRowLookup: { rowId: 'row-2', inResults: false } }),
        );
        expect(service.selectedRowId()).toBeNull();
      });

      it('keeps the selection when the selected row is still in the results', () => {
        selectRow2();
        service.fetchUnpinned(
          of({
            data: [{ _id: 'row-3' }],
            totalCount: 5,
            selectedRowLookup: { rowId: 'row-2', inResults: true },
          }),
        );
        expect(service.selectedRowId()).toBe('row-2');
      });

      it('ignores an answer about a row that is no longer selected', () => {
        selectRow2();
        service.fetchUnpinned(
          of({
            data: [{ _id: 'row-3' }],
            totalCount: 1,
            selectedRowLookup: { rowId: 'row-1', inResults: false },
          }),
        );
        expect(service.selectedRowId()).toBe('row-2');
      });

      describe('after unpinning the selected row while a filter excludes it', () => {
        const unpinSelectedRow2 = () => {
          connectService();
          service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
          service.setPinnedItems(['row-2', 'row-9']);
          service.fetchPinned(of({ data: [{ _id: 'row-2' }, { _id: 'row-9' }], totalCount: 2 }));
          service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
          service.selectRow('row-2');
          service.setPinnedItems(['row-9']);
          const pendingPinned$ = new Subject<{ data: Row[]; totalCount: number }>();
          service.fetchPinned(pendingPinned$);
          return pendingPinned$;
        };

        it('selects the first result when the results answer before the pinned rows', () => {
          const pendingPinned$ = unpinSelectedRow2();
          service.fetchUnpinned(
            of({
              data: [{ _id: 'row-1' }],
              totalCount: 1,
              selectedRowLookup: { rowId: 'row-2', inResults: false },
            }),
          );
          pendingPinned$.next({ data: [{ _id: 'row-9' }], totalCount: 1 });
          pendingPinned$.complete();
          expect(service.selectedRowId()).toBe('row-1');
        });

        it('selects nothing when no results are left and they answer before the pinned rows', () => {
          const pendingPinned$ = unpinSelectedRow2();
          service.fetchUnpinned(
            of({
              data: [],
              totalCount: 0,
              selectedRowLookup: { rowId: 'row-2', inResults: false },
            }),
          );
          pendingPinned$.next({ data: [{ _id: 'row-9' }], totalCount: 1 });
          pendingPinned$.complete();
          expect(service.selectedRowId()).toBeNull();
        });
      });

      it('keeps a pinned selection when the lookup says it is not in the results', () => {
        connectService();
        service.setViewConfig({ rowSelectionEnabled: true, rowIdDataKey: '_id' });
        service.setPinnedItems(['pinned-1']);
        service.fetchPinned(of({ data: [{ _id: 'pinned-1' }], totalCount: 1 }));
        service.fetchUnpinned(of({ data: [{ _id: 'row-1' }], totalCount: 1 }));
        service.selectRow('pinned-1');
        service.fetchUnpinned(
          of({
            data: [{ _id: 'row-1' }],
            totalCount: 1,
            selectedRowLookup: { rowId: 'pinned-1', inResults: false },
          }),
        );
        expect(service.selectedRowId()).toBe('pinned-1');
      });

      it('ignores the lookup when row selection is off', () => {
        connectService();
        service.fetchUnpinned(
          of({
            data: [{ _id: 'row-1' }],
            totalCount: 1,
            selectedRowLookup: { rowId: 'row-9', inResults: false },
          }),
        );
        expect(service.selectedRowId()).toBeNull();
      });

      it('keeps the selection when the fetch carries no lookup', () => {
        selectRow2();
        service.fetchUnpinned(of({ data: [{ _id: 'row-3' }], totalCount: 1 }));
        expect(service.selectedRowId()).toBe('row-2');
      });
    });
  });

  describe('loading state', () => {
    type FetchResult = { data: Row[]; totalCount: number };

    it('should have isLoading false initially', () => {
      connectService();
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('should disable the pin toggle while table data loads and enable it once the data lands', () => {
      connectService();
      const pending$ = new Subject<FetchResult>();
      service.fetchUnpinned(pending$);
      expect(service.isPinToggleEnabled(row('id1'))).toBe(false);

      pending$.next({ data: [], totalCount: 0 });
      pending$.complete();
      expect(service.isPinToggleEnabled(row('id1'))).toBe(true);
    });

    it('should not change the pins on a pin toggle while table data loads', () => {
      connectService();
      service.setPinnedItems(['id1']);
      service.fetchUnpinned(new Subject<FetchResult>());

      service.togglePin(row('id1'));
      service.togglePin(row('id2'));

      expect(service.pinnedItems()).toEqual(['id1']);
    });

    it('should not change the pins on a pin or unpin while table data loads', () => {
      connectService();
      service.setPinnedItems(['id1']);
      service.fetchUnpinned(new Subject<FetchResult>());

      service.pinItem(row('id2'));
      service.unpinItem('id1');

      expect(service.pinnedItems()).toEqual(['id1']);
    });

    it('should set isLoading to true when an unpinned fetch is in flight', () => {
      connectService();
      service.fetchUnpinned(new Subject<FetchResult>());
      expect(service.isLoadingTableData()).toBe(true);
    });

    it('should set isLoading to false when the unpinned fetch completes', () => {
      connectService();
      const pending$ = new Subject<FetchResult>();
      service.fetchUnpinned(pending$);
      expect(service.isLoadingTableData()).toBe(true);

      pending$.next({ data: [], totalCount: 0 });
      pending$.complete();
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('should set isLoading to false when the pinned fetch completes', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const pending$ = new Subject<FetchResult>();
      service.fetchPinned(pending$);
      expect(service.isLoadingTableData()).toBe(true);

      pending$.next({ data: [], totalCount: 0 });
      pending$.complete();
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('should track multiple concurrent fetches', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const unpinned$ = new Subject<FetchResult>();
      const pinned$ = new Subject<FetchResult>();

      // Start two fetches (simulating parallel pinned and unpinned data fetches)
      service.fetchUnpinned(unpinned$);
      service.fetchPinned(pinned$);
      expect(service.isLoadingTableData()).toBe(true);

      expect(service.pendingFetches()).toBe(2);

      // Complete first fetch - should still be loading
      unpinned$.next({ data: [], totalCount: 0 });
      unpinned$.complete();
      expect(service.isLoadingTableData()).toBe(true);
      expect(service.pendingFetches()).toBe(1);

      // Complete second fetch - should no longer be loading
      pinned$.next({ data: [], totalCount: 0 });
      pinned$.complete();
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('should balance the pending fetch counter across start and complete', () => {
      connectService();
      expect(service.pendingFetches()).toBe(0);

      const pending$ = new Subject<FetchResult>();
      service.fetchUnpinned(pending$);
      expect(service.pendingFetches()).toBe(1);

      pending$.next({ data: [], totalCount: 0 });
      pending$.complete();
      expect(service.pendingFetches()).toBe(0);
    });

    it('has not completed an unpinned fetch until the first one completes', () => {
      connectService();
      const pending$ = new Subject<FetchResult>();
      service.fetchUnpinned(pending$);
      expect(service.hasCompletedUnpinnedFetch()).toBe(false);

      pending$.next({ data: [], totalCount: 0 });
      pending$.complete();
      expect(service.hasCompletedUnpinnedFetch()).toBe(true);
    });

    it('has completed an unpinned fetch when it fails', () => {
      connectService();
      service.fetchUnpinned(throwError(() => new Error('boom')));
      expect(service.hasCompletedUnpinnedFetch()).toBe(true);
    });

    it('has not completed an unpinned fetch when only a pinned fetch completes', () => {
      connectService();
      service.fetchPinned(of({ data: [], totalCount: 0 }));
      expect(service.hasCompletedUnpinnedFetch()).toBe(false);
    });
  });

  describe('pinned results counts', () => {
    type FetchResult = { data: Row[]; totalCount: number };
    const unknownCounts = {
      pinCount: null,
      pinnedRowCount: null,
      hiddenCount: null,
      hiddenCountUnit: 'row',
    };

    const connectWithPinnedRows = (...ids: string[]) => {
      connectService();
      service.setPinnedItems(ids);
      service.fetchPinned(of({ data: rows(...ids), totalCount: ids.length }));
    };

    it('reports the counts when no pinned fetch is in flight', () => {
      connectWithPinnedRows('id1', 'id2');

      expect(service.isLoadingPinnedData()).toBe(false);
      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 2,
        pinnedRowCount: 2,
        hiddenCount: 0,
        hiddenCountUnit: 'row',
      });
    });

    it('reports unknown counts while a pinned fetch is in flight, and the new counts once it lands', () => {
      connectWithPinnedRows('id1', 'id2');
      const pending$ = new Subject<FetchResult>();
      service.fetchPinned(pending$);

      expect(service.isLoadingPinnedData()).toBe(true);
      expect(service.pinnedResultsCounts()).toEqual(unknownCounts);

      pending$.next({ data: rows('id1'), totalCount: 1 });
      pending$.complete();

      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 1,
        pinnedRowCount: 1,
        hiddenCount: 1,
        hiddenCountUnit: 'row',
      });
    });

    it('reports every pin as hidden and no rows once a pinned fetch fails', () => {
      connectWithPinnedRows('id1', 'id2');
      const pending$ = new Subject<FetchResult>();
      service.fetchPinned(pending$);

      pending$.error(new Error('request failed'));

      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 0,
        pinnedRowCount: 0,
        hiddenCount: 2,
        hiddenCountUnit: 'row',
      });
    });

    it('keeps the counts unknown until the pinned fetch that superseded another lands', () => {
      connectWithPinnedRows('id1');
      const first$ = new Subject<FetchResult>();
      const second$ = new Subject<FetchResult>();
      service.fetchPinned(first$);
      service.fetchPinned(second$);

      first$.next({ data: rows('stale'), totalCount: 1 });
      first$.complete();
      expect(service.pinnedResultsCounts()).toEqual(unknownCounts);

      second$.next({ data: rows('id1'), totalCount: 1 });
      second$.complete();
      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 1,
        pinnedRowCount: 1,
        hiddenCount: 0,
        hiddenCountUnit: 'row',
      });
    });

    it('keeps the counts known while only an unpinned fetch is in flight', () => {
      connectWithPinnedRows('id1');
      service.fetchUnpinned(new Subject<FetchResult>());

      expect(service.isLoadingTableData()).toBe(true);
      expect(service.isLoadingPinnedData()).toBe(false);
      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 1,
        pinnedRowCount: 1,
        hiddenCount: 0,
        hiddenCountUnit: 'row',
      });
    });

    it('reports unknown counts while a pinned fetch is retried', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const retried$ = new Subject<FetchResult>();
      const { source$ } = failsOnce(() => retried$);
      service.fetchPinned(source$);

      service.retryPinnedFetch();

      expect(service.pinnedResultsCounts()).toEqual(unknownCounts);

      retried$.next({ data: rows('id1'), totalCount: 1 });
      retried$.complete();
      expect(service.pinnedResultsCounts()).toEqual({
        pinCount: 1,
        pinnedRowCount: 1,
        hiddenCount: 0,
        hiddenCountUnit: 'row',
      });
    });
  });

  describe('fetch streams (latest-wins)', () => {
    type Result = { data: Record<string, unknown>[]; totalCount: number };

    it('applies the latest unpinned fetch and ignores a superseded response', () => {
      connectService();

      const first$ = new Subject<Result>();
      const second$ = new Subject<Result>();

      service.fetchUnpinned(first$);
      service.fetchUnpinned(second$);

      // Newer request resolves first...
      second$.next({ data: [{ _id: 'newest' }], totalCount: 1 });
      second$.complete();
      // ...then the superseded older request resolves late and must be ignored.
      first$.next({ data: [{ _id: 'stale' }], totalCount: 99 });
      first$.complete();

      expect(service.unpinnedData()).toEqual([{ _id: 'newest' }]);
      expect(service.unpinnedRowCount()).toBe(1);
    });

    it('keeps the pending-fetch counter balanced when a request is superseded before it emits', () => {
      connectService();

      const first$ = new Subject<Result>();
      const second$ = new Subject<Result>();

      service.fetchUnpinned(first$);
      // Superseding the first fetch cancels it, so the counter drops back to a single pending fetch.
      service.fetchUnpinned(second$);
      expect(service.pendingFetches()).toBe(1);

      second$.next({ data: [], totalCount: 0 });
      second$.complete();

      expect(service.pendingFetches()).toBe(0);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('does not cancel an in-flight pinned fetch when an unpinned fetch starts', () => {
      connectService();
      service.setPinnedItems(['pinned']);

      const pinned$ = new Subject<Result>();
      const unpinned$ = new Subject<Result>();

      service.fetchPinned(pinned$);
      service.fetchUnpinned(unpinned$);

      unpinned$.next({ data: [{ _id: 'unpinned' }], totalCount: 5 });
      unpinned$.complete();
      pinned$.next({ data: [{ _id: 'pinned' }], totalCount: 1 });
      pinned$.complete();

      expect(service.unpinnedData()).toEqual([{ _id: 'unpinned' }]);
      expect(service.pinnedData()).toEqual([{ _id: 'pinned' }]);
      expect(service.pinnedRowCount()).toBe(1);
    });

    it('caps pinned data from the fetch stream at the pin limit and warns', () => {
      connectService();
      const warnSpy = jest.spyOn(TestBed.inject(ToastNotificationService), 'showWarning');
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2', 'id3']);

      const pinned$ = new Subject<Result>();
      service.fetchPinned(pinned$);
      pinned$.next({
        data: [{ _id: 'id1' }, { _id: 'id2' }, { _id: 'id3' }],
        totalCount: 3,
      });
      pinned$.complete();

      expect(service.pinnedData()).toEqual([{ _id: 'id1' }, { _id: 'id2' }]);
      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      expect(service.pinnedRowCount()).toBe(2);
      expect(warnSpy).toHaveBeenCalledTimes(1);
    });

    it('maps a failed unpinned fetch to an empty result and stays alive for the next fetch', () => {
      connectService();

      const failing$ = new Subject<Result>();
      service.fetchUnpinned(failing$);
      failing$.error(new Error('request failed'));

      expect(service.unpinnedFetchFailed()).toBe(true);
      expect(service.unpinnedData()).toEqual([]);
      expect(service.unpinnedRowCount()).toBe(0);
      expect(service.isLoadingTableData()).toBe(false);

      const recovered$ = new Subject<Result>();
      service.fetchUnpinned(recovered$);
      recovered$.next({ data: [{ _id: 'recovered' }], totalCount: 1 });
      recovered$.complete();

      expect(service.unpinnedFetchFailed()).toBe(false);
      expect(service.unpinnedData()).toEqual([{ _id: 'recovered' }]);
      expect(service.unpinnedRowCount()).toBe(1);
    });

    it('re-sends the failed unpinned fetch on retry', () => {
      connectService();
      const { source$, subscriptions } = failsOnce(() =>
        of({ data: [{ _id: 'recovered' }], totalCount: 1 }),
      );
      service.fetchUnpinned(source$);

      service.retryUnpinnedFetch();

      expect(subscriptions()).toBe(2);
      expect(service.unpinnedFetchFailed()).toBe(false);
      expect(service.unpinnedData()).toEqual([{ _id: 'recovered' }]);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('reports the unpinned stream as loading while it is retried', () => {
      connectService();
      const retried$ = new Subject<Result>();
      const { source$ } = failsOnce(() => retried$);
      service.fetchUnpinned(source$);

      service.retryUnpinnedFetch();

      expect(service.isLoadingUnpinnedData()).toBe(true);
      expect(service.isLoadingPinnedData()).toBe(false);

      retried$.next({ data: [], totalCount: 0 });
      retried$.complete();
      expect(service.isLoadingUnpinnedData()).toBe(false);
    });

    it('does not retry once an unpinned fetch has succeeded', () => {
      connectService();
      const { source$, subscriptions } = failsOnce(() => of({ data: [], totalCount: 0 }));
      service.fetchUnpinned(source$);
      service.retryUnpinnedFetch();
      expect(subscriptions()).toBe(2);

      service.retryUnpinnedFetch();

      expect(subscriptions()).toBe(2);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('lets a newer unpinned fetch supersede an in-flight retry', () => {
      connectService();
      const retried$ = new Subject<Result>();
      const { source$ } = failsOnce(() => retried$);
      service.fetchUnpinned(source$);
      service.retryUnpinnedFetch();

      service.fetchUnpinned(of({ data: [{ _id: 'newest' }], totalCount: 1 }));
      retried$.next({ data: [{ _id: 'stale' }], totalCount: 1 });

      expect(service.unpinnedData()).toEqual([{ _id: 'newest' }]);
      expect(service.unpinnedFetchFailed()).toBe(false);
      expect(service.isLoadingTableData()).toBe(false);
    });

    const fetchUnpinnedAndFail = (ctService: ComparisonToolService<Row>) =>
      ctService.fetchUnpinned(failedRequest());
    const fetchPinnedAndFail = (ctService: ComparisonToolService<Row>) =>
      ctService.fetchPinned(failedRequest());

    it.each([
      ['unpinned', UNPINNED_FETCH_ERROR_MESSAGE, fetchUnpinnedAndFail],
      ['pinned', PINNED_FETCH_ERROR_MESSAGE, fetchPinnedAndFail],
    ])(
      'reports a failed %s fetch under its own message, endpoint, and status',
      (_, errorMessage, fetchAndFail) => {
        connectService();
        service.setPinnedItems(['id1']);
        const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();

        fetchAndFail(service);

        expect(loggerErrorSpy).toHaveBeenCalledTimes(1);
        expect(loggerErrorSpy).toHaveBeenCalledWith(
          formatHttpErrorReportMessage(errorMessage, requestError),
          expect.objectContaining({ error: requestError }),
        );
      },
    );

    it('reports a failed config request, tagged with its page, and shows the error overlay', () => {
      const page = mockComparisonToolDataConfig[0].page;
      const loggerErrorSpy = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
      const setTagsSpy = jest.spyOn(Sentry.Scope.prototype, 'setTags');
      injectService().connect({
        page,
        config$: failedRequest(),
        queryParams$: of({}),
        pinAllFetch: noMatchingRows,
      });

      expect(loggerErrorSpy).toHaveBeenCalledWith(
        formatHttpErrorReportMessage(COMPARISON_TOOL_CONFIG_ERROR_MESSAGE, requestError),
        expect.objectContaining({ error: requestError }),
      );
      expect(setTagsSpy).toHaveBeenCalledWith({ [ComparisonToolSentryTagEnum.Page]: page });
      expect(TestBed.inject(ErrorOverlayService).activeMessage()).toBe(requestError.userMessage);
      expect(service.isInitialized()).toBe(false);
    });

    it('tags a failed fetch with the page and the selected dropdowns', () => {
      const proteinTmtSelection = ['Protein - Differential Expression', 'TMT'];
      connectService(mockComparisonToolDataConfigWithDropdowns, { selection: proteinTmtSelection });
      jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
      const setTagsSpy = jest.spyOn(Sentry.Scope.prototype, 'setTags');

      fetchUnpinnedAndFail(service);

      expect(setTagsSpy).toHaveBeenCalledWith({
        [ComparisonToolSentryTagEnum.Page]: mockComparisonToolDataConfigWithDropdowns[0].page,
        [ComparisonToolSentryTagEnum.DropdownSelection]: proteinTmtSelection.join(
          DROPDOWN_SELECTION_TAG_SEPARATOR,
        ),
      });
    });

    it('tags a failed fetch with the page alone when the tool has no dropdowns', () => {
      connectService();
      jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
      const setTagsSpy = jest.spyOn(Sentry.Scope.prototype, 'setTags');

      fetchUnpinnedAndFail(service);

      expect(setTagsSpy).toHaveBeenCalledWith({
        [ComparisonToolSentryTagEnum.Page]: mockComparisonToolDataConfig[0].page,
      });
    });

    it('keeps the pinned rows when an unpinned fetch fails', () => {
      connectService();
      service.setPinnedItems(['id1']);
      service.fetchPinned(of({ data: rows('id1'), totalCount: 1 }));

      service.fetchUnpinned(failedRequest());

      expect(service.unpinnedFetchFailed()).toBe(true);
      expect(service.pinnedData()).toEqual(rows('id1'));
      expect(service.pinnedItems()).toEqual(['id1']);
    });

    it('keeps the pins cached but stops counting them toward the limit after a failed pinned fetch', () => {
      connectService();
      service.setPinLimit(2);
      service.setPinnedItems(['id1', 'id2']);
      service.fetchPinned(of({ data: rows('id1', 'id2'), totalCount: 2 }));

      service.fetchPinned(failedRequest());

      expect(service.pinnedFetchFailed()).toBe(true);
      expect(service.pinnedData()).toEqual([]);
      expect(service.pinnedItems()).toEqual(['id1', 'id2']);
      expect(service.pinCount()).toBe(0);
      expect(service.hasReachedPinLimit()).toBe(false);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('does not retry once a pinned fetch has succeeded', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const { source$, subscriptions } = failsOnce(() => of({ data: [], totalCount: 0 }));
      service.fetchPinned(source$);
      service.retryPinnedFetch();
      expect(subscriptions()).toBe(2);

      service.retryPinnedFetch();

      expect(subscriptions()).toBe(2);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('lets a newer pinned fetch supersede an in-flight retry', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const retried$ = new Subject<Result>();
      const { source$ } = failsOnce(() => retried$);
      service.fetchPinned(source$);
      service.retryPinnedFetch();

      service.fetchPinned(of({ data: [{ _id: 'newest' }], totalCount: 1 }));
      retried$.next({ data: [{ _id: 'stale' }], totalCount: 1 });

      expect(service.pinnedData()).toEqual([{ _id: 'newest' }]);
      expect(service.pinnedFetchFailed()).toBe(false);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('skips the pinned request when there are no pins, so it cannot fail', () => {
      connectService();
      service.setPinnedItems(['id1']);
      service.fetchPinned(failedRequest());
      service.resetPinnedItems();
      const { source$, subscriptions } = failsOnce(() => of({ data: [], totalCount: 0 }));

      service.fetchPinned(source$);

      expect(subscriptions()).toBe(0);
      expect(service.pinnedFetchFailed()).toBe(false);
      expect(service.pinnedData()).toEqual([]);
      expect(service.isLoadingTableData()).toBe(false);
    });

    it('lets a skipped pinned request supersede an in-flight pinned fetch', () => {
      connectService();
      service.setPinnedItems(['id1']);
      const inFlight$ = new Subject<Result>();
      service.fetchPinned(inFlight$);
      service.unpinItem('id1');

      service.fetchPinned(failedRequest());
      inFlight$.next({ data: rows('id1'), totalCount: 1 });

      expect(service.pinnedData()).toEqual([]);
      expect(service.isLoadingTableData()).toBe(false);
    });
  });

  describe('buildPaginationOrBudget', () => {
    const query: ComparisonToolQuery = {
      categories: [],
      pinnedItems: [],
      pageNumber: 3,
      pageSize: 25,
      multiSortMeta: [],
      searchTerm: null,
      filters: [],
    };

    it('should send the current page when no budget is given', () => {
      injectService();

      expect(service.buildPaginationOrBudget(query)).toEqual({ pageNumber: 3, pageSize: 25 });
    });

    it('should send only the budget when a budget is given', () => {
      injectService();

      expect(service.buildPaginationOrBudget(query, 10)).toEqual({ remainingBudget: 10 });
    });
  });
});
