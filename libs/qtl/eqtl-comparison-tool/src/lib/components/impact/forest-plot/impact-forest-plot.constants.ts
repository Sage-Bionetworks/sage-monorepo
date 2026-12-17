import {
  PlotAreaMargins,
  RowHoverHighlightStyle,
  TooltipStyle,
} from '@sagebionetworks/explorers/charts';

export const IMPACT_FOREST_PLOT_TITLE = 'Effect Size by Cell Class';

export const IMPACT_FOREST_PLOT_X_AXIS_TITLE = 'Effect Size (Beta)';

// The chart helper only keeps a height set inline on its element, so this is bound in the template.
export const IMPACT_FOREST_PLOT_CHART_HEIGHT_PX = 230;

// The right margin leaves room for half of the last x-axis tick label, which sits on the plot edge.
export const IMPACT_FOREST_PLOT_PLOT_AREA_MARGINS: PlotAreaMargins = {
  top: 11,
  right: 10,
  bottom: 0,
  left: 0,
};

// Distances from each axis line to its tick labels, from the design.
export const IMPACT_FOREST_PLOT_X_AXIS_LABEL_MARGIN_PX = 17;
export const IMPACT_FOREST_PLOT_Y_AXIS_LABEL_MARGIN_PX = 10;

export const IMPACT_FOREST_PLOT_POINT_SIZE_PX = 11;

export const IMPACT_FOREST_PLOT_CI_LINE_WIDTH_PX = 1;

export const IMPACT_FOREST_PLOT_TARGET_TICK_INTERVALS = 4;

export const IMPACT_FOREST_PLOT_TOOLTIP_VALUE_DECIMALS = 2;

export const IMPACT_FOREST_PLOT_COLORS = {
  categoryLabel: 'var(--color-text)',
  tickLabel: 'var(--color-text-secondary)',
  axisLine: 'var(--color-gray-1000)',
  xAxisGridLine: 'var(--color-gray-500)',
  yAxisGridLine: 'var(--color-gray-200)',
  tooltipBackground: 'var(--color-gray-1000)',
} as const;

export const IMPACT_FOREST_PLOT_TOOLTIP_STYLE: TooltipStyle = {
  backgroundColor: IMPACT_FOREST_PLOT_COLORS.tooltipBackground,
  pinAbove: true,
  textAlign: 'left',
  lineHeight: 16,
  padding: 8,
  borderRadius: 2,
};

// TODO: confirm this near-gray with design (EX-368)
export const IMPACT_FOREST_PLOT_ROW_HOVER_HIGHLIGHT_STYLE: RowHoverHighlightStyle = {
  backgroundColor: 'var(--color-gray-700)',
  backgroundOpacity: 0.15,
  thickness: 13,
};
