/// <reference types="jest" />

/*
 * Stubs for browser APIs that jsdom lacks or reports as zero. Each function registers
 * beforeEach/afterEach hooks, so call it at the top level of a Jest setup file.
 */

export const MOCK_CLIENT_HEIGHT_PX = 500;
export const MOCK_CLIENT_WIDTH_PX = 100;

export function mockResizeObserver(): void {
  const originalResizeObserver = global.ResizeObserver;

  beforeEach(() => {
    global.ResizeObserver = jest.fn().mockImplementation(() => ({
      observe: jest.fn(),
      unobserve: jest.fn(),
      disconnect: jest.fn(),
    }));
  });

  afterEach(() => {
    global.ResizeObserver = originalResizeObserver;
  });
}

/**
 * Apache ECharts expects a non-zero element size, but jsdom always returns 0.
 * See https://github.com/jsdom/jsdom/issues/2342 and https://github.com/jsdom/jsdom/issues/2310.
 */
export function mockElementClientSize(): void {
  mockPrototypeProperty(window.HTMLElement.prototype, 'clientHeight', () => ({
    configurable: true,
    get: () => MOCK_CLIENT_HEIGHT_PX,
  }));
  mockPrototypeProperty(window.HTMLElement.prototype, 'clientWidth', () => ({
    configurable: true,
    get: () => MOCK_CLIENT_WIDTH_PX,
  }));
}

export function mockSvgGetBBox(): void {
  mockPrototypeProperty(global.SVGElement.prototype, 'getBBox', () => ({
    configurable: true,
    writable: true,
    value: jest.fn().mockReturnValue({ x: 0, y: 0 }),
  }));
}

/**
 * jsdom lacks FontFaceSet, which the comparison tool table awaits before measuring column widths
 * and the charts check before drawing. Stubs it as a set whose fonts have all loaded.
 */
export function mockDocumentFonts(): void {
  mockPrototypeProperty(window.Document.prototype, 'fonts', () => ({
    configurable: true,
    get: () => ({ ready: Promise.resolve(), check: () => true }),
  }));
}

/**
 * The explorers color tokens that charts read from the page, with their explorers values. jsdom
 * loads no stylesheets, so without these each chart reports its tokens as missing.
 */
export const MOCK_CHART_COLOR_TOKENS: Readonly<Record<string, string>> = {
  '--color-gray-1000': '#22252a',
  '--color-gray-700': '#878e95',
  '--color-gray-600': '#aeb5bc',
  '--color-gray-500': '#d0d4d9',
  '--color-gray-200': '#f1f3f5',
  '--color-gray-100': '#fbfbfc',
  '--color-text': '#353a3f',
  '--color-text-secondary': '#4a5056',
  '--color-tooltip': '#63676c',
  '--color-white': '#fff',
};

export function mockChartColorTokens(): void {
  // A spec that sets `@jest-environment node` has no document to set the tokens on.
  if (typeof document === 'undefined') return;
  const rootStyle = () => document.documentElement.style;

  beforeEach(() => {
    Object.entries(MOCK_CHART_COLOR_TOKENS).forEach(([property, value]) =>
      rootStyle().setProperty(property, value),
    );
  });

  afterEach(() => {
    Object.keys(MOCK_CHART_COLOR_TOKENS).forEach((property) =>
      rootStyle().removeProperty(property),
    );
  });
}

function mockPrototypeProperty(
  prototype: object,
  property: string,
  createDescriptor: () => PropertyDescriptor,
): void {
  const originalDescriptor = Object.getOwnPropertyDescriptor(prototype, property);

  beforeEach(() => {
    Object.defineProperty(prototype, property, createDescriptor());
  });

  afterEach(() => {
    if (originalDescriptor) {
      Object.defineProperty(prototype, property, originalDescriptor);
    } else {
      Reflect.deleteProperty(prototype, property);
    }
  });
}
