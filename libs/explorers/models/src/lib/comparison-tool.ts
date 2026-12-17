import { DownloadNote } from './download-note';
import { SynapseWikiParams } from './synapse-wiki';

export interface HeatmapDetailsPanelData {
  label?: { left: string; right?: string };
  heading: string;
  subHeadings: string[];
  value?: number;
  valueLabel: string;
  pValue?: number;
  footer: string;
}

/**
 * Context provided to the heatmap circle click transform function.
 * Contains all the data needed to build the panel content.
 */
export interface HeatmapCircleClickTransformFnContext {
  rowData: unknown; // The row data object for the clicked cell
  cellData: unknown; // The cell data (typically HeatmapCircleData) for the clicked cell
  columnKey: string; // The column key (data_key) for the clicked cell
}

/**
 * Transform function that maps consumer-specific data to generic panel data.
 * Return null to prevent the panel from showing.
 */
export type heatmapCircleClickTransformFn = (
  context: HeatmapCircleClickTransformFnContext,
) => HeatmapDetailsPanelData | null;

export interface LegendPanelConfig {
  colorChartLowerLabel: string;
  colorChartUpperLabel: string;
  colorChartText: string;
  sizeChartLowerLabel: string;
  sizeChartUpperLabel: string;
  sizeChartText: string;
}

export interface TutorialPane {
  heading: string;
  content: string;
}

export type SortOrder = 1 | -1;

export interface ComparisonToolQuery {
  categories: string[];
  pinnedItems: string[];
  pageNumber: number;
  pageSize: number;
  multiSortMeta: { field: string; order: number }[];
  searchTerm: string | null;
  filters: ComparisonToolFilter[];
}

export type ItemIdSpace = 'row' | 'parent';

export interface PinnedItemsQuery {
  items: string[];
  itemIdSpace: ItemIdSpace;
}

export interface ComparisonToolViewConfig {
  selectorsWikiParams: Record<string, SynapseWikiParams>;
  headerTitle: string;
  headerTitleWikiParams?: SynapseWikiParams;
  filterResultsButtonTooltip: string;
  showSignificanceControls: boolean;
  viewDetailsTooltip: string;
  viewDetailsClick: (rowData: unknown) => void;
  legendEnabled: boolean;
  legendPanelConfig: LegendPanelConfig;
  rowIdDataKey: string;
  allowPinnedImageDownload: boolean;
  downloadPinsNote?: DownloadNote;
  defaultSort?: readonly { readonly field: string; readonly order: 1 | -1 }[];
  heatmapCircleClickTransformFn?: heatmapCircleClickTransformFn;
  linkExportField: 'link_url' | 'link_text';
  rowSelectionEnabled?: boolean;
  rowHoverEnabled?: boolean;
  showTableSearch?: boolean;
  /**
   * Per-CT tutorial content. When set, it takes precedence over the app-level
   * `EXPLORERS_CONFIG.tutorialPanes`; when unset, the app-level panes are used.
   */
  tutorialPanes?: TutorialPane[];
}

export interface ComparisonToolFilterOption {
  label: string;
  selected: boolean;
}

export interface ComparisonToolFilter {
  name: string;
  short_name?: string;
  query_param_key: string;
  options: ComparisonToolFilterOption[];
}

export interface ComparisonToolConfigFilter {
  // TODO(EX-96): add an optional filter type ('list' | 'search') and treat a missing one as 'list' until Agora and Model AD serve it (EX-249)
  name: string;
  data_key: string;
  short_name?: string;
  query_param_key: string;
  values: string[];
}

export type ComparisonToolPage =
  | 'Marmoset Model Overview'
  | 'Mouse Model Overview'
  | 'Differential Expression'
  | 'Disease Correlation'
  | 'Nominated Targets'
  | 'Nominated Drugs'
  | 'eQTLs';

export type ComparisonToolConfigColumnType =
  | 'text'
  | 'heat_map'
  | 'link_internal'
  | 'link_external'
  | 'primary'
  | 'numeric';
export const ComparisonToolConfigColumnTypeEnum = {
  Text: 'text' as ComparisonToolConfigColumnType,
  HeatMap: 'heat_map' as ComparisonToolConfigColumnType,
  LinkInternal: 'link_internal' as ComparisonToolConfigColumnType,
  LinkExternal: 'link_external' as ComparisonToolConfigColumnType,
  Primary: 'primary' as ComparisonToolConfigColumnType,
  Numeric: 'numeric' as ComparisonToolConfigColumnType,
} as const;

export interface ComparisonToolConfigColumn {
  name?: string;
  type: ComparisonToolConfigColumnType;
  data_key: string;
  tooltip?: string;
  sort_tooltip?: string;
  link_text?: string;
  link_url?: string;
  is_exported: boolean;
  is_hidden: boolean;
  column_width?: number;
}

export interface ComparisonToolColumn extends ComparisonToolConfigColumn {
  selected: boolean;
}

export interface ComparisonToolNoun {
  singular: string;
  plural: string;
}

/**
 * The nouns a view's copy is worded by. A null `viewNoun` means the view declares none, so the
 * standard copy applies. `parentNoun` is non-null only in a child view.
 */
export interface ComparisonToolNouns {
  viewNoun: ComparisonToolNoun | null;
  parentNoun: ComparisonToolNoun | null;
}

/** The counts shown in the pinned results header. A null count is unknown. */
export interface PinnedResultsCounts {
  pinCount: number | null;
  pinnedRowCount: number | null;
  // Cached pins the active view isn't showing, in `hiddenCountUnit`
  hiddenCount: number | null;
  // Whether `hiddenCount` counts the active view's rows or their parents, from the id space the
  // pins are in. Only a child view tells the two apart, so only there does it pick the line the
  // count is noted on
  hiddenCountUnit: ItemIdSpace;
}

/** One line of the pinned results header. `note` is shown inline after `text`, set off from it. */
export interface PinnedResultsLabel {
  text: string;
  note: string | null;
}

export interface PinnedResultsLabels {
  heading: PinnedResultsLabel;
  sublabels: PinnedResultsLabel[];
}

/**
 * The overwrite hidden pins message. `returnToView` is the sentence naming the view to go back to,
 * split around that view's dropdown selection so the selection can be rendered apart from the
 * surrounding text. It is null when there is no other view to go back to.
 */
export interface OverwritePinsMessage {
  lostPins: string;
  returnToView: {
    beforeView: string;
    pinnedView: string[];
    afterView: string;
  } | null;
}

export interface PinnedResultsControlsCopy {
  downloadButtonTooltip: string;
  downloadPanelHeading: string;
  clearButtonTooltip: string;
}

/**
 * The hierarchy fields below are absent from Agora's generated config and explicitly null on
 * Model-AD configs that declare no hierarchy, so consumers must test falsiness rather than
 * comparing against undefined.
 */
export interface ComparisonToolConfig {
  page: ComparisonToolPage;
  dropdowns: string[];
  row_count: string | null;
  columns: ComparisonToolConfigColumn[];
  filters: ComparisonToolConfigFilter[];
  row_id_data_key?: string | null;
  parent_id_data_key?: string | null;
  parent_noun?: ComparisonToolNoun | null;
  view_noun?: ComparisonToolNoun | null;
}

export type HeatmapCircleData<ColorKey extends string = string> = {
  adj_p_val: number | null | undefined;
} & Record<ColorKey, number | null | undefined>;

export type HeatmapCircleColorKey<T extends HeatmapCircleData> = Extract<
  Exclude<keyof T, 'adj_p_val'>,
  string
>;

export type ComparisonToolLink = {
  link_text?: string;
  link_url?: string;
};

export interface ComparisonToolUrlParams {
  pinnedItems?: string[] | null;
  categories?: string[] | null;
  sortFields?: string[] | null;
  sortOrders?: SortOrder[] | null;
  filterSelections?: Record<string, string[]> | null;
  selectedRowId?: string | null;
}

export interface PaginationParams {
  pageNumber: number;
  pageSize: number;
}

/**
 * A legacy URL translation that failed or degraded. Each distinct failure mode should use its own
 * fixed message, with the URL-specific details in `data`, so reports group by failure mode.
 */
export interface LegacyComparisonToolUrlLogEntry {
  message: string;
  data?: Record<string, unknown>;
}

/**
 * `warnings` report translation problems worth investigating and each becomes a Sentry event, so
 * report one per root cause. `notes` record expected but lossy translations as breadcrumbs only,
 * which reach Sentry solely as context on a later event from the same page.
 */
export interface LegacyComparisonToolUrlRedirect extends ComparisonToolUrlParams {
  warnings?: LegacyComparisonToolUrlLogEntry[];
  notes?: LegacyComparisonToolUrlLogEntry[];
}

/**
 * Translates the comparison tool params of a legacy share URL into their current shape. Return null
 * when the params are already current, which leaves the URL untouched. A returned param replaces that
 * URL param, an omitted one leaves it alone, and null or an empty list removes it. A non-null result
 * must change the URL; one that doesn't is reported as a rules bug and the URL loads as it is.
 */
export type LegacyComparisonToolUrlRedirectFn = (
  params: ComparisonToolUrlParams,
) => LegacyComparisonToolUrlRedirect | null;
