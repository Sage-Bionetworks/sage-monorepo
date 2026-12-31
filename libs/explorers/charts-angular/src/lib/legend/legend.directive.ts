import { Directive, ElementRef, inject, Input, OnChanges, OnDestroy, OnInit } from '@angular/core';
import {
  ChartStyle,
  LegendChart,
  LegendProps,
  PointStyle,
  whenChartFontReady,
} from '@sagebionetworks/explorers/charts';
import { LOGGER } from '@sagebionetworks/web-shared/angular/logger';
import { reportUnresolvedColors } from '../chart-colors';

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
      reportUnresolvedColors(this.legend.colorResolver, this.logger);
    });
  }

  ngOnChanges(): void {
    this.legend?.setOptions(this.getLegendProps());
    reportUnresolvedColors(this.legend?.colorResolver, this.logger);
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.legend?.destroy();
  }

  private getLegendProps(): LegendProps {
    return {
      pointStyles: this.pointStyles,
      chartStyle: this.chartStyle,
    };
  }
}
