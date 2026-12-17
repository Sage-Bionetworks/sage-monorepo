import type { SeriesOption } from 'echarts';
import type { BoxplotSeriesOption } from 'echarts/charts';
import type { TitleComponentOption } from 'echarts/components';
import type { CallbackDataParams } from 'echarts/types/dist/shared';
import type { TooltipOption } from '../types';
import type { AxisLineStyle, AxisTickLabelStyle } from './axis';
import type { BaseChartTheme, ChartStyle, PlotAreaMargins } from './chart';
import type { TooltipStyle } from './tooltip';

export type CategoryPoint = {
  // x-axis category for this point
  xAxisCategory: string;
  // y-value of this point
  value: number;
  // if defined, will plot this point in the appropriate grid. otherwise, will not use grids.
  gridCategory?: string;
  // if defined, will use a different shape and color for each pointCategory.
  pointCategory?: string;
  // additional text about this point
  text?: string;
};

export type CategoryAsValuePoint = CategoryPoint & {
  /* x-axis category for this point as a number based on
  1-based indexing of the unique x-axis category values
  if pointCategory values are also defined for the points, then value will be
  offset such that all pointCategories are equally spaced around the
  original index value */
  xAxisValue: number;
};

export type CappedCategoryPoint = CategoryAsValuePoint & {
  // y-value the capped symbol is drawn at, in place of the true value
  cappedValue: number;
  /* position within the point's group of capped points (same xAxisCategory and
  pointCategory), centered on 0 and ordered by value, smallest first */
  cappedOffsetIndex: number;
  // number of capped points in the point's group
  cappedGroupSize: number;
};

export type CategoryBoxplotSummary = {
  // x-axis category for this boxplot
  xAxisCategory: string;
  min: number;
  firstQuartile: number;
  median: number;
  thirdQuartile: number;
  max: number;
  // if defined, will plot this boxplot in the appropriate grid. otherwise, will not use grids.
  gridCategory?: string;
};

export type CategoryAsValueBoxplotSummary = CategoryBoxplotSummary & {
  /* x-axis category for this point as a number based on
  1-based indexing of the unique x-axis category values */
  xAxisValue: number;
};

export interface BoxplotProps {
  points: CategoryPoint[];
  /* if defined, will be used to plot boxplots. otherwise, will calculate 
  boxplot summary statistics using the provided points. */
  summaries?: CategoryBoxplotSummary[];
  title?: string;
  xAxisTitle?: string;
  xAxisLabelFormatter?: (value: string) => string;
  xAxisLabelTooltipFormatter?: (params: CallbackDataParams) => string;
  /* if defined will determine the order in which categories appear on the x-axis */
  xAxisCategories?: string[];
  yAxisTitle?: string;
  /* if defined, sets the bottom of the y-axis. An undefined end is fitted to the data, with a
  margin unless the axis is anchored at zero on that side. */
  yAxisMin?: number;
  /* if defined, sets the top of the y-axis. Points above yAxisMax are hidden, unless
  capPointsAboveYAxisMax draws them as capped symbols. */
  yAxisMax?: number;
  /* if true and yAxisMax is defined, points above yAxisMax are drawn at yAxisMax with a
  capped symbol instead of being hidden. */
  capPointsAboveYAxisMax?: boolean;
  /* if defined, will be used to format tooltip for each point. */
  pointTooltipFormatter?: (pt: CategoryPoint, params: CallbackDataParams) => string;
  /* if defined, will be used to set color for each point based on its pointCategory, 
  where key is the pointCategory and value is the color. */
  pointCategoryColors?: Record<string, string>;
  /* if defined, will be used to set shape for each point based on its pointCategory, 
  where key is the pointCategory and value is the shape. */
  pointCategoryShapes?: Record<string, string>;
  showLegend?: boolean;
  pointOpacity?: number;
  noDataStyle?: 'textOnly' | 'grayBackground';
  chartStyle?: ChartStyle;
  /* if defined, lanes will be filled with these colors, cycling through the array
  per x-axis category. Lanes butt up against each other with no gap. Overrides the
  active chartStyle's lane background (e.g. grayGrid's gray bands). */
  laneBackgroundColors?: string[];
  /* if false, hides axis tick marks on the category x-axis and the y-axis. */
  showAxisTicks?: boolean;
  /* if defined, overrides the boxplot box fill, border color, and/or border width. */
  boxplotBoxStyle?: BoxplotBoxStyle;
  /* if defined, caps the width of each box, in pixels. Boxes otherwise widen with their lane, up to
  a built-in maximum. The whisker ends match the box width. */
  maxBoxWidth?: number;
  /* if defined, overrides tick-label typography on both the category x-axis and the y-axis. */
  axisTickLabelStyle?: AxisTickLabelStyle;
  /* if defined, overrides the axis line stroke on both the category x-axis and the y-axis. */
  axisLineStyle?: AxisLineStyle;
  /* if defined, overrides individual fields on the default tooltip styling. */
  tooltipStyle?: TooltipStyle;
  /* if defined, overrides individual sides of the plot area's margins, in pixels. Margins are
  measured to the axis lines, so the tick labels sit within the margins. A side left undefined keeps the
  active chartStyle's margin. */
  plotAreaMargins?: PlotAreaMargins;
}

export type BoxplotBoxStyle = {
  fillColor?: string;
  borderColor?: string;
  borderWidth?: number;
};

export interface BoxplotChartTheme extends BaseChartTheme {
  boxplotItemStyle: BoxplotSeriesOption['itemStyle'];
  getBoxplotMarkArea?: (xAxisCategories: string[]) => SeriesOption['markArea'];
  titleTextStyle: TitleComponentOption['textStyle'];
  xAxisLabelTextStyle: {
    color: string;
    fontWeight: 'normal' | 'bold';
    fontSize: string;
  };
  yAxisTitleTextStyle: TitleComponentOption['textStyle'];
  yAxisSplitLine: { show: boolean };
  yAxisTickLabelMaxWidth: number;
  tooltip: TooltipOption;
  grid: {
    left: number;
    right: number;
    containLabel: boolean;
  };
}
