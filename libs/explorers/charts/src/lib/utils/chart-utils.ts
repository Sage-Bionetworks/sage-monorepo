import * as echarts from 'echarts';
import { ECharts, EChartsOption } from 'echarts';
import {
  GRAY_BACKGROUND_COLOR,
  GRAY_BACKGROUND_OPACITY,
  NO_DATA_GRAY_BACKGROUND_TEXT_COLOR,
  NO_DATA_TEXT_COLOR,
} from '../constants';
import { ChartColorResolver } from './chart-color';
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

export function setNoDataOption(
  chart: ECharts,
  noDataStyle: 'textOnly' | 'grayBackground',
  colorResolver: ChartColorResolver,
) {
  const grayBackgroundColor = colorResolver.resolve(GRAY_BACKGROUND_COLOR);
  const noDataStyleOptions = {
    textOnly: {
      text: 'No data is currently available.',
      textColor: NO_DATA_TEXT_COLOR,
      backgroundColor: 'transparent',
    },
    grayBackground: {
      text: 'Data unavailable',
      textColor: NO_DATA_GRAY_BACKGROUND_TEXT_COLOR,
      backgroundColor:
        grayBackgroundColor &&
        echarts.color.modifyAlpha(grayBackgroundColor, GRAY_BACKGROUND_OPACITY),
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
  chart.setOption(colorResolver.resolveAll(noDataOptions), true);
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
