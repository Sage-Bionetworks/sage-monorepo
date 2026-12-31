import { Component, Type } from '@angular/core';
import {
  candlestickItems,
  forestPlotItems,
  staticBoxplotPoints,
} from '@sagebionetworks/explorers/charts';
import { LOGGER } from '@sagebionetworks/web-shared/angular/logger';
import { render } from '@testing-library/angular';
import { BoxplotDirective } from './boxplot';
import { CandlestickDirective } from './candlestick';
import { UNRESOLVED_CHART_COLORS_MESSAGE } from './chart-colors';
import { ForestPlotDirective } from './forest-plot';
import { LegendDirective } from './legend';

const missingProperty = '--color-not-defined';
const definedToken = 'var(--color-tooltip)';

@Component({
  imports: [BoxplotDirective],
  template: `<div sageBoxplot [points]="points" [tooltipStyle]="{ backgroundColor: color }"></div>`,
})
class BoxplotTestComponent {
  points = staticBoxplotPoints;
  color = '';
}

@Component({
  imports: [CandlestickDirective],
  template: `<div sageCandlestick [items]="items" [defaultLineColor]="color"></div>`,
})
class CandlestickTestComponent {
  items = candlestickItems;
  color = '';
}

@Component({
  imports: [ForestPlotDirective],
  template: `<div
    sageForestPlot
    [items]="items"
    [tooltipStyle]="{ backgroundColor: color }"
  ></div>`,
})
class ForestPlotTestComponent {
  items = forestPlotItems;
  color = '';
}

@Component({
  imports: [LegendDirective],
  template: `<div
    sageLegend
    [pointStyles]="[{ label: 'Female', shape: 'circle', color, opacity: 1 }]"
  ></div>`,
})
class LegendTestComponent {
  color = '';
}

describe.each<[string, Type<{ color: string }>]>([
  ['BoxplotDirective', BoxplotTestComponent],
  ['CandlestickDirective', CandlestickTestComponent],
  ['ForestPlotDirective', ForestPlotTestComponent],
  ['LegendDirective', LegendTestComponent],
])('%s', (_, testComponent) => {
  async function renderWithColor(color: string) {
    const logger = { log: jest.fn(), warn: jest.fn(), error: jest.fn() };
    await render(testComponent, {
      componentProperties: { color },
      providers: [{ provide: LOGGER, useValue: { forSource: () => logger } }],
    });
    return logger;
  }

  it('warns about chart color tokens that have no value on the page', async () => {
    const logger = await renderWithColor(`var(${missingProperty})`);
    expect(logger.warn).toHaveBeenCalledWith(UNRESOLVED_CHART_COLORS_MESSAGE, {
      properties: [missingProperty],
    });
  });

  it('warns about nothing when every chart color token has a value', async () => {
    const logger = await renderWithColor(definedToken);
    expect(logger.warn).not.toHaveBeenCalled();
  });
});
