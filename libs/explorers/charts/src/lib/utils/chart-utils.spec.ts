import { ECharts } from 'echarts';
import { GRAY_BACKGROUND_OPACITY } from '../constants';
import { ChartColorResolver } from './chart-color';
import { disposeChart, initChart, setNoDataOption } from './chart-utils';

describe('initChart', () => {
  it('observes the chart element so the chart follows its size', () => {
    const chartDom = document.createElement('div');

    const { chart, resizeObserver } = initChart(chartDom);

    expect(resizeObserver.observe).toHaveBeenCalledWith(chartDom);
    chart.dispose();
  });
});

describe('disposeChart', () => {
  const chart = { dispose: jest.fn() } as unknown as ECharts;
  const resizeObserver = { disconnect: jest.fn() } as unknown as ResizeObserver;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stops resizing the chart before disposing it', () => {
    disposeChart(chart, resizeObserver);

    const [disconnectOrder] = jest.mocked(resizeObserver.disconnect).mock.invocationCallOrder;
    const [disposeOrder] = jest.mocked(chart.dispose).mock.invocationCallOrder;
    expect(disconnectOrder).toBeLessThan(disposeOrder);
  });

  it('does nothing when the chart was never initialized', () => {
    expect(() => disposeChart(undefined, undefined)).not.toThrow();
  });
});

describe('setNoDataOption', () => {
  const grayProperty = '--color-gray-600';
  const grayRgb = '174,181,188';

  beforeEach(() => document.documentElement.style.setProperty(grayProperty, '#aeb5bc'));
  afterEach(() => document.documentElement.style.removeProperty(grayProperty));

  it('fills a gray background with the gray color at the gray background opacity', () => {
    const chart = { setOption: jest.fn() } as unknown as ECharts;

    setNoDataOption(chart, 'grayBackground', new ChartColorResolver());

    const [option] = jest.mocked(chart.setOption).mock.calls[0];
    expect(option).toMatchObject({
      backgroundColor: `rgba(${grayRgb},${GRAY_BACKGROUND_OPACITY})`,
    });
  });
});
