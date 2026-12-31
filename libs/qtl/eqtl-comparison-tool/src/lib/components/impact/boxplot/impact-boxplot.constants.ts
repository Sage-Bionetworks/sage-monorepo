import { PlotAreaMargins } from '@sagebionetworks/explorers/charts';

export const IMPACT_BOXPLOT_TITLE_PREFIX = 'Expression by Genotype';

// The chart helper only keeps a height set inline on its element, so this is bound in the template.
export const IMPACT_BOXPLOT_CHART_HEIGHT_PX = 184;

export const IMPACT_BOXPLOT_PLOT_AREA_MARGINS: PlotAreaMargins = {
  top: 8,
  right: 10,
  bottom: 20,
  left: 44,
};

// Figma draws each box 50px wide, centered in its lane, in both the standard and the widest sidebar
// (nodes 4169:46643 and 4475:31401).
export const IMPACT_BOXPLOT_MAX_BOX_WIDTH_PX = 50;

export const IMPACT_BOXPLOT_COLORS = {
  // TODO: confirm the near-gray lane color with design (EX-368)
  laneBackgrounds: ['var(--color-gray-100)', 'var(--color-white)'],
  boxBorder: 'var(--color-gray-1000)',
  axisLine: 'var(--color-gray-1000)',
  axisTickLabel: 'var(--color-text-secondary)',
  tooltipBackground: 'var(--color-gray-1000)',
} as const;
