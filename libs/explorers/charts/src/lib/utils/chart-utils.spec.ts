import { ECharts } from 'echarts';
import { disposeChart, initChart } from './chart-utils';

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
