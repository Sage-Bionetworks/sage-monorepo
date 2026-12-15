import { ChartColorResolver } from './chart-color';

const tooltipProperty = '--color-tooltip';
const tooltipColor = '#63676c';
const tooltipToken = `var(${tooltipProperty})`;
const missingProperty = '--color-not-defined';
const missingToken = `var(${missingProperty})`;
const plainColor = '#8b8ad1';

describe('ChartColorResolver', () => {
  let colors: ChartColorResolver;

  beforeEach(() => {
    colors = new ChartColorResolver();
    document.documentElement.style.setProperty(tooltipProperty, tooltipColor);
  });

  afterEach(() => document.documentElement.style.removeProperty(tooltipProperty));

  describe('resolve', () => {
    it("uses the token's value on the page", () => {
      expect(colors.resolve(tooltipToken)).toBe(tooltipColor);
    });

    it('keeps a color that names no token', () => {
      expect(colors.resolve(plainColor)).toBe(plainColor);
    });

    it('leaves a token with no value unset and reports it', () => {
      expect(colors.resolve(missingToken)).toBeUndefined();
      expect(colors.takeUnresolvedProperties()).toEqual([missingProperty]);
    });

    it('reports each token with no value once', () => {
      colors.resolve(missingToken);
      colors.takeUnresolvedProperties();
      colors.resolve(missingToken);
      expect(colors.takeUnresolvedProperties()).toEqual([]);
    });
  });

  describe('resolveAll', () => {
    it('resolves tokens in nested objects and arrays', () => {
      const option = {
        tooltip: { backgroundColor: tooltipToken },
        series: [{ itemStyle: { color: tooltipToken } }, { itemStyle: { color: plainColor } }],
      };

      expect(colors.resolveAll(option)).toEqual({
        tooltip: { backgroundColor: tooltipColor },
        series: [{ itemStyle: { color: tooltipColor } }, { itemStyle: { color: plainColor } }],
      });
    });

    it('leaves the original value unchanged', () => {
      const option = { tooltip: { backgroundColor: tooltipToken } };

      colors.resolveAll(option);

      expect(option.tooltip.backgroundColor).toBe(tooltipToken);
    });

    it('keeps functions and class instances as they are', () => {
      const formatter = (value: number) => `${value}`;
      const date = new Date(0);

      const resolved = colors.resolveAll({ formatter, date });

      expect(resolved.formatter).toBe(formatter);
      expect(resolved.date).toBe(date);
    });

    it('reports the tokens with no value', () => {
      colors.resolveAll({ color: missingToken, backgroundColor: tooltipToken });
      expect(colors.takeUnresolvedProperties()).toEqual([missingProperty]);
    });
  });
});
