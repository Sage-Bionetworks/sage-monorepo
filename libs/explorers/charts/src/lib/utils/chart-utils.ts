import * as echarts from 'echarts';
import { ECharts, EChartsOption } from 'echarts';
import { GRAY_BACKGROUND_COLOR } from '../constants';
import { getChartFontFamily } from './chart-font';

// Chart must have initial height to be visible
export function ensureChartDomHasHeight(
  chartDom: HTMLDivElement | HTMLCanvasElement,
  initialHeight = '350px',
) {
  const computedHeight = window.getComputedStyle(chartDom, null).getPropertyValue('height');
  const inlineHeight = chartDom.style.height;
  if (!computedHeight || computedHeight === '0px' || !inlineHeight || inlineHeight === '0px') {
    chartDom.style.height = initialHeight;
  }
}

export interface InitializedChart {
  chart: ECharts;
  resizeObserver: ResizeObserver;
}

/** Release the result with disposeChart, so the resize observer stops with the chart. */
export function initChart(
  chartDom: HTMLDivElement | HTMLCanvasElement,
  initialHeight = '350px',
): InitializedChart {
  ensureChartDomHasHeight(chartDom, initialHeight);
  // A theme default, unlike an option, survives each chart's setOption(option, true) reset.
  const chart = echarts.init(chartDom, { textStyle: { fontFamily: getChartFontFamily() } });
  const resizeObserver = resizeChartOnWindowResize(chartDom, chart);
  return { chart, resizeObserver };
}

// The observer is disconnected first: removing the chart's element resizes it, and a resize
// reaching an already disposed chart makes ECharts warn that the instance has been disposed.
export function disposeChart(chart?: ECharts, resizeObserver?: ResizeObserver) {
  resizeObserver?.disconnect();
  chart?.dispose();
}

// ensure chart resizes -- see https://github.com/apache/echarts/issues/17428#issuecomment-1723693844
// if there are issues in the future, check ngx-echarts: https://github.com/xieziyu/ngx-echarts/blob/master/projects/ngx-echarts/src/lib/ngx-echarts.directive.ts
export function resizeChartOnWindowResize(
  chartDom: HTMLDivElement | HTMLCanvasElement,
  chart: ECharts,
): ResizeObserver {
  const resizeObserver = new ResizeObserver(() => {
    chart.resize();
  });
  resizeObserver.observe(chartDom);
  return resizeObserver;
}

// echarts.init marks the chart's element with this attribute
const ECHARTS_INSTANCE_ATTRIBUTE = '_echarts_instance_';

/**
 * Draws the chart that owns `canvas` at `pixelRatio`, for `DomCaptureOptions.renderCanvas`, so a
 * captured image of the chart stays sharp above the screen's pixel ratio. Returns `undefined` for a
 * canvas that no chart owns.
 */
export function renderChartCanvas(
  canvas: HTMLCanvasElement,
  pixelRatio: number,
): HTMLCanvasElement | undefined {
  const chartDom = canvas.closest<HTMLElement>(`[${ECHARTS_INSTANCE_ATTRIBUTE}]`);
  const chart = chartDom ? echarts.getInstanceByDom(chartDom) : undefined;
  if (!chartDom || !chart) return undefined;
  // renderToCanvas draws all of the chart's layers, so any other layer's canvas is left empty
  return chartDom.querySelector('canvas') === canvas
    ? chart.renderToCanvas({ pixelRatio })
    : Object.assign(document.createElement('canvas'), { width: 0, height: 0 });
}

export function setNoDataOption(chart: ECharts, noDataStyle: 'textOnly' | 'grayBackground') {
  const noDataStyleOptions = {
    textOnly: {
      text: 'No data is currently available.',
      textColor: 'rgb(174, 181, 188)',
      backgroundColor: 'transparent',
    },
    grayBackground: {
      text: 'Data unavailable',
      textColor: '#4A5056',
      backgroundColor: GRAY_BACKGROUND_COLOR,
    },
  };

  const noDataOptions: EChartsOption = {
    backgroundColor: noDataStyleOptions[noDataStyle].backgroundColor,
    title: {
      text: noDataStyleOptions[noDataStyle].text,
      left: 'center',
      top: 'middle',
      textStyle: {
        color: noDataStyleOptions[noDataStyle].textColor,
        fontStyle: 'italic',
        fontWeight: 400,
        fontSize: 18,
      },
    },
    aria: {
      enabled: true,
      label: {
        description: noDataStyleOptions[noDataStyle].text,
      },
    },
  };

  // notMerge must be set to true to override any existing options set on the chart
  chart.setOption(noDataOptions, true);
}

/**
 * Measures the rendered width of text using canvas context.
 *
 * @param text - The text to measure
 * @param font - CSS font specification (e.g., "16px Arial", "bold 14px sans-serif")
 * @returns The width in pixels, or a fallback estimate if canvas is not available
 */
export function getTextWidth(text: string, font: string): number {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');

  if (!context) {
    return text.length * 8;
  }

  context.font = font;
  return context.measureText(text).width;
}
