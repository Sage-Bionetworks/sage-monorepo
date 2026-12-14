import {
  BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX,
  PlotAreaMargins,
} from '@sagebionetworks/explorers/charts';

export const IMPACT_BOXPLOT_TITLE_PREFIX = 'Expression by Genotype';

// The chart helper only keeps a height set inline on its element, so this is bound in the template.
export const IMPACT_BOXPLOT_CHART_HEIGHT_PX = 184;

export const IMPACT_BOXPLOT_PLOT_AREA_MARGINS: PlotAreaMargins = {
  top: 8,
  right: 10,
  bottom: 20,
  left: 44,
};

// Rounded up from the ~52.9px box ECharts draws for IMPACT_BOXPLOT_TYPICAL_GENOTYPE_COUNT genotypes
// in the standard 300px sidebar (260px chart minus IMPACT_BOXPLOT_PLOT_AREA_MARGINS, split into one
// lane per genotype, * 0.8 - 2).
export const IMPACT_BOXPLOT_STANDARD_SIDEBAR_BOX_WIDTH_PX = 53;
const IMPACT_BOXPLOT_TYPICAL_GENOTYPE_COUNT = 3;

// Boxes keep their standard-sidebar width and only stop growing once a large viewport widens the
// sidebar. At the 600px maximum each box is about a third of its lane (Figma 4475:31401). Each lane,
// and so each standard-sidebar box, scales with 1 / genotypeCount, so the cap scales the same way and
// every row keeps about its standard-sidebar box width. Clamping to the shared default maximum keeps
// a single genotype's box from widening past it, and covers a row with no genotypes, whose cap
// would otherwise be Infinity.
export function impactBoxplotMaxBoxWidthPx(genotypeCount: number): number {
  return Math.min(
    (IMPACT_BOXPLOT_STANDARD_SIDEBAR_BOX_WIDTH_PX * IMPACT_BOXPLOT_TYPICAL_GENOTYPE_COUNT) /
      genotypeCount,
    BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX,
  );
}

// The chart draws on a canvas, which can't resolve CSS custom properties, so these are hex values.
export const IMPACT_BOXPLOT_COLORS = {
  laneBackgrounds: ['#F9F9FA', '#FFFFFF'],
  boxBorder: '#22252A',
  axisLine: '#22252A',
  axisTickLabel: '#4A5056',
  tooltipBackground: '#22252A',
} as const;
