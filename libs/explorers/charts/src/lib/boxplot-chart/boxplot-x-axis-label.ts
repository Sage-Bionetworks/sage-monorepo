import { getBoxplotChartTheme } from '../chart-theme/boxplot-chart-theme';
import { AxisTickLabelStyle, ChartStyle } from '../models';
import { BoxplotChartTheme } from '../models/boxplot';
import { getChartFontFamily } from '../utils/chart-font';

export function getBoxplotXAxisLabelStyle(
  boxplotChartTheme: BoxplotChartTheme,
  axisTickLabelStyle: AxisTickLabelStyle | undefined,
) {
  return { ...boxplotChartTheme.xAxisLabelTextStyle, ...axisTickLabelStyle };
}

/**
 * CSS font the boxplot draws its x-axis labels in, for measuring them (e.g. with getTextWidth in
 * an xAxisLabelFormatter). Pass the same chartStyle and axisTickLabelStyle given to the chart.
 */
export function getBoxplotXAxisLabelFont(
  chartStyle: ChartStyle | undefined,
  axisTickLabelStyle?: AxisTickLabelStyle,
): string {
  const { fontWeight, fontSize } = getBoxplotXAxisLabelStyle(
    getBoxplotChartTheme(chartStyle),
    axisTickLabelStyle,
  );
  return `${fontWeight} ${fontSize} ${getChartFontFamily()}`;
}
