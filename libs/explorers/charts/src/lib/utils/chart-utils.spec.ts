import { ECharts } from 'echarts';
import { disposeChart, initChart, renderChartCanvas } from './chart-utils';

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

describe('renderChartCanvas', () => {
  const capturePixelRatio = 4;
  const chartWidthPx = 200;
  const chartHeightPx = 100;

  function initSizedChart() {
    const chartDom = document.createElement('div');
    chartDom.style.width = `${chartWidthPx}px`;
    chartDom.style.height = `${chartHeightPx}px`;
    document.body.appendChild(chartDom);
    const { chart } = initChart(chartDom);
    chart.setOption({ xAxis: { type: 'category', data: ['TT'] }, yAxis: {}, series: [] });
    return { chart, chartDom };
  }

  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('draws the chart that owns the canvas at the given pixel ratio', () => {
    const { chart, chartDom } = initSizedChart();
    const chartCanvas = chartDom.querySelector('canvas') as HTMLCanvasElement;

    const rendered = renderChartCanvas(chartCanvas, capturePixelRatio);

    expect(rendered?.width).toBe(chartWidthPx * capturePixelRatio);
    expect(rendered?.height).toBe(chartHeightPx * capturePixelRatio);
    chart.dispose();
  });

  it('leaves the canvas of another chart layer empty, since the first layer carries the drawing', () => {
    const { chart, chartDom } = initSizedChart();
    const extraLayerCanvas = document.createElement('canvas');
    chartDom.querySelector('canvas')?.after(extraLayerCanvas);

    const rendered = renderChartCanvas(extraLayerCanvas, capturePixelRatio);

    expect(rendered?.width).toBe(0);
    expect(rendered?.height).toBe(0);
    chart.dispose();
  });

  it('leaves a canvas that no chart owns as it is', () => {
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);

    expect(renderChartCanvas(canvas, capturePixelRatio)).toBeUndefined();
  });
});
