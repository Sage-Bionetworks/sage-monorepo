import { ECharts } from 'echarts';
import { DARK_TOOLTIP } from '../constants';
import { AxisTickLabelStyle, TooltipStyle } from '../models';
import { TooltipOption, TooltipPositionCallback } from '../types';
import {
  buildTooltip,
  getViewportBoundsInChart,
  PIN_ABOVE_TOOLTIP_HOST,
  placeAboveWithinBounds,
  TOOLTIP_NOTCH_OFFSET_PROPERTY,
  TooltipAnchor,
} from '../utils/tooltip-utils';
import { isBoldYAxisLabel, measureYAxisLabelWidths, YAxisLabelWidths } from './forest-plot-axis';

export type LabelRect = NonNullable<Parameters<TooltipPositionCallback>[3]>;

/**
 * Chart-level tooltip options for a chart with y-axis label tooltips. ECharts rewrites the
 * tooltip's inline style, which holds the notch offset, on every pointer move. With a transition it
 * also throttles the position callback that sets the offset again, so the notch would flicker back
 * to the middle; a zero transition makes ECharts call it right after every rewrite.
 */
export const Y_AXIS_LABEL_TOOLTIP_HOST: TooltipOption = {
  ...PIN_ABOVE_TOOLTIP_HOST,
  transitionDuration: 0,
};

/**
 * Point above the middle of a y-axis label's text. A label's rect can be wider than its text,
 * since rich-text labels share the widest label's width; the text is right-aligned in it.
 */
export function computeYAxisLabelTooltipAnchor(
  labelRect: LabelRect,
  labelTextWidth: number | undefined,
): TooltipAnchor {
  const textWidth = Math.min(labelTextWidth ?? labelRect.width, labelRect.width);
  return { x: labelRect.x + labelRect.width - textWidth / 2, y: labelRect.y };
}

// Positions from the hovered label rather than the pointer, so the tooltip stays put while the
// pointer moves within the label. The tooltip is appended to the body, so only the browser window
// can cut it off.
function buildYAxisLabelTooltipPosition(
  labelWidths: Map<string, YAxisLabelWidths> | undefined,
  chart: ECharts,
): TooltipPositionCallback {
  return (point, params, tooltipElement, labelRect, size) => {
    const label = Array.isArray(params) ? params[0] : params;
    const widths = labelWidths?.get(String(label.value));
    const textWidth =
      widths && (isBoldYAxisLabel(String(label.name)) ? widths.bold : widths.regular);
    const anchor = labelRect
      ? computeYAxisLabelTooltipAnchor(labelRect, textWidth)
      : { x: point[0], y: point[1] };
    const placement = placeAboveWithinBounds(
      anchor,
      size.contentSize,
      getViewportBoundsInChart(chart),
    );
    if (tooltipElement instanceof HTMLElement) {
      // The notch is positioned from inside the tooltip's left border.
      const notchOffset = placement.notchOffset - tooltipElement.clientLeft;
      tooltipElement.style.setProperty(TOOLTIP_NOTCH_OFFSET_PROPERTY, `${notchOffset}px`);
    }
    return [placement.left, placement.top];
  };
}

/**
 * Tooltip for the y-axis labels, pinned above the hovered label with its notch pointing at the
 * label's text. The chart's top-level tooltip must include Y_AXIS_LABEL_TOOLTIP_HOST.
 */
export function buildYAxisLabelTooltip(
  yAxisCategories: string[],
  tooltipStyle: TooltipStyle | undefined,
  yAxisLabelTooltipFormatter: (category: string) => string,
  yAxisTickLabelStyle: AxisTickLabelStyle | undefined,
  chart: ECharts,
): TooltipOption {
  return {
    ...buildTooltip(DARK_TOOLTIP, { ...tooltipStyle, pinAbove: true }),
    show: true,
    position: buildYAxisLabelTooltipPosition(
      measureYAxisLabelWidths(yAxisCategories, yAxisTickLabelStyle),
      chart,
    ),
    // ECharts passes the formatted label as `name` (rich-text markup such as `{bold|ACC}` when a
    // label formatter is set) and the raw category as `value`.
    formatter: (params) => {
      const label = Array.isArray(params) ? params[0] : params;
      return yAxisLabelTooltipFormatter(String(label.value));
    },
  };
}
