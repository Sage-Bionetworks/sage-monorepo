import { PlotAreaMargins } from '@sagebionetworks/explorers/charts';
import { SynapseWikiParams } from '@sagebionetworks/explorers/models';
import { DEFAULT_SYNAPSE_WIKI_OWNER_ID } from '@sagebionetworks/qtl/config';

export const IMPACT_BOXPLOT_TITLE_PREFIX = 'Expression by Genotype';

export function impactBoxplotTitle(cellSubclassName: string): string {
  return `${IMPACT_BOXPLOT_TITLE_PREFIX} (${cellSubclassName})`;
}

export const IMPACT_BOXPLOT_WIKI_PARAMS: SynapseWikiParams = {
  ownerId: DEFAULT_SYNAPSE_WIKI_OWNER_ID,
  wikiId: '644324',
};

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

// The chart draws on a canvas, which can't resolve CSS custom properties, so these are hex values.
export const IMPACT_BOXPLOT_COLORS = {
  laneBackgrounds: ['#F9F9FA', '#FFFFFF'],
  boxBorder: '#22252A',
  axisLine: '#22252A',
  axisTickLabel: '#4A5056',
  tooltipBackground: '#22252A',
} as const;
