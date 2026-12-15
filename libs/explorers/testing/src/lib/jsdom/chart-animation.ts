/// <reference types="jest" />
import type * as Echarts from 'echarts';

/**
 * jsdom plays each Apache ECharts entry animation in real time, about 1 s per chart, and zone-based
 * tests wait for every animation frame in `fixture.whenStable()`. Turns the animation off through
 * each chart's theme, which ECharts applies wherever an option leaves `animation` unset. A chart
 * created with a registered theme name keeps its animation.
 */
export function disableChartAnimation(): void {
  // Required here rather than imported, so setup files that don't call this don't load ECharts.
  const echarts = jest.requireActual<typeof Echarts>('echarts');
  const originalInit = echarts.init;
  let initSpy: jest.SpyInstance | undefined;

  beforeEach(() => {
    initSpy = jest
      .spyOn(echarts, 'init')
      .mockImplementation((dom, theme, opts) =>
        originalInit(dom, typeof theme === 'string' ? theme : { ...theme, animation: false }, opts),
      );
  });

  afterEach(() => {
    initSpy?.mockRestore();
  });
}
