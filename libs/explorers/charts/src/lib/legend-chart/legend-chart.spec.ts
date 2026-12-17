import { mockPointStyles } from '../mocks';
import { initChart } from '../utils';
import { LegendChart } from './legend-chart';
import { findCustomPropertyColors } from '../testing/find-custom-property-colors';

jest.mock('../utils', () => ({
  ...jest.requireActual('../utils'),
  initChart: jest.fn(),
}));

describe('LegendChart', () => {
  const mockChart = { setOption: jest.fn(), dispose: jest.fn() };
  const mockResizeObserver = { disconnect: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    (initChart as jest.Mock).mockReturnValue({
      chart: mockChart,
      resizeObserver: mockResizeObserver,
    });
  });

  function makeChart(): LegendChart {
    return new LegendChart(document.createElement('div'), { pointStyles: mockPointStyles });
  }

  it('hands ECharts no var() colors', () => {
    new LegendChart(document.createElement('div'), {
      pointStyles: [...mockPointStyles, { ...mockPointStyles[0], color: 'var(--color-gray-700)' }],
    });
    const [option] = mockChart.setOption.mock.calls[0];
    expect(findCustomPropertyColors(option)).toEqual([]);
  });

  describe('destroy', () => {
    it('disposes the chart', () => {
      makeChart().destroy();
      expect(mockChart.dispose).toHaveBeenCalled();
    });

    it('stops resizing the chart', () => {
      makeChart().destroy();
      expect(mockResizeObserver.disconnect).toHaveBeenCalled();
    });
  });
});
