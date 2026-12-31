import { EChartsOption } from 'echarts';
import { AxisTickLabelStyle, ForestPlotProps } from '../models';
import { AXIS_STYLE, TEXT_STYLE } from '../point-plot-defaults';
import { TooltipOption } from '../types';
import { getChartFontFamily } from '../utils/chart-font';

const X_AXIS_LABEL_TEXT_STYLE = { color: AXIS_STYLE.tickLabelColor, fontSize: 14 };
const Y_AXIS_LABEL_TEXT_STYLE = { color: AXIS_STYLE.tickLabelColor, fontSize: 16 };
const BOLD_FONT_WEIGHT = 700;

function toCssFontSize(fontSize: string | number): string {
  return typeof fontSize === 'number' ? `${fontSize}px` : fontSize;
}

function measureLabelWidths(
  labels: string[],
  fontWeight: string | number,
  yAxisTickLabelStyle: AxisTickLabelStyle | undefined,
): number[] | undefined {
  const context = document.createElement('canvas').getContext('2d');
  if (!context) return undefined;
  const fontSize = toCssFontSize(yAxisTickLabelStyle?.fontSize ?? Y_AXIS_LABEL_TEXT_STYLE.fontSize);
  context.font = `${fontWeight} ${fontSize} ${getChartFontFamily()}`;
  return labels.map((label) => context.measureText(label).width);
}

// ECharts sizes the plot around its widest y-axis label (containLabel), measuring bold labels in
// bold. Giving every label the widest bold width keeps the plot from shifting when the selected
// label changes. Returns undefined where text can't be measured.
export function measureWidestBoldLabel(
  categories: string[],
  yAxisTickLabelStyle: AxisTickLabelStyle | undefined,
): number | undefined {
  const widths = measureLabelWidths(categories, BOLD_FONT_WEIGHT, yAxisTickLabelStyle);
  return widths && Math.ceil(Math.max(0, ...widths));
}

export type YAxisLabelWidths = { regular: number; bold: number };

/**
 * Text width of each y-axis label in pixels, regular and bold, by category. Returns undefined where
 * text can't be measured.
 */
export function measureYAxisLabelWidths(
  categories: string[],
  yAxisTickLabelStyle: AxisTickLabelStyle | undefined,
): Map<string, YAxisLabelWidths> | undefined {
  const regularFontWeight = yAxisTickLabelStyle?.fontWeight ?? 'normal';
  const regularWidths = measureLabelWidths(categories, regularFontWeight, yAxisTickLabelStyle);
  const boldWidths = measureLabelWidths(categories, BOLD_FONT_WEIGHT, yAxisTickLabelStyle);
  if (!regularWidths || !boldWidths) return undefined;
  return new Map(
    categories.map((category, index) => [
      category,
      { regular: regularWidths[index], bold: boldWidths[index] },
    ]),
  );
}

// Symmetric bounds from max(|ciLeft|, |ciRight|) *1.1
export function computeXBounds(props: ForestPlotProps): [number, number] {
  if (props.xAxisMin !== undefined && props.xAxisMax !== undefined) {
    return [props.xAxisMin, props.xAxisMax];
  }
  const maxAbs = props.items.reduce(
    (acc, item) => Math.max(acc, Math.abs(item.ciLeft), Math.abs(item.ciRight)),
    0,
  );
  const bound = maxAbs === 0 ? 1 : maxAbs * 1.1;
  return [-bound, bound];
}

// Returns multiples of `interval` (anchored to 0) that fall within [xMin, xMax].
// Ticks land on round values regardless of xMin -- e.g. interval 0.2 within [-0.1, 0.7]
// yields [0, 0.2, 0.4, 0.6], not the xMin-anchored [-0.1, 0.1, 0.3, 0.5, 0.7].
export function computeXTickPositions(xMin: number, xMax: number, interval: number): number[] {
  if (interval <= 0) return [];
  // Epsilon absorbs floating-point drift in the boundary divisions -- e.g. -0.6 / 0.2
  // computes to -2.9999..., which without nudging would ceil to -2 and skip the -0.6 tick.
  const epsilon = 1e-9;
  const firstK = Math.ceil(xMin / interval - epsilon);
  const lastK = Math.floor(xMax / interval + epsilon);
  const positions: number[] = [];
  for (let k = firstK; k <= lastK; k++) {
    // Re-multiplication drifts (e.g. 3 * 0.2 = 0.6000000000000001). Round to 10 decimals
    // so each tick matches its nominal value -- otherwise ECharts can drop the max tick
    // when xMax lands exactly on an interval multiple. `+ 0` normalizes -0 to 0 for
    // strict-equality assertions.
    positions.push(Math.round(k * interval * 1e10) / 1e10 + 0);
  }
  return positions;
}

// Rich-text style names for y-axis labels. Every label gets one, so all labels share the fixed
// width set on these styles; ECharts ignores a plain label's `width` when sizing the plot.
export const Y_AXIS_LABEL_STYLE_NAMES = { regular: 'regular', bold: 'bold' } as const;

type YAxisLabelStyleName = (typeof Y_AXIS_LABEL_STYLE_NAMES)[keyof typeof Y_AXIS_LABEL_STYLE_NAMES];

function richTextMarkupPrefix(styleName: YAxisLabelStyleName): string {
  return `{${styleName}|`;
}

export function buildBoldYAxisLabelFormatter(boldCategory: string): (category: string) => string {
  return (category: string) => {
    const styleName =
      category === boldCategory ? Y_AXIS_LABEL_STYLE_NAMES.bold : Y_AXIS_LABEL_STYLE_NAMES.regular;
    return `${richTextMarkupPrefix(styleName)}${category}}`;
  };
}

export function isBoldYAxisLabel(formattedLabel: string): boolean {
  return formattedLabel.startsWith(richTextMarkupPrefix(Y_AXIS_LABEL_STYLE_NAMES.bold));
}

function buildYAxisLabelRichStyles(
  yAxisCategories: string[],
  yAxisTickLabelStyle: AxisTickLabelStyle | undefined,
) {
  const regular = {
    ...yAxisTickLabelStyle,
    // Set on the labels as well as the theme so the measured font always matches the rendered one.
    fontFamily: getChartFontFamily(),
    width: measureWidestBoldLabel(yAxisCategories, yAxisTickLabelStyle),
    align: 'right' as const,
    // A background makes ECharts size the label by its full fixed-width box rather than by its
    // glyphs, which differ between regular and bold.
    backgroundColor: 'transparent',
  };
  return {
    [Y_AXIS_LABEL_STYLE_NAMES.regular]: regular,
    [Y_AXIS_LABEL_STYLE_NAMES.bold]: { ...regular, fontWeight: BOLD_FONT_WEIGHT },
  };
}

export function buildXAxis(
  props: ForestPlotProps,
  xMin: number,
  xMax: number,
  xTickPositions: number[],
): EChartsOption['xAxis'] {
  // Two tick modes: an empty xTickPositions means the caller did not pin tick
  // values, so we let ECharts pick "nice" round ticks via splitNumber. A non-empty
  // array means tick positions were precomputed (typically from xAxisInterval) and
  // we pin them with customValues so axis ticks align with our gridLineSeries.
  const useCustomTicks = xTickPositions.length > 0;

  // With auto-computed bounds (±maxAbs * 1.1), labels at xMin/xMax clip against the
  // axis-line end -- suppress them in that case. When the consumer sets bounds
  // explicitly, we show every label they asked for.
  const boundsAreExplicit = props.xAxisMin !== undefined && props.xAxisMax !== undefined;

  const bottomXAxis = {
    type: 'value' as const,
    // Ensure axes render above the row-hover axisPointer band
    z: 10,
    min: xMin,
    max: xMax,
    name: props.xAxisTitle,
    nameLocation: 'middle' as const,
    nameGap: AXIS_STYLE.titleGap,
    nameTextStyle: TEXT_STYLE.axisName,
    axisLine: {
      show: true,
      lineStyle: { ...AXIS_STYLE.line, ...props.xAxisLineStyle },
    },
    // splitLine is rendered via gridLineSeries so we control alignment + z-order
    splitLine: { show: false },
    ...(useCustomTicks
      ? { axisTick: { customValues: xTickPositions } }
      : { splitNumber: AXIS_STYLE.valueAxisSplitNumber }),
    axisLabel: {
      ...X_AXIS_LABEL_TEXT_STYLE,
      formatter: (tickValue: number) => tickValue.toFixed(props.xAxisLabelPrecision ?? 2),
      ...(useCustomTicks && { customValues: xTickPositions }),
      ...(!boundsAreExplicit && { showMinLabel: false, showMaxLabel: false }),
      ...props.xAxisTickLabelStyle,
    },
    // x-axis pointer is never used; only the y-axis carries the row-hover band
    axisPointer: { show: false },
  };

  if (props.showXAxisLabelsOnTop) {
    return [
      bottomXAxis,
      {
        ...bottomXAxis,
        position: 'top',
        name: undefined,
        // Top axis carries labels only -- no axis line or ticks
        axisLine: { show: false },
        axisTick: { show: false },
      },
    ];
  }
  return bottomXAxis;
}

export function buildYAxis(
  props: ForestPlotProps,
  yAxisCategories: string[],
  yAxisLabelTooltip: TooltipOption | undefined,
  yAxisLabelFormatter: ((category: string) => string) | undefined,
): EChartsOption['yAxis'] {
  const rowHoverHighlightStyle = props.rowHoverHighlightStyle;
  const yAxisTickLabelStyle = props.yAxisTickLabelStyle;

  return {
    type: 'category',
    // Ensure axes render above the row-hover axisPointer band
    z: 10,
    data: yAxisCategories,
    inverse: true,
    axisTick: { show: false },
    // The zero reference at x=0 is drawn by zeroLineSeries (a custom series), not by the
    // y-axis line. So the y-axis line is hidden by default. When yAxisLineStyle is provided,
    // we show it as a frame line at the left edge -- onZero: false prevents ECharts from
    // collapsing it onto x=0 where it would overlap the zero reference.
    axisLine: props.yAxisLineStyle
      ? { show: true, onZero: false, lineStyle: props.yAxisLineStyle }
      : { show: false },
    triggerEvent: Boolean(yAxisLabelTooltip),
    tooltip: yAxisLabelTooltip ?? { show: false },
    axisLabel: {
      ...Y_AXIS_LABEL_TEXT_STYLE,
      margin: 30,
      ...yAxisTickLabelStyle,
      ...(yAxisLabelFormatter && {
        formatter: yAxisLabelFormatter,
        fontFamily: getChartFontFamily(),
        rich: buildYAxisLabelRichStyles(yAxisCategories, yAxisTickLabelStyle),
      }),
    },
    // splitLine is rendered via gridLineSeries so it aligns with category ticks
    splitLine: { show: false },
    // Row-hover highlight: a line-type axisPointer on the y-axis paints a horizontal
    // band centered on the row tick. lineStyle.width controls the band thickness in
    // pixels (kept smaller than the row pitch so adjacent rows don't overlap).
    axisPointer: rowHoverHighlightStyle
      ? {
          show: true,
          type: 'line' as const,
          triggerEmphasis: false,
          triggerTooltip: false,
          label: { show: false },
          lineStyle: {
            // Default for axisPointer.lineStyle is 'dashed' -- force solid so the
            // band fills continuously across the row instead of showing gaps.
            type: 'solid' as const,
            width: rowHoverHighlightStyle.thickness,
            color: rowHoverHighlightStyle.backgroundColor,
            opacity: rowHoverHighlightStyle.backgroundOpacity,
          },
        }
      : { show: false },
  };
}
