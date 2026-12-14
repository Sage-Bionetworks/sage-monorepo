import { ECharts } from 'echarts';
import { CallbackDataParams } from 'echarts/types/dist/shared';
import { DARK_TOOLTIP } from '../constants';
import { AxisTickLabelStyle, TooltipStyle } from '../models';
import { TooltipPositionCallback } from '../types';
import {
  PIN_ABOVE_GAP_PX,
  TOOLTIP_NOTCH_COLOR_PROPERTY,
  TOOLTIP_NOTCH_OFFSET_PROPERTY,
  TOOLTIP_VIEWPORT_MARGIN_PX,
} from '../utils/tooltip-utils';
import { buildBoldYAxisLabelFormatter, measureYAxisLabelWidths } from './forest-plot-axis';
import {
  buildYAxisLabelTooltip,
  computeYAxisLabelTooltipAnchor,
  LabelRect,
} from './forest-plot-y-axis-label-tooltip';

const categoryTooltipFormatter = (category: string) => category;

describe('computeYAxisLabelTooltipAnchor', () => {
  const labelBox: LabelRect = { x: 20, y: 40, width: 60, height: 16 };

  it('anchors above the middle of the text, which is right-aligned in a wider label box', () => {
    const textWidth = 20;
    expect(computeYAxisLabelTooltipAnchor(labelBox, textWidth)).toEqual({
      x: labelBox.x + labelBox.width - textWidth / 2,
      y: labelBox.y,
    });
  });

  it('anchors above the middle of the label box when the text fills it', () => {
    expect(computeYAxisLabelTooltipAnchor(labelBox, labelBox.width).x).toBe(
      labelBox.x + labelBox.width / 2,
    );
  });

  it('anchors above the middle of the label box when the text cannot be measured', () => {
    expect(computeYAxisLabelTooltipAnchor(labelBox, undefined).x).toBe(
      labelBox.x + labelBox.width / 2,
    );
  });
});

describe('buildYAxisLabelTooltip', () => {
  const qtlLabelStyle: AxisTickLabelStyle = { fontSize: '12px', fontWeight: 400 };
  const qtlSidebarChartWidth = 260;
  const qtlSidebarChartHeight = 230;
  const viewportWidth = 1280;
  const qtlSidebarChartLeft = 1000;
  const tooltipSize: [number, number] = [120, 48];
  const cellClasses = ['ASTRO', 'IMMUNE'];
  const formatLabel = buildBoldYAxisLabelFormatter(['ASTRO']);
  const labelWidths = measureYAxisLabelWidths(cellClasses, qtlLabelStyle);
  const immuneTextWidth = labelWidths?.get('IMMUNE')?.regular ?? 0;
  const labelBox: LabelRect = { x: 100, y: 120, width: 70, height: 16 };

  beforeEach(() => {
    jest.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(viewportWidth);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  function buildChart(chartLeft: number): ECharts {
    const viewportRoot = document.createElement('div');
    jest
      .spyOn(viewportRoot, 'getBoundingClientRect')
      .mockReturnValue(new DOMRect(chartLeft, 0, qtlSidebarChartWidth, qtlSidebarChartHeight));
    return {
      getZr: () => ({ painter: { getViewportRoot: () => viewportRoot } }),
    } as unknown as ECharts;
  }

  function buildCellClassTooltip(tooltipStyle?: TooltipStyle, chartLeft = qtlSidebarChartLeft) {
    return buildYAxisLabelTooltip(
      cellClasses,
      tooltipStyle,
      categoryTooltipFormatter,
      qtlLabelStyle,
      buildChart(chartLeft),
    );
  }

  function placeTooltip(
    category: string,
    labelRect: LabelRect | null,
    {
      pointer = [0, 0],
      chartLeft = qtlSidebarChartLeft,
      tooltipBorderWidth = 0,
    }: { pointer?: [number, number]; chartLeft?: number; tooltipBorderWidth?: number } = {},
  ) {
    const tooltip = buildCellClassTooltip(undefined, chartLeft);
    const tooltipElement = document.createElement('div');
    jest.spyOn(tooltipElement, 'clientLeft', 'get').mockReturnValue(tooltipBorderWidth);
    const position = (tooltip.position as TooltipPositionCallback)(
      pointer,
      { name: formatLabel(category), value: category } as CallbackDataParams,
      tooltipElement,
      labelRect,
      { contentSize: tooltipSize, viewSize: [qtlSidebarChartWidth, qtlSidebarChartHeight] },
    ) as [number, number];
    return {
      position,
      notchOffset: tooltipElement.style.getPropertyValue(TOOLTIP_NOTCH_OFFSET_PROPERTY),
    };
  }

  it('centers the tooltip above the label text, pointing the notch at it', () => {
    const textCenter = labelBox.x + labelBox.width - immuneTextWidth / 2;

    expect(placeTooltip('IMMUNE', labelBox)).toEqual({
      position: [textCenter - tooltipSize[0] / 2, labelBox.y - tooltipSize[1] - PIN_ABOVE_GAP_PX],
      notchOffset: `${tooltipSize[0] / 2}px`,
    });
  });

  it("centers the tooltip on a bold label's text", () => {
    const boldTextWidth = labelWidths?.get('ASTRO')?.bold ?? 0;
    const textCenter = labelBox.x + labelBox.width - boldTextWidth / 2;

    expect(placeTooltip('ASTRO', labelBox).position[0]).toBeCloseTo(
      textCenter - tooltipSize[0] / 2,
    );
  });

  it('stays in place while the pointer moves within the label', () => {
    expect(placeTooltip('IMMUNE', labelBox, { pointer: [110, 125] })).toEqual(
      placeTooltip('IMMUNE', labelBox, { pointer: [160, 130] }),
    );
  });

  describe('a label at the left edge of the chart', () => {
    const labelAtChartLeftEdge: LabelRect = { x: 0, y: 11, width: 56, height: 16 };
    const textCenter = labelAtChartLeftEdge.x + labelAtChartLeftEdge.width - immuneTextWidth / 2;

    it('centers the tooltip on the label, past the chart edge, when it fits in the window', () => {
      expect(placeTooltip('IMMUNE', labelAtChartLeftEdge)).toEqual({
        position: [
          textCenter - tooltipSize[0] / 2,
          labelAtChartLeftEdge.y - tooltipSize[1] - PIN_ABOVE_GAP_PX,
        ],
        notchOffset: `${tooltipSize[0] / 2}px`,
      });
    });

    it("keeps the tooltip inside the window's left edge, with the notch still on the label", () => {
      const chartAtWindowLeftEdge = 0;
      const tooltipLeft = TOOLTIP_VIEWPORT_MARGIN_PX - chartAtWindowLeftEdge;

      const { position, notchOffset } = placeTooltip('IMMUNE', labelAtChartLeftEdge, {
        chartLeft: chartAtWindowLeftEdge,
      });

      expect(position[0]).toBe(tooltipLeft);
      expect(notchOffset).toBe(`${textCenter - tooltipLeft}px`);
    });
  });

  it("keeps the tooltip inside the window's right edge, with the notch still on the label", () => {
    const chartAtWindowRightEdge = viewportWidth - qtlSidebarChartWidth;
    const labelAtChartRightEdge: LabelRect = {
      x: qtlSidebarChartWidth - 56,
      y: 11,
      width: 56,
      height: 16,
    };
    const textCenter = labelAtChartRightEdge.x + labelAtChartRightEdge.width - immuneTextWidth / 2;
    const tooltipLeft =
      viewportWidth - TOOLTIP_VIEWPORT_MARGIN_PX - chartAtWindowRightEdge - tooltipSize[0];

    const { position, notchOffset } = placeTooltip('IMMUNE', labelAtChartRightEdge, {
      chartLeft: chartAtWindowRightEdge,
    });

    expect(position[0]).toBe(tooltipLeft);
    expect(notchOffset).toBe(`${textCenter - tooltipLeft}px`);
  });

  it('points the notch at the label when the tooltip has a border', () => {
    const tooltipBorderWidth = 1;
    expect(placeTooltip('IMMUNE', labelBox, { tooltipBorderWidth }).notchOffset).toBe(
      `${tooltipSize[0] / 2 - tooltipBorderWidth}px`,
    );
  });

  it("keeps the top label's tooltip above the chart rather than pushing it down onto the label", () => {
    const topLabel: LabelRect = { ...labelBox, y: 11 };
    expect(buildCellClassTooltip().confine).toBe(false);
    expect(placeTooltip('IMMUNE', topLabel).position[1]).toBe(
      topLabel.y - tooltipSize[1] - PIN_ABOVE_GAP_PX,
    );
  });

  it('pins the tooltip above the pointer when there is no hovered label', () => {
    const pointer: [number, number] = [130, 90];
    expect(placeTooltip('IMMUNE', null, { pointer }).position).toEqual([
      pointer[0] - tooltipSize[0] / 2,
      pointer[1] - tooltipSize[1] - PIN_ABOVE_GAP_PX,
    ]);
  });

  it('colors its notch like its background', () => {
    const tooltip = buildCellClassTooltip();
    expect(tooltip.extraCssText).toContain(
      `${TOOLTIP_NOTCH_COLOR_PROPERTY}: ${DARK_TOOLTIP.backgroundColor};`,
    );
  });

  it('keeps the given tooltip styling', () => {
    const qtlTooltipBackground = '#22252A';
    const tooltip = buildCellClassTooltip({
      backgroundColor: qtlTooltipBackground,
      textAlign: 'left',
    });
    expect(tooltip.backgroundColor).toBe(qtlTooltipBackground);
    expect(tooltip.extraCssText).toContain('text-align: left;');
  });
});
