import {
  DatasetComponentOption,
  ECharts,
  EChartsOption,
  ScatterSeriesOption,
  SeriesOption,
} from 'echarts';
import { CallbackDataParams } from 'echarts/types/dist/shared';
import { getBoxplotChartTheme } from '../chart-theme/boxplot-chart-theme';
import {
  AUTO_Y_AXIS_MARGIN,
  BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX,
  BOXPLOT_MIN_BOX_WIDTH_PX,
  CAPPED_POINT_SPACING_PX,
  CAPPED_POINT_SYMBOL,
  CAPPED_POINT_SYMBOL_SIZE,
  CAPPED_POINT_SERIES_NAME_SUFFIX,
  DARK_TOOLTIP,
  DEFAULT_COLOR,
} from '../constants';
import { BoxplotProps, CategoryPoint } from '../models';
import { BoxplotChartTheme, CappedCategoryPoint } from '../models/boxplot';
import {
  addXAxisValueToBoxplotSummaries,
  addXAxisValueToCategoryPoint,
  buildTooltip,
  disposeChart,
  formatCategoryPointsForBoxplotTransform,
  getCategoryPointColor,
  getCategoryPointShape,
  getCategoryPointStyle,
  getOffsetAndJitteredXValue,
  getUniqueValues,
  initChart,
  setNoDataOption,
} from '../utils';
import { ChartColorResolver } from '../utils/chart-color';
import { getBoxplotXAxisLabelStyle } from './boxplot-x-axis-label';

const valueXAxisId = 'value-x-axis';
const defaultPointShape = 'circle';
const defaultPointOpacity = 0.8;

const defaultPointCategoryOffset = 0.3;
const defaultPointCategoryJitterMax = 0.02;

// Drawing order, bottom to top. Lane fills stay below the axes so they never cover the axis lines,
// and series draw above the axes so grid lines run behind boxes and points. ECharts ignores a z set
// on a series' markArea, so the lane level is set chart-wide on the markArea option instead.
const laneZ = 10;
const axisZ = laneZ + 1;
const boxplotZ = axisZ + 1;
const pointZ = boxplotZ + 1;
// Capped points go on top so a value above the cutoff is never hidden.
const cappedPointZ = pointZ + 1;

export class BoxplotChart {
  chart: ECharts | undefined;
  readonly colors = new ChartColorResolver();
  private resizeObserver: ResizeObserver | undefined;

  constructor(chartDom: HTMLDivElement | HTMLCanvasElement, boxplotProps: BoxplotProps) {
    ({ chart: this.chart, resizeObserver: this.resizeObserver } = initChart(chartDom));
    this.setOptions(boxplotProps);
  }

  destroy() {
    disposeChart(this.chart, this.resizeObserver);
  }

  private getTitleOptions(
    boxplotChartTheme: BoxplotChartTheme,
    xAxisTitle?: string,
    title?: string,
  ) {
    const titles: EChartsOption['title'] = [];
    if (xAxisTitle) {
      titles.push(
        // Add x-axis title as a title rather than xAxis.name, because
        // setting via xAxis.name causes cursor to change to pointer when
        // x-axis label tooltips are used
        {
          text: xAxisTitle,
          textStyle: boxplotChartTheme.titleTextStyle,
          left: 'center',
          top: 'bottom',
        },
      );
    }
    if (title) {
      titles.push({
        text: title,
        left: 'center',
        top: 'top',
        textStyle: boxplotChartTheme.titleTextStyle,
      });
    }
    return titles;
  }

  private getXAxisOptions(
    xAxisCategories: string[],
    xAxisLabelFormatter: BoxplotProps['xAxisLabelFormatter'],
    xAxisLabelTooltipFormatter: BoxplotProps['xAxisLabelTooltipFormatter'],
    boxplotChartTheme: BoxplotChartTheme,
    showAxisTicks: BoxplotProps['showAxisTicks'],
    axisTickLabelStyle: BoxplotProps['axisTickLabelStyle'],
    axisLineStyle: BoxplotProps['axisLineStyle'],
    tooltipStyle: BoxplotProps['tooltipStyle'],
  ) {
    // Use two xAxes:
    //  - value: used to jitter points with multiple pointCategories, where
    //           xAxisCategory is mapped to 1-based index values for both
    //           boxplots and points. Axis is not displayed.
    //  - category: used to display the xAxisCategory and allows xAxis tooltips
    //           to be displayed, since the event will contain the xAxis label
    //           value, not the displayed text.
    const xAxisOptions: EChartsOption['xAxis'] = [
      {
        id: valueXAxisId,
        type: 'value',
        z: axisZ,
        axisLine: {
          show: false,
          onZero: false,
        },
        // Specify min/max values so the value xAxis aligns with the category xAxis
        min: 0.5,
        max: function (value) {
          return Math.round((value.max + 0.5) * 2) / 2;
        },
        axisTick: { show: false },
        splitLine: { show: false },
        axisLabel: {
          showMinLabel: false,
          showMaxLabel: false,
          show: false,
        },
      },
      {
        id: 'category-x-axis',
        type: 'category',
        z: axisZ,
        data: xAxisCategories,
        axisLabel: {
          ...getBoxplotXAxisLabelStyle(boxplotChartTheme, axisTickLabelStyle),
          interval: 0, // ensure all labels are shown
          formatter: (value) => {
            if (xAxisLabelFormatter) {
              return xAxisLabelFormatter(value);
            }
            return value;
          },
        },
        axisTick: {
          alignWithLabel: true,
          show: showAxisTicks !== false,
        },
        axisLine: {
          onZero: false,
          ...(axisLineStyle ? { lineStyle: axisLineStyle } : {}),
        },
        tooltip: {
          ...(xAxisLabelTooltipFormatter && {
            formatter: (params: CallbackDataParams) => {
              return xAxisLabelTooltipFormatter(params);
            },
            backgroundColor: tooltipStyle?.backgroundColor ?? DARK_TOOLTIP.backgroundColor,
            // borderWidth: 0 preserves the historical "no border" look when borderColor is unset
            borderWidth: tooltipStyle?.borderColor ? 1 : 0,
            borderColor: tooltipStyle?.borderColor ?? 'transparent',
            ...(tooltipStyle?.color && { textStyle: { color: tooltipStyle.color } }),
            extraCssText: 'opacity: 0.9',
          }),
          show: Boolean(xAxisLabelTooltipFormatter),
        },
        triggerEvent: Boolean(xAxisLabelTooltipFormatter),
        position: 'bottom',
      },
    ];
    return xAxisOptions;
  }

  private getYAxisOptions(
    yAxisTitle: BoxplotProps['yAxisTitle'],
    yAxisMin: BoxplotProps['yAxisMin'],
    yAxisMax: BoxplotProps['yAxisMax'],
    points: BoxplotProps['points'],
    summaries: BoxplotProps['summaries'],
    boxplotChartTheme: BoxplotChartTheme,
    showAxisTicks: BoxplotProps['showAxisTicks'],
    axisTickLabelStyle: BoxplotProps['axisTickLabelStyle'],
    axisLineStyle: BoxplotProps['axisLineStyle'],
  ) {
    const yAxisOptions: EChartsOption['yAxis'] = {
      type: 'value',
      z: axisZ,
      name: yAxisTitle,
      nameLocation: 'middle',
      nameGap: boxplotChartTheme.yAxisTickLabelMaxWidth,
      nameTextStyle: boxplotChartTheme.yAxisTitleTextStyle,
      axisLine: {
        show: true,
        ...(axisLineStyle ? { lineStyle: axisLineStyle } : {}),
      },
      axisTick: {
        show: showAxisTicks !== false,
      },
      axisLabel: {
        ...axisTickLabelStyle,
        width: boxplotChartTheme.yAxisTickLabelMaxWidth,
        hideOverlap: true,
      },
      splitLine: boxplotChartTheme.yAxisSplitLine,
      min: yAxisMin,
      max: yAxisMax,
      boundaryGap: this.getYAxisMargin(points, summaries),
    };
    return yAxisOptions;
  }

  // ECharts only starts an all-positive or all-negative axis at zero if the margin doesn't
  // push that end past zero, so only add a margin on a side of zero the data reaches.
  private getYAxisMargin(
    points: BoxplotProps['points'],
    summaries: BoxplotProps['summaries'],
  ): [string, string] {
    const values = [
      ...points.map((pt) => pt.value),
      ...(summaries ?? []).flatMap((summary) => [summary.min, summary.max]),
    ];
    return [
      values.some((value) => value < 0) ? AUTO_Y_AXIS_MARGIN : '0%',
      values.some((value) => value > 0) ? AUTO_Y_AXIS_MARGIN : '0%',
    ];
  }

  // Capped points skip the jitter and are spread in pixels rather than axis units,
  // so the spacing stays even however wide the chart renders.
  private getCappedPoints(
    points: CategoryPoint[],
    capAt: number,
    xAxisCategories: string[],
    pointCategories: string[],
  ): CappedCategoryPoint[] {
    const pointsAboveCap = addXAxisValueToCategoryPoint(
      points.filter((pt) => pt.value > capAt).sort((a, b) => a.value - b.value),
      xAxisCategories,
      pointCategories,
      defaultPointCategoryOffset,
      0,
    );
    return pointsAboveCap.map((pt) => {
      const group = pointsAboveCap.filter((other) => other.xAxisValue === pt.xAxisValue);
      const offsetIndex = group.indexOf(pt) - (group.length - 1) / 2;
      return {
        ...pt,
        cappedValue: capAt,
        cappedOffsetIndex: offsetIndex,
        cappedGroupSize: group.length,
      };
    });
  }

  // Capped points sit CAPPED_POINT_SPACING_PX apart, but squeeze closer on narrow charts so a
  // group never crosses into the next point category's column, as getOffsetAndJitteredXValue
  // does for points.
  private getCappedPointSpacingPx(groupSize: number, pointCategoryCount: number) {
    if (groupSize < 2 || !this.chart) return CAPPED_POINT_SPACING_PX;
    const xAxis = { xAxisId: valueXAxisId };
    const pxPerCategory = this.chart.convertToPixel(xAxis, 1) - this.chart.convertToPixel(xAxis, 0);
    const columnGap =
      pointCategoryCount > 1
        ? getOffsetAndJitteredXValue(1, 1, pointCategoryCount, defaultPointCategoryOffset) -
          getOffsetAndJitteredXValue(1, 0, pointCategoryCount, defaultPointCategoryOffset)
        : 1;
    const roomPx = (columnGap / 2) * pxPerCategory - CAPPED_POINT_SYMBOL_SIZE / 2;
    return Math.max(0, Math.min(CAPPED_POINT_SPACING_PX, roomPx / ((groupSize - 1) / 2)));
  }

  setOptions(boxplotProps: BoxplotProps) {
    if (!this.chart) return;
    boxplotProps = this.colors.resolveAll(boxplotProps);

    const {
      points,
      summaries,
      title,
      xAxisTitle,
      xAxisLabelFormatter,
      yAxisTitle,
      yAxisMin,
      yAxisMax,
      capPointsAboveYAxisMax,
      xAxisLabelTooltipFormatter,
      pointTooltipFormatter,
      pointCategoryColors,
      pointCategoryShapes,
      pointOpacity,
      chartStyle,
      laneBackgroundColors,
      showAxisTicks,
      boxplotBoxStyle,
      maxBoxWidth,
      axisTickLabelStyle,
      axisLineStyle,
      tooltipStyle,
      plotAreaMargins,
    } = boxplotProps;

    const showLegend = boxplotProps.showLegend || false;
    const noDataStyle = boxplotProps.noDataStyle || 'textOnly';
    const boxplotChartTheme = getBoxplotChartTheme(chartStyle);

    const noPoints = points.length === 0;
    const noSummaries = summaries == null || summaries.length === 0;

    if (noPoints && noSummaries) {
      setNoDataOption(this.chart, noDataStyle, this.colors);
      return;
    }

    const xAxisCategories = boxplotProps.xAxisCategories?.length
      ? boxplotProps.xAxisCategories
      : noPoints && summaries
        ? (getUniqueValues(summaries, 'xAxisCategory') as string[])
        : (getUniqueValues(points, 'xAxisCategory') as string[]);
    const pointCategories = getUniqueValues(points, 'pointCategory') as string[];
    const hasPointCategories = pointCategories.length > 0;

    const dataForScatterPoints = addXAxisValueToCategoryPoint(
      points,
      xAxisCategories,
      pointCategories,
      defaultPointCategoryOffset,
      defaultPointCategoryJitterMax,
    );
    const inRangeScatterPoints =
      yAxisMax != null
        ? dataForScatterPoints.filter((pt) => pt.value <= yAxisMax)
        : dataForScatterPoints;
    const capAt = capPointsAboveYAxisMax && yAxisMax != null ? yAxisMax : undefined;
    const cappedPoints =
      capAt === undefined
        ? []
        : this.getCappedPoints(points, capAt, xAxisCategories, pointCategories);
    const dataForStaticBoxplotSummaries = summaries
      ? addXAxisValueToBoxplotSummaries(summaries, xAxisCategories)
      : undefined;
    const dataForDynamicBoxplotTransforms = formatCategoryPointsForBoxplotTransform(
      dataForScatterPoints,
      xAxisCategories,
    );

    const basePointsDatasetId = 'points';
    const datasetOpts: DatasetComponentOption[] = [
      {
        id: 'static-boxplot-summaries',
        dimensions: dataForStaticBoxplotSummaries
          ? Object.keys(dataForStaticBoxplotSummaries[0])
          : undefined,
        source: dataForStaticBoxplotSummaries,
      },
      {
        id: basePointsDatasetId,
        dimensions: noPoints ? undefined : Object.keys(dataForScatterPoints[0]),
        source: inRangeScatterPoints,
      },
      {
        id: 'points-formatted-for-boxplot-transform',
        source: dataForDynamicBoxplotTransforms,
      },
      {
        id: 'dynamic-boxplot-summaries',
        fromDatasetId: 'points-formatted-for-boxplot-transform',
        transform: {
          type: 'boxplot',
        },
      },
    ];

    // points dataset for each pointCategory
    const pointDatasetIds = hasPointCategories ? pointCategories : [basePointsDatasetId];
    if (hasPointCategories) {
      pointCategories.forEach((pointCategory) => {
        datasetOpts.push({
          id: pointCategory,
          fromDatasetId: basePointsDatasetId,
          transform: {
            type: 'filter',
            config: {
              dimension: 'pointCategory',
              value: pointCategory,
            },
          },
        });
      });
    }

    const seriesOpts: SeriesOption[] = [];

    // boxplots
    const boxplotSeriesBase: SeriesOption = {
      type: 'boxplot',
      z: boxplotZ,
      itemStyle: {
        ...boxplotChartTheme.boxplotItemStyle,
        ...(boxplotBoxStyle?.fillColor ? { color: boxplotBoxStyle.fillColor } : {}),
        ...(boxplotBoxStyle?.borderColor ? { borderColor: boxplotBoxStyle.borderColor } : {}),
        ...(typeof boxplotBoxStyle?.borderWidth === 'number'
          ? { borderWidth: boxplotBoxStyle.borderWidth }
          : {}),
      },
      boxWidth: [BOXPLOT_MIN_BOX_WIDTH_PX, maxBoxWidth ?? BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX],
      silent: true,
      tooltip: {
        show: false,
      },
      markArea: laneBackgroundColors?.length
        ? {
            data: xAxisCategories.map((_, idx) => {
              const halfWidth = 0.5; // lanes butt up against each other (no gap)
              const pcIndex = idx + 1;
              return [
                {
                  xAxis: pcIndex - halfWidth,
                  itemStyle: {
                    color: laneBackgroundColors[idx % laneBackgroundColors.length],
                  },
                },
                { xAxis: pcIndex + halfWidth },
              ];
            }),
          }
        : boxplotChartTheme.getBoxplotMarkArea?.(xAxisCategories),
    };
    if (summaries) {
      seriesOpts.push({
        ...boxplotSeriesBase,
        datasetId: 'static-boxplot-summaries',
        xAxisId: valueXAxisId,
        encode: {
          x: 'xAxisValue',
          y: ['min', 'firstQuartile', 'median', 'thirdQuartile', 'max'],
        },
      });
    } else {
      seriesOpts.push({
        ...boxplotSeriesBase,
        datasetId: 'dynamic-boxplot-summaries',
        xAxisId: valueXAxisId,
      });
    }

    // points series for each points dataset
    pointDatasetIds.forEach((id) => {
      const pointSeries: ScatterSeriesOption = {
        type: 'scatter',
        z: pointZ,
        datasetId: id,
        name: id,
        xAxisId: valueXAxisId,
        encode: {
          x: 'xAxisValue',
          y: 'value',
        },
        symbolSize: boxplotChartTheme.pointSymbolSize,
        symbol:
          id === 'points'
            ? defaultPointShape
            : getCategoryPointStyle(
                id,
                hasPointCategories,
                pointCategoryShapes,
                getCategoryPointShape,
                pointCategories,
                defaultPointShape,
              ),
        itemStyle: {
          color:
            id === 'points'
              ? DEFAULT_COLOR
              : getCategoryPointStyle(
                  id,
                  hasPointCategories,
                  pointCategoryColors,
                  getCategoryPointColor,
                  pointCategories,
                  DEFAULT_COLOR,
                ),
          opacity: pointOpacity || defaultPointOpacity,
        },
        tooltip: {
          formatter: (params) => {
            if (pointTooltipFormatter) {
              return pointTooltipFormatter(params.data as CategoryPoint, params);
            }
            const pt = params.data as CategoryPoint;
            return `${pt.value}`;
          },
        },
      };
      seriesOpts.push(pointSeries);

      const cappedSource = cappedPoints.filter(
        (pt) => id === basePointsDatasetId || pt.pointCategory === id,
      );
      if (cappedSource.length > 0) {
        const cappedDatasetId = `capped-${id}`;
        datasetOpts.push({
          id: cappedDatasetId,
          dimensions: Object.keys(cappedSource[0]),
          source: cappedSource,
        });
        seriesOpts.push({
          ...pointSeries,
          datasetId: cappedDatasetId,
          name: `${id}${CAPPED_POINT_SERIES_NAME_SUFFIX}`,
          encode: { x: 'xAxisValue', y: 'cappedValue' },
          symbol: CAPPED_POINT_SYMBOL,
          symbolSize: CAPPED_POINT_SYMBOL_SIZE,
          symbolKeepAspect: true,
          symbolOffset: (pt: CappedCategoryPoint) => [
            pt.cappedOffsetIndex *
              this.getCappedPointSpacingPx(pt.cappedGroupSize, pointCategories.length),
            0,
          ],
          z: cappedPointZ,
        });
      }
    });

    const option: EChartsOption = {
      markArea: { z: laneZ },
      legend: {
        show: showLegend,
        data: pointDatasetIds,
        orient: 'horizontal',
        left: 'left',
        top: 'bottom',
        itemHeight: boxplotChartTheme.pointSymbolSize,
        itemWidth: boxplotChartTheme.pointSymbolSize,
        selectedMode: false,
      },
      grid: {
        ...boxplotChartTheme.grid,
        top: title ? 60 : 20,
        ...plotAreaMargins,
      },
      title: this.getTitleOptions(boxplotChartTheme, xAxisTitle, title),
      aria: {
        enabled: true,
      },
      dataset: datasetOpts,
      xAxis: this.getXAxisOptions(
        xAxisCategories,
        xAxisLabelFormatter,
        xAxisLabelTooltipFormatter,
        boxplotChartTheme,
        showAxisTicks,
        axisTickLabelStyle,
        axisLineStyle,
        tooltipStyle,
      ),
      yAxis: this.getYAxisOptions(
        yAxisTitle,
        yAxisMin,
        yAxisMax,
        points,
        summaries,
        boxplotChartTheme,
        showAxisTicks,
        axisTickLabelStyle,
        axisLineStyle,
      ),
      tooltip: buildTooltip(boxplotChartTheme.tooltip, tooltipStyle),
      series: seriesOpts,
    };

    // notMerge must be set to true to override any existing options set on the chart
    this.chart.setOption(this.colors.resolveAll(option), true);
  }
}
