import type { TooltipOption } from './types';

export const DEFAULT_POINT_SIZE = 18;
export const DEFAULT_COLOR = '#8b8ad1';
/** Always drawn at `GRAY_BACKGROUND_OPACITY`: the token is the full-strength gray. */
export const GRAY_BACKGROUND_COLOR = 'var(--color-gray-600)';
// About 10%: a whole step of 8-bit alpha (0x1A), which a canvas draws without rounding.
export const GRAY_BACKGROUND_OPACITY = 0x1a / 255;
// TODO: confirm this near-gray with design (EX-368)
export const BOXPLOT_BOX_BORDER_COLOR = 'var(--color-gray-600)';
export const NO_DATA_TEXT_COLOR = 'var(--color-gray-600)';
export const NO_DATA_GRAY_BACKGROUND_TEXT_COLOR = 'var(--color-text-secondary)';
export const Y_AXIS_TICK_LABELS_MAX_WIDTH = 80;
export const CAPPED_POINT_SYMBOL = 'path://M0,0 L11,13 L5.5,13 L0,6.5 L-5.5,13 L-11,13 Z';
export const CAPPED_POINT_SYMBOL_SIZE = 12;
export const CAPPED_POINT_SPACING_PX = 15;
export const CAPPED_POINT_SERIES_NAME_SUFFIX = ' above y-axis max';
export const AUTO_Y_AXIS_MARGIN = '5%';
export const BOXPLOT_MIN_BOX_WIDTH_PX = 7;
export const BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX = 115;

export const DARK_TOOLTIP: TooltipOption = {
  confine: true,
  position: 'top',
  backgroundColor: 'var(--color-tooltip)',
  borderColor: 'transparent',
  textStyle: { color: 'white' },
  extraCssText:
    'opacity: 1 !important; width: auto; max-width: 300px; white-space: pre-wrap; text-align: center;',
};

export const LIGHT_TOOLTIP: TooltipOption = {
  ...DARK_TOOLTIP,
  backgroundColor: 'white',
  borderRadius: 0,
  textStyle: { color: 'var(--color-gray-1000)' },
};
