import {
  grayGridBoxplotChartTheme,
  minimalBoxplotChartTheme,
} from '../chart-theme/boxplot-chart-theme';
import { APP_FONT_FAMILY_PROPERTY } from '../utils/chart-font';
import { getBoxplotXAxisLabelFont } from './boxplot-x-axis-label';

const appFontFamily = "'DM Sans Variable', sans-serif";

describe('getBoxplotXAxisLabelFont', () => {
  beforeEach(() =>
    document.documentElement.style.setProperty(APP_FONT_FAMILY_PROPERTY, appFontFamily),
  );
  afterEach(() => document.documentElement.style.removeProperty(APP_FONT_FAMILY_PROPERTY));

  it('uses the grayGrid label weight and size in the app font', () => {
    const { fontWeight, fontSize } = grayGridBoxplotChartTheme.xAxisLabelTextStyle;
    expect(getBoxplotXAxisLabelFont('grayGrid')).toBe(`${fontWeight} ${fontSize} ${appFontFamily}`);
  });

  it('uses the minimal label weight and size when no chart style is given', () => {
    const { fontWeight, fontSize } = minimalBoxplotChartTheme.xAxisLabelTextStyle;
    expect(getBoxplotXAxisLabelFont(undefined)).toBe(`${fontWeight} ${fontSize} ${appFontFamily}`);
  });

  it('applies the axis tick label style over the theme', () => {
    const axisTickLabelStyle = { fontWeight: 600, fontSize: '12px' };
    expect(getBoxplotXAxisLabelFont('grayGrid', axisTickLabelStyle)).toBe(
      `600 12px ${appFontFamily}`,
    );
  });
});
