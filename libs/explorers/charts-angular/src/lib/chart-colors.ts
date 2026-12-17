import { ChartColorResolver } from '@sagebionetworks/explorers/charts';
import { Logger } from '@sagebionetworks/web-shared/angular/logger';

/**
 * Sentry warning for chart color tokens that have no value on the page. The chart still draws, but
 * leaves each of those colors unset, so ECharts uses its own default for it.
 */
export const UNRESOLVED_CHART_COLORS_MESSAGE = 'Chart color tokens have no value on the page';

/** Warns once about each chart color token that had no value on the page since the last call. */
export function reportUnresolvedColors(
  colorResolver: ChartColorResolver | undefined,
  logger: Logger,
): void {
  const properties = colorResolver?.takeUnresolvedProperties() ?? [];
  if (properties.length) logger.warn(UNRESOLVED_CHART_COLORS_MESSAGE, { properties });
}
