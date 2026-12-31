import {
  forestPlotItems,
  forestPlotItemsColoredByLine,
  ForestPlotProps,
  forestPlotRowHoverHighlightStyle,
} from '@sagebionetworks/explorers/charts';
import { Meta, StoryObj } from '@storybook/angular';
import { ForestPlotDirective } from './forest-plot.directive';

const meta: Meta<ForestPlotDirective> = {
  component: ForestPlotDirective,
  title: 'directives/sageForestPlot',
  argTypes: {
    yAxisLabelTooltipFormatter: { control: false },
    pointTooltipFormatter: { control: false },
    ciLabelFormatter: { control: false },
  },
  render: (args: ForestPlotProps) => ({
    props: args,
    template: `<div
      sageForestPlot
      [items]="items"
      [title]="title"
      [xAxisTitle]="xAxisTitle"
      [xAxisMin]="xAxisMin"
      [xAxisMax]="xAxisMax"
      [yAxisCategories]="yAxisCategories"
      [selectedYAxisCategory]="selectedYAxisCategory"
      [yAxisLabelTooltipFormatter]="yAxisLabelTooltipFormatter"
      [pointTooltipFormatter]="pointTooltipFormatter"
      [ciLabelFormatter]="ciLabelFormatter"
      [defaultLineColor]="defaultLineColor"
      [defaultPointColor]="defaultPointColor"
      [pointSize]="pointSize"
      [ciLineWidth]="ciLineWidth"
      [showCILabels]="showCILabels"
      [showCILineTooltip]="showCILineTooltip"
      [noDataStyle]="noDataStyle"
      [showZeroLine]="showZeroLine"
      [xAxisInterval]="xAxisInterval"
      [xAxisLabelPrecision]="xAxisLabelPrecision"
      [xAxisLineStyle]="xAxisLineStyle"
      [yAxisLineStyle]="yAxisLineStyle"
      [xAxisTickLabelStyle]="xAxisTickLabelStyle"
      [yAxisTickLabelStyle]="yAxisTickLabelStyle"
      [showXAxisLabelsOnTop]="showXAxisLabelsOnTop"
      [xAxisGridLineStyle]="xAxisGridLineStyle"
      [yAxisGridLineStyle]="yAxisGridLineStyle"
      [rowHoverHighlightStyle]="rowHoverHighlightStyle"
      [tooltipStyle]="tooltipStyle"
      [plotAreaMargins]="plotAreaMargins"
    ></div>`,
  }),
};
export default meta;
type Story = StoryObj<ForestPlotDirective>;

export const NoData: Story = {
  args: {
    items: [],
  },
};

const TISSUE_NAMES: Record<string, string> = {
  ACC: 'Anterior Cingulate Cortex',
  CBE: 'Cerebellum',
  DLPFC: 'Dorsolateral Prefrontal Cortex',
  FP: 'Frontal Pole',
  IFG: 'Inferior Frontal Gyrus',
  PHG: 'Parahippocampal Gyrus',
  STG: 'Superior Temporal Gyrus',
  TCX: 'Temporal Cortex',
};

export const Default: Story = {
  args: {
    items: forestPlotItems,
    showCILabels: true,
    xAxisTitle: 'LOG2 FOLD CHANGE',
    yAxisLabelTooltipFormatter: (category: string) => TISSUE_NAMES[category] ?? category,
    pointTooltipFormatter: (item) => `Log Fold Change: ${item.value.toPrecision(3)}`,
  },
};

export const Styled: Story = {
  args: {
    items: forestPlotItemsColoredByLine,
    selectedYAxisCategory: 'IMMUNE',
    xAxisMin: -0.1,
    xAxisMax: 0.7,
    showCILabels: false,
    showCILineTooltip: true,
    pointSize: 11,
    ciLineWidth: 1,
    pointTooltipFormatter: (item) => `Effect size: ${item.value.toPrecision(2)}`,
    showZeroLine: false,
    xAxisInterval: 0.2,
    xAxisLabelPrecision: 1,
    xAxisLineStyle: { width: 1, color: 'var(--color-gray-1000)' },
    yAxisLineStyle: { width: 1, color: 'var(--color-gray-1000)' },
    xAxisTickLabelStyle: { fontSize: '18px', fontWeight: 400, color: 'var(--color-text-secondary)' },
    yAxisTickLabelStyle: { fontSize: '18px', fontWeight: 400, color: 'var(--color-text-secondary)' },
    showXAxisLabelsOnTop: true,
    xAxisGridLineStyle: { width: 1, color: 'var(--color-gray-500)', type: 'dotted' },
    yAxisGridLineStyle: { width: 1, color: 'var(--color-gray-200)', type: 'solid' },
    rowHoverHighlightStyle: forestPlotRowHoverHighlightStyle,
    tooltipStyle: { backgroundColor: 'var(--color-gray-1000)' },
  },
};
