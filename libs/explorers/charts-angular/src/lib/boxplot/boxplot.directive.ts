import { Directive, ElementRef, inject, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import {
  AxisLineStyle,
  AxisTickLabelStyle,
  BoxplotBoxStyle,
  PlotAreaMargins,
  BoxplotChart,
  BoxplotProps,
  CategoryBoxplotSummary,
  CategoryPoint,
  ChartStyle,
  TooltipStyle,
  whenChartFontReady,
} from '@sagebionetworks/explorers/charts';
import { LOGGER } from '@sagebionetworks/web-shared/angular/logger';
import { CallbackDataParams } from 'echarts/types/dist/shared';
import { UNRESOLVED_CHART_COLORS_MESSAGE } from '../chart-colors';

@Directive({
  selector: '[sageBoxplot]',
  standalone: true,
})
export class BoxplotDirective implements OnChanges, OnInit, OnDestroy {
  private readonly el = inject(ElementRef);
  private readonly logger = inject(LOGGER).forSource('BoxplotDirective');

  boxplot: BoxplotChart | undefined;
  private destroyed = false;

  @Input({ required: true }) points: CategoryPoint[] = [];
  @Input() summaries: CategoryBoxplotSummary[] | undefined;
  @Input() title = '';
  @Input() xAxisTitle: string | undefined;
  @Input() xAxisLabelFormatter: undefined | ((value: string) => string);
  @Input() xAxisCategories: undefined | string[];
  @Input() yAxisTitle = '';
  @Input() yAxisMin: number | undefined;
  @Input() yAxisMax: number | undefined;
  @Input() capPointsAboveYAxisMax: boolean | undefined;
  @Input() xAxisLabelTooltipFormatter: ((params: CallbackDataParams) => string) | undefined;
  @Input() pointTooltipFormatter:
    | undefined
    | ((pt: CategoryPoint, params: CallbackDataParams) => string);
  @Input() pointCategoryColors: undefined | Record<string, string>;
  @Input() pointCategoryShapes: undefined | Record<string, string>;
  @Input() showLegend: undefined | boolean;
  @Input() pointOpacity: undefined | number;
  @Input() noDataStyle: undefined | 'textOnly' | 'grayBackground';
  @Input() chartStyle: undefined | ChartStyle;
  @Input() laneBackgroundColors: undefined | string[];
  @Input() showAxisTicks: undefined | boolean;
  @Input() boxplotBoxStyle: undefined | BoxplotBoxStyle;
  @Input() maxBoxWidth: undefined | number;
  @Input() axisTickLabelStyle: undefined | AxisTickLabelStyle;
  @Input() axisLineStyle: undefined | AxisLineStyle;
  @Input() tooltipStyle: undefined | TooltipStyle;
  @Input() plotAreaMargins: undefined | PlotAreaMargins;

  ngOnInit() {
    whenChartFontReady(() => {
      if (this.destroyed) return;
      this.boxplot = new BoxplotChart(this.el.nativeElement, this.getBoxplotProps());
      this.reportUnresolvedColors();
    });
  }

  ngOnChanges(): void {
    this.boxplot?.setOptions(this.getBoxplotProps());
    this.reportUnresolvedColors();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.boxplot?.destroy();
  }

  private reportUnresolvedColors() {
    const properties = this.boxplot?.colors.takeUnresolvedProperties() ?? [];
    if (properties.length) this.logger.warn(UNRESOLVED_CHART_COLORS_MESSAGE, { properties });
  }

  private getBoxplotProps(): BoxplotProps {
    return {
      points: this.points,
      summaries: this.summaries,
      title: this.title,
      xAxisTitle: this.xAxisTitle,
      xAxisLabelFormatter: this.xAxisLabelFormatter,
      xAxisCategories: this.xAxisCategories,
      yAxisTitle: this.yAxisTitle,
      yAxisMin: this.yAxisMin,
      yAxisMax: this.yAxisMax,
      capPointsAboveYAxisMax: this.capPointsAboveYAxisMax,
      xAxisLabelTooltipFormatter: this.xAxisLabelTooltipFormatter,
      pointTooltipFormatter: this.pointTooltipFormatter,
      pointCategoryColors: this.pointCategoryColors,
      pointCategoryShapes: this.pointCategoryShapes,
      showLegend: this.showLegend,
      pointOpacity: this.pointOpacity,
      noDataStyle: this.noDataStyle,
      chartStyle: this.chartStyle,
      laneBackgroundColors: this.laneBackgroundColors,
      showAxisTicks: this.showAxisTicks,
      boxplotBoxStyle: this.boxplotBoxStyle,
      maxBoxWidth: this.maxBoxWidth,
      axisTickLabelStyle: this.axisTickLabelStyle,
      axisLineStyle: this.axisLineStyle,
      tooltipStyle: this.tooltipStyle,
      plotAreaMargins: this.plotAreaMargins,
    };
  }
}
