import { mockPointStyles } from '../mocks';
import { initChart } from '../utils';
import { LegendChart } from './legend-chart';

jest.mock('../utils', () => ({
  disposeChart: jest.requireActual('../utils').disposeChart,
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
