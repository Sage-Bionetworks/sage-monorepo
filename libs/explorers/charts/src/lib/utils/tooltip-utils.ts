import { ECharts } from 'echarts';
import { TooltipStyle } from '../models';
import { TooltipOption, TooltipPositionCallback } from '../types';

/**
 * Class on a pinned-above tooltip. Apps that show pinned-above tooltips (TooltipStyle.pinAbove, or
 * forest plot y-axis label tooltips) must load the explorers styles, which draw the notch for this
 * class in the color of TOOLTIP_NOTCH_COLOR_PROPERTY. A tooltip that doesn't set the color has no
 * visible notch.
 */
export const TOOLTIP_NOTCH_CLASS = 'explorers-chart-tooltip-notch';
export const TOOLTIP_NOTCH_COLOR_PROPERTY = '--explorers-chart-tooltip-notch-color';
/**
 * Distance from the inner edge of the tooltip's left border to its notch, in pixels. Defaults to
 * the middle.
 */
export const TOOLTIP_NOTCH_OFFSET_PROPERTY = '--explorers-chart-tooltip-notch-offset';

// Distance from the hovered element to the bottom of the tooltip box. It must exceed the
// stylesheet's notch height so the notch tip stops just short of the element.
export const PIN_ABOVE_GAP_PX = 9;

// Space kept between a tooltip and the left and right edges of the browser window.
export const TOOLTIP_VIEWPORT_MARGIN_PX = 8;

export type TooltipAnchor = { x: number; y: number };

export type HorizontalBounds = { left: number; right: number };

export type PinnedAboveTooltipPlacement = {
  left: number;
  top: number;
  notchOffset: number;
};

function pinnedAboveTop(anchorY: number, contentHeight: number): number {
  return anchorY - contentHeight - PIN_ABOVE_GAP_PX;
}

// Centers the tooltip above the hovered element, or above the pointer when there is no element.
// It's a function rather than ECharts' 'top' because a string position adds ECharts' own arrow,
// which the stylesheet's notch replaces.
export const pinAbovePosition: TooltipPositionCallback = (point, _params, _dom, rect, size) => {
  const [contentWidth, contentHeight] = size.contentSize;
  const anchorX = rect ? rect.x + rect.width / 2 : point[0];
  const anchorY = rect ? rect.y : point[1];
  return [anchorX - contentWidth / 2, pinnedAboveTop(anchorY, contentHeight)];
};

/**
 * Centers the tooltip above the anchor, then shifts it sideways as little as needed to keep it
 * within the bounds, starting from the left bound when it is wider than them. The notch offset,
 * from the tooltip's left edge, keeps the notch pointing at the anchor after the shift.
 */
export function placeAboveWithinBounds(
  anchor: TooltipAnchor,
  [contentWidth, contentHeight]: [number, number],
  bounds: HorizontalBounds,
): PinnedAboveTooltipPlacement {
  const left = Math.max(
    bounds.left,
    Math.min(anchor.x - contentWidth / 2, bounds.right - contentWidth),
  );
  return {
    left,
    top: pinnedAboveTop(anchor.y, contentHeight),
    notchOffset: anchor.x - left,
  };
}

/**
 * The browser window's width, less TOOLTIP_VIEWPORT_MARGIN_PX on each side, in the coordinates
 * ECharts uses for a tooltip position: pixels from the left edge of the chart's zrender viewport
 * root, which sits inside the chart element's padding and border.
 */
export function getViewportBoundsInChart(chart: ECharts): HorizontalBounds {
  const viewportRootLeft = chart.getZr().painter.getViewportRoot().getBoundingClientRect().left;
  return {
    left: TOOLTIP_VIEWPORT_MARGIN_PX - viewportRootLeft,
    right: document.documentElement.clientWidth - TOOLTIP_VIEWPORT_MARGIN_PX - viewportRootLeft,
  };
}

/**
 * ECharts reads these only from a chart's top-level tooltip, so a chart whose axis or series
 * tooltips are pinned above sets them there. Appending the tooltip to the body keeps it from being
 * clipped by its container.
 */
export const PIN_ABOVE_TOOLTIP_HOST: TooltipOption = {
  appendTo: 'body',
  className: TOOLTIP_NOTCH_CLASS,
};

// Turning off `confine` keeps the tooltip on the hovered element instead of being pushed inside
// the chart.
const PIN_ABOVE_TOOLTIP: TooltipOption = {
  ...PIN_ABOVE_TOOLTIP_HOST,
  position: pinAbovePosition,
  confine: false,
};

function buildExtraCssText(base: TooltipOption, style: TooltipStyle): string | undefined {
  const notchColor = style.backgroundColor ?? base.backgroundColor;
  const declarations = [
    // Appended after the base CSS so it overrides any text-align already there.
    style.textAlign && `text-align: ${style.textAlign};`,
    style.pinAbove && notchColor && `${TOOLTIP_NOTCH_COLOR_PROPERTY}: ${notchColor};`,
  ].filter(Boolean);
  if (!declarations.length) return base.extraCssText;
  return [base.extraCssText, ...declarations].filter(Boolean).join(' ');
}

function buildTextStyle(base: TooltipOption, style: TooltipStyle): TooltipOption['textStyle'] {
  return {
    ...base.textStyle,
    ...(style.color !== undefined && { color: style.color }),
    ...(style.lineHeight !== undefined && { lineHeight: style.lineHeight }),
  };
}

// Merges TooltipStyle overrides onto a base tooltip config. Fields not present
// on `style` fall through, so callers only need to specify what they want to
// change (e.g. just backgroundColor) and everything else (confine, extraCssText,
// max-width, etc.) is inherited from `base`.
export function buildTooltip(base: TooltipOption, style: TooltipStyle | undefined): TooltipOption {
  if (!style) return base;
  return {
    ...base,
    ...(style.backgroundColor !== undefined && { backgroundColor: style.backgroundColor }),
    ...(style.borderColor !== undefined && { borderColor: style.borderColor }),
    ...(style.padding !== undefined && { padding: style.padding }),
    ...(style.borderRadius !== undefined && { borderRadius: style.borderRadius }),
    textStyle: buildTextStyle(base, style),
    ...(style.pinAbove && PIN_ABOVE_TOOLTIP),
    extraCssText: buildExtraCssText(base, style),
  };
}
