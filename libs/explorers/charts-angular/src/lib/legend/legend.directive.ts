import { Directive, ElementRef, inject, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import {
  ChartStyle,
  LegendChart,
  LegendProps,
  PointStyle,
  whenChartFontReady,
} from '@sagebionetworks/explorers/charts';
import { LOGGER } from '@sagebionetworks/web-shared/angular/logger';
import { UNRESOLVED_CHART_COLORS_MESSAGE } from '../chart-colors';

@Directive({
  selector: '[sageLegend]',
  standalone: true,
})
export class LegendDirective implements OnChanges, OnInit, OnDestroy {
  private readonly el = inject(ElementRef);
  private readonly logger = inject(LOGGER).forSource('LegendDirective');

  legend: LegendChart | undefined;
  private destroyed = false;

  @Input({ required: true }) pointStyles: PointStyle[] = [];
  @Input() chartStyle: undefined | ChartStyle;

  ngOnInit() {
    whenChartFontReady(() => {
      if (this.destroyed) return;
      this.legend = new LegendChart(this.el.nativeElement, this.getLegendProps());
      this.reportUnresolvedColors();
    });
  }

  ngOnChanges(): void {
    this.legend?.setOptions(this.getLegendProps());
    this.reportUnresolvedColors();
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.legend?.destroy();
  }

  private reportUnresolvedColors() {
    const properties = this.legend?.colors.takeUnresolvedProperties() ?? [];
    if (properties.length) this.logger.warn(UNRESOLVED_CHART_COLORS_MESSAGE, { properties });
  }

  private getLegendProps(): LegendProps {
    return {
      pointStyles: this.pointStyles,
      chartStyle: this.chartStyle,
    };
  }
}
