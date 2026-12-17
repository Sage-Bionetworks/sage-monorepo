import type { AxisLineStyle, AxisTickLabelStyle, GridLineStyle } from './axis';
import type { PlotAreaMargins } from './chart';
import type { TooltipStyle } from './tooltip';

export type ForestPlotItem = {
  yAxisCategory: string; // e.g. "ACC", "CBE"
  value: number; // center point (log fold change)
  ciLeft: number; // left CI bound
  ciRight: number; // right CI bound
  color?: string; // optional per-item color override
};

export type RowHoverHighlightStyle = {
  backgroundColor: string;
  /** From 0 to 1. Draws the band see-through, for a backgroundColor that names an opaque token. */
  backgroundOpacity?: number;
  /** Band thickness in pixels. Centered on the row tick; keep it smaller than the row pitch so adjacent rows don't overlap. */
  thickness: number;
};

export interface ForestPlotProps {
  items: ForestPlotItem[];
  title?: string;
  xAxisTitle?: string;
  /**
   * Explicit x-axis bounds. **Both must be provided together** -- if only one is set,
   * both are ignored and bounds are auto-calculated symmetrically from CI data (*1.1).
   */
  xAxisMin?: number;
  xAxisMax?: number;
  yAxisCategories?: string[]; // controls display order
  /** If defined, renders this category's y-axis tick label bold. */
  selectedYAxisCategory?: string;
  /**
   * If defined, turns on a tooltip for each y-axis label, pinned above the hovered label's text and
   * kept inside the browser window. Receives the label's category string and returns the tooltip
   * content. Setting it also appends the chart's single tooltip element to the page body and gives
   * it TOOLTIP_NOTCH_CLASS, so point tooltips are appended to the body too.
   */
  yAxisLabelTooltipFormatter?: (category: string) => string;
  pointTooltipFormatter?: (item: ForestPlotItem) => string;
  defaultLineColor?: string;
  defaultPointColor?: string;
  pointSize?: number;
  /** Stroke width of each CI (stick) line in pixels. Defaults to CI_LINE_WIDTH (1.5px). */
  ciLineWidth?: number;
  showCILabels?: boolean; // show ciLeft/ciRight values as text next to line
  /** If true, hovering a CI line shows its point's tooltip, pinned to the point. */
  showCILineTooltip?: boolean;
  // Optional formatter for CI label text; defaults to toPrecision(2)
  ciLabelFormatter?: (value: number) => string;
  noDataStyle?: 'textOnly' | 'grayBackground';
  /** If false, hides the vertical reference line at x=0. Defaults to true. */
  showZeroLine?: boolean;
  /**
   * Explicit step between x-axis ticks. Ticks fall on multiples of the interval (anchored
   * to 0), so they land on round values regardless of `xAxisMin` -- e.g. interval 0.2
   * within [-0.1, 0.7] yields ticks at 0, 0.2, 0.4, 0.6. When omitted (or non-positive),
   * ECharts' built-in "nice number" algorithm picks the tick spacing automatically.
   * Set this when you need ticks at specific positions (e.g. to align with a grid line
   * style, or to enforce a stride that ECharts would otherwise round to a coarser value).
   */
  xAxisInterval?: number;
  /** Number of decimal places to render on each x-axis tick label. Defaults to 2. */
  xAxisLabelPrecision?: number;
  /** If defined, overrides the x-axis line stroke. */
  xAxisLineStyle?: AxisLineStyle;
  /**
   * If defined, draws a styled y-axis frame line at the left edge of the plot (hidden by
   * default). The x=0 reference line is a separate concept controlled via `showZeroLine`
   * -- the frame line is always anchored to the left edge, never to x=0.
   */
  yAxisLineStyle?: AxisLineStyle;
  /** If defined, overrides x-axis tick label typography. */
  xAxisTickLabelStyle?: AxisTickLabelStyle;
  /** If defined, overrides y-axis tick label typography. */
  yAxisTickLabelStyle?: AxisTickLabelStyle;
  /** If true, mirrors x-axis tick labels on the top of the plot. */
  showXAxisLabelsOnTop?: boolean;
  /** If defined, draws a vertical grid line at each x-axis tick. */
  xAxisGridLineStyle?: GridLineStyle;
  /** If defined, draws a horizontal grid line at each y-axis tick. */
  yAxisGridLineStyle?: GridLineStyle;
  /** If defined, highlights the hovered row with a band in the given style. */
  rowHoverHighlightStyle?: RowHoverHighlightStyle;
  /** If defined, overrides individual fields on the default tooltip styling. */
  tooltipStyle?: TooltipStyle;
  /**
   * If defined, overrides individual sides of the plot area's margins, in pixels. Margins are
   * measured to the outer edge of the tick labels, so the labels sit between them and the plot
   * area (containLabel). A side left undefined keeps the default margin.
   */
  plotAreaMargins?: PlotAreaMargins;
}
