/**
 * @jest-environment node
 */
import { ChartColorResolver } from './chart-color';

const tooltipToken = 'var(--color-tooltip)';
const plainColor = '#8b8ad1';

describe('ChartColorResolver outside a browser', () => {
  it('leaves token colors unset without reporting them', () => {
    const colors = new ChartColorResolver();

    expect(colors.resolveAll({ backgroundColor: tooltipToken, color: plainColor })).toEqual({
      backgroundColor: undefined,
      color: plainColor,
    });
    expect(colors.takeUnresolvedProperties()).toEqual([]);
  });
});
