import * as echarts from 'echarts';
import { disableChartAnimation } from './chart-animation';

const CHART_SIZE = { width: 300, height: 200 };
const THEME_FONT_FAMILY = 'DM Sans';
const themeWithFont = { textStyle: { fontFamily: THEME_FONT_FAMILY } };
const REGISTERED_THEME_NAME = 'dark';

const charts: echarts.ECharts[] = [];

function renderChart(theme?: string | object) {
  const chart = echarts.init(document.createElement('div'), theme, CHART_SIZE);
  chart.setOption({ xAxis: {}, yAxis: {}, series: [{ type: 'bar', data: [1, 2, 3] }] });
  charts.push(chart);
  return chart.getOption();
}

describe('disableChartAnimation', () => {
  afterEach(() => charts.splice(0).forEach((chart) => chart.dispose()));

  describe('with disableChartAnimation', () => {
    disableChartAnimation();

    it('should turn off the animation of a chart created with a theme object, keeping its theme', () => {
      const option = renderChart(themeWithFont);

      expect(option['animation']).toBe(false);
      expect(option['textStyle']).toEqual(expect.objectContaining(themeWithFont.textStyle));
    });

    it('should turn off the animation of a chart created without a theme', () => {
      expect(renderChart()['animation']).toBe(false);
    });

    it('should keep the animation of a chart created with a registered theme name', () => {
      expect(renderChart(REGISTERED_THEME_NAME)['animation']).not.toBe(false);
    });
  });

  describe('after the tests that disabled it', () => {
    it("should restore ECharts' animation", () => {
      expect(jest.isMockFunction(echarts.init)).toBe(false);
      expect(renderChart(themeWithFont)['animation']).not.toBe(false);
    });
  });
});
