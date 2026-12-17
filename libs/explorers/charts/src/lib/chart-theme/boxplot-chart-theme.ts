import type { SeriesOption } from 'echarts';
import {
  BOXPLOT_BOX_BORDER_COLOR,
  DARK_TOOLTIP,
  GRAY_BACKGROUND_COLOR,
  GRAY_BACKGROUND_OPACITY,
  LIGHT_TOOLTIP,
  Y_AXIS_TICK_LABELS_MAX_WIDTH,
} from '../constants';
import { BoxplotChartTheme } from '../models/boxplot';
import { ChartStyle } from '../models/chart';
import { grayGridBaseChartTheme, minimalBaseChartTheme } from './base-theme';

export const minimalBoxplotChartTheme: BoxplotChartTheme = {
  ...minimalBaseChartTheme,
  boxplotItemStyle: {
    borderColor: BOXPLOT_BOX_BORDER_COLOR,
    borderWidth: 2,
    color: 'transparent',
  },
  titleTextStyle: {
    fontWeight: 700,
    fontSize: '18px',
    color: 'black',
  },
  xAxisLabelTextStyle: {
    color: 'black',
    fontWeight: 'bold',
    fontSize: '14px',
  },
  yAxisTitleTextStyle: {
    fontWeight: 700,
    fontSize: '18px',
    color: 'black',
  },
  yAxisSplitLine: { show: false },
  yAxisTickLabelMaxWidth: Y_AXIS_TICK_LABELS_MAX_WIDTH,
  tooltip: DARK_TOOLTIP,
  grid: {
    // The total left margin for the y-axis. Use a hardcoded value to ensure y-axis labels and plot areas
    // are aligned across multiple charts. ECharts' `containLabel: true` will shift the plot area if tick
    // labels or axis names change, so it can't guarantee cross-chart alignment.
    left: Y_AXIS_TICK_LABELS_MAX_WIDTH + 18,
    right: 20,
    containLabel: false,
  },
};

export const grayGridBoxplotChartTheme: BoxplotChartTheme = {
  ...minimalBoxplotChartTheme,
  ...grayGridBaseChartTheme,
  getBoxplotMarkArea: (xAxisCategories: string[]) => {
    const markArea: SeriesOption['markArea'] = {
      itemStyle: { color: GRAY_BACKGROUND_COLOR, opacity: GRAY_BACKGROUND_OPACITY },
      data: xAxisCategories.map((_, idx) => {
        const spacing = 0.4;
        const pcIndex = idx + 1;
        return [{ xAxis: pcIndex - spacing }, { xAxis: pcIndex + spacing }];
      }),
    };
    return markArea;
  },
  xAxisLabelTextStyle: {
    ...minimalBoxplotChartTheme.xAxisLabelTextStyle,
    fontWeight: 'normal',
  },
  yAxisTitleTextStyle: {
    ...minimalBoxplotChartTheme.yAxisTitleTextStyle,
    fontWeight: 400,
    fontSize: '14px',
  },
  yAxisSplitLine: { show: true },
  tooltip: LIGHT_TOOLTIP,
  grid: {
    ...minimalBoxplotChartTheme.grid,
    left: minimalBoxplotChartTheme.grid.left - 3, // ensure y-axis title with smaller font is still at the leftmost edge of the plot
  },
};

export function getBoxplotChartTheme(chartStyle: ChartStyle | undefined): BoxplotChartTheme {
  return chartStyle === 'grayGrid' ? grayGridBoxplotChartTheme : minimalBoxplotChartTheme;
}
