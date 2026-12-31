import {
  MOCK_CLIENT_HEIGHT_PX,
  MOCK_CLIENT_WIDTH_PX,
  mockDocumentFonts,
  mockElementClientSize,
  mockRangeClientRects,
  mockResizeObserver,
  mockSvgGetBBox,
} from './jsdom-mocks';

const SVG_NAMESPACE = 'http://www.w3.org/2000/svg';

describe('jsdom mocks', () => {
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

  describe('with mockRangeClientRects', () => {
    mockRangeClientRects();

    it('should report that a range renders no lines', () => {
      const range = document.createRange();
      range.selectNodeContents(document.body);

      expect(range.getClientRects()).toEqual([]);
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
      expect('getClientRects' in document.createRange()).toBe(false);
    });
  });
});
