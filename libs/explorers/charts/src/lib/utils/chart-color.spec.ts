import { MOCK_CHART_COLOR_TOKENS } from '@sagebionetworks/explorers/testing/jsdom';
import { ChartColorResolver } from './chart-color';

const tooltipProperty = '--color-tooltip';
const tooltipColor = MOCK_CHART_COLOR_TOKENS[tooltipProperty];
const tooltipToken = `var(${tooltipProperty})`;
const missingProperty = '--color-not-defined';
const missingToken = `var(${missingProperty})`;
const plainColor = '#8b8ad1';

describe('ChartColorResolver', () => {
  let colorResolver: ChartColorResolver;

  beforeEach(() => {
    colorResolver = new ChartColorResolver();
  });

  describe('resolve', () => {
    it("uses the token's value on the page", () => {
      expect(colorResolver.resolve(tooltipToken)).toBe(tooltipColor);
    });

    it('keeps a color that names no token', () => {
      expect(colorResolver.resolve(plainColor)).toBe(plainColor);
    });

    it('leaves a token with no value unset and reports it', () => {
      expect(colorResolver.resolve(missingToken)).toBeUndefined();
      expect(colorResolver.takeUnresolvedProperties()).toEqual([missingProperty]);
    });

    it("leaves a var() color it can't read unset and reports it", () => {
      const tokenWithFallback = `var(${tooltipProperty}, ${plainColor})`;
      expect(colorResolver.resolve(tokenWithFallback)).toBeUndefined();
      expect(colorResolver.takeUnresolvedProperties()).toEqual([tokenWithFallback]);
    });

    it('reports each token with no value once', () => {
      colorResolver.resolve(missingToken);
      colorResolver.takeUnresolvedProperties();
      colorResolver.resolve(missingToken);
      expect(colorResolver.takeUnresolvedProperties()).toEqual([]);
    });
  });

  describe('resolveAll', () => {
    it('resolves tokens in nested objects and arrays', () => {
      const option = {
        tooltip: { backgroundColor: tooltipToken },
        series: [{ itemStyle: { color: tooltipToken } }, { itemStyle: { color: plainColor } }],
      };

      expect(colorResolver.resolveAll(option)).toEqual({
        tooltip: { backgroundColor: tooltipColor },
        series: [{ itemStyle: { color: tooltipColor } }, { itemStyle: { color: plainColor } }],
      });
    });

    it('leaves the original value unchanged', () => {
      const option = { tooltip: { backgroundColor: tooltipToken } };

      colorResolver.resolveAll(option);

      expect(option.tooltip.backgroundColor).toBe(tooltipToken);
    });

    it('keeps functions and class instances as they are', () => {
      const formatter = (value: number) => `${value}`;
      const date = new Date(0);

      const resolved = colorResolver.resolveAll({ formatter, date });

      expect(resolved.formatter).toBe(formatter);
      expect(resolved.date).toBe(date);
    });

    it('reports the tokens with no value', () => {
      colorResolver.resolveAll({ color: missingToken, backgroundColor: tooltipToken });
      expect(colorResolver.takeUnresolvedProperties()).toEqual([missingProperty]);
    });
  });
});
