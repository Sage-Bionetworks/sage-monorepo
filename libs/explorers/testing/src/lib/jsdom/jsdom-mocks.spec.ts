import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  MOCK_CHART_COLOR_TOKENS,
  MOCK_CLIENT_HEIGHT_PX,
  MOCK_CLIENT_WIDTH_PX,
  mockChartColorTokens,
  mockDocumentFonts,
  mockElementClientSize,
  mockResizeObserver,
  mockSvgGetBBox,
} from './jsdom-mocks';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';
const EXPLORERS_COLOR_VARIABLES_PATH = resolve(
  __dirname,
  '../../../../styles/src/lib/_variables.scss',
);

// Reads `name: #hex` entries, and `name: map.get($main-colors, 'other')` aliases of them.
function readExplorersColorVariables(): Record<string, string> {
  const scss = readFileSync(EXPLORERS_COLOR_VARIABLES_PATH, 'utf8');
  const colors: Record<string, string> = {};
  for (const [, name, hex] of scss.matchAll(/^\s*([\w-]+):\s*(#[\da-f]+),/gim)) {
    colors[name] = hex.toLowerCase();
  }
  for (const [, name, alias] of scss.matchAll(
    /^\s*([\w-]+):\s*map\.get\(\$main-colors, '([\w-]+)'\),/gm,
  )) {
    colors[name] = colors[alias];
  }
  return colors;
}

describe('jsdom mocks', () => {
  describe('with mockChartColorTokens', () => {
    mockChartColorTokens();

    it('should mock each chart color token with its explorers value', () => {
      const explorersColors = readExplorersColorVariables();

      Object.entries(MOCK_CHART_COLOR_TOKENS).forEach(([property, value]) =>
        expect([property, value]).toEqual([
          property,
          explorersColors[property.replace(/^--color-/, '')],
        ]),
      );
    });

    it('should give each chart color token its value on the page', () => {
      const rootStyle = getComputedStyle(document.documentElement);

      Object.entries(MOCK_CHART_COLOR_TOKENS).forEach(([property, value]) =>
        expect(rootStyle.getPropertyValue(property)).toBe(value),
      );
    });
  });

  describe('with mockElementClientSize', () => {
    mockElementClientSize();

    it('should report the mocked client size as numbers', () => {
      const element = document.createElement('div');

      expect(element.clientHeight).toBe(MOCK_CLIENT_HEIGHT_PX);
      expect(element.clientWidth).toBe(MOCK_CLIENT_WIDTH_PX);
    });
  });

  describe('with mockSvgGetBBox', () => {
    mockSvgGetBBox();

    it('should stub getBBox on SVG elements', () => {
      const svgElement = document.createElementNS(SVG_NAMESPACE, 'rect') as SVGGraphicsElement;

      expect(svgElement.getBBox()).toEqual({ x: 0, y: 0 });
    });
  });

  describe('with mockResizeObserver', () => {
    mockResizeObserver();

    it('should provide a ResizeObserver', () => {
      const observer = new ResizeObserver(() => undefined);

      expect(() => observer.observe(document.body)).not.toThrow();
    });
  });

  describe('with mockDocumentFonts', () => {
    mockDocumentFonts();

    it('should provide fonts that have all loaded', async () => {
      await expect(document.fonts.ready).resolves.toBeUndefined();
      expect(document.fonts.check('12px sans-serif')).toBe(true);
    });
  });

  describe('after the mocked tests', () => {
    it('should restore jsdom client size and remove the stubs', () => {
      const element = document.createElement('div');

      expect(element.clientHeight).toBe(0);
      expect(element.clientWidth).toBe(0);
      expect('getBBox' in document.createElementNS(SVG_NAMESPACE, 'rect')).toBe(false);
      expect(typeof ResizeObserver).toBe('undefined');
      expect(document.fonts).toBeUndefined();
    });
  });
});
