import { Component, signal } from '@angular/core';
import {
  ForestPlotChart,
  ForestPlotItem,
  forestPlotItems,
  forestPlotRowHoverHighlightStyle,
} from '@sagebionetworks/explorers/charts';
import { render, screen } from '@testing-library/angular';
import { ForestPlotDirective } from './forest-plot.directive';

const renderTestComponent = async (items: ForestPlotItem[]) => {
  @Component({
    imports: [ForestPlotDirective],
    template: `<div sageForestPlot [items]="items"></div>`,
  })
  class TestComponent {
    items = items;
  }

  return await render(TestComponent);
};

describe('ForestPlotDirective', () => {
  it('should render no data placeholder when items is empty', async () => {
    await renderTestComponent([]);
    expect(screen.getByLabelText('No data is currently available.')).toBeVisible();
  });

  it('should render chart container with aria label when items are provided', async () => {
    await renderTestComponent(forestPlotItems);
    const chart = document.querySelector('[aria-label]');
    expect(chart).not.toBeNull();
    expect(chart?.getAttribute('aria-label')).not.toBe('');
  });

  it('should call setOptions with updated items when items input changes', async () => {
    @Component({
      imports: [ForestPlotDirective],
      template: `<div sageForestPlot [items]="items()"></div>`,
    })
    class UpdatingTestComponent {
      items = signal<ForestPlotItem[]>(forestPlotItems);
    }

    const setOptionsSpy = jest.spyOn(ForestPlotChart.prototype, 'setOptions');
    const { fixture } = await render(UpdatingTestComponent);
    setOptionsSpy.mockClear();

    fixture.componentInstance.items.set([]);
    fixture.detectChanges();

    expect(setOptionsSpy).toHaveBeenCalledWith(expect.objectContaining({ items: [] }));

    setOptionsSpy.mockRestore();
  });

  it('should forward QTL styling inputs to ForestPlotChart.setOptions', async () => {
    @Component({
      imports: [ForestPlotDirective],
      template: `<div
        sageForestPlot
        [items]="items"
        [selectedYAxisCategory]="selectedYAxisCategory"
        [showCILineTooltip]="true"
        [showZeroLine]="false"
        [xAxisLineStyle]="{ width: 1, color: 'var(--color-gray-1000)' }"
        [yAxisLineStyle]="{ width: 1, color: 'var(--color-gray-1000)' }"
        [xAxisTickLabelStyle]="{ fontSize: '12px', fontWeight: 400, color: 'var(--color-text-secondary)' }"
        [yAxisTickLabelStyle]="{ fontSize: '16px', fontWeight: 400, color: 'var(--color-text)' }"
        [showXAxisLabelsOnTop]="true"
        [xAxisGridLineStyle]="{ width: 1, color: 'var(--color-gray-500)', type: 'dotted' }"
        [yAxisGridLineStyle]="{ width: 1, color: 'var(--color-gray-200)', type: 'solid' }"
        [rowHoverHighlightStyle]="rowHoverHighlightStyle"
        [plotAreaMargins]="{ right: 10 }"
      ></div>`,
    })
    class StyledTestComponent {
      items = forestPlotItems;
      selectedYAxisCategory = forestPlotItems[1].yAxisCategory;
      rowHoverHighlightStyle = forestPlotRowHoverHighlightStyle;
    }

    const setOptionsSpy = jest.spyOn(ForestPlotChart.prototype, 'setOptions');
    await render(StyledTestComponent);

    expect(setOptionsSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        selectedYAxisCategory: forestPlotItems[1].yAxisCategory,
        showCILineTooltip: true,
        showZeroLine: false,
        xAxisLineStyle: { width: 1, color: 'var(--color-gray-1000)' },
        yAxisLineStyle: { width: 1, color: 'var(--color-gray-1000)' },
        xAxisTickLabelStyle: { fontSize: '12px', fontWeight: 400, color: 'var(--color-text-secondary)' },
        yAxisTickLabelStyle: { fontSize: '16px', fontWeight: 400, color: 'var(--color-text)' },
        showXAxisLabelsOnTop: true,
        xAxisGridLineStyle: { width: 1, color: 'var(--color-gray-500)', type: 'dotted' },
        yAxisGridLineStyle: { width: 1, color: 'var(--color-gray-200)', type: 'solid' },
        rowHoverHighlightStyle: forestPlotRowHoverHighlightStyle,
        plotAreaMargins: { right: 10 },
      }),
    );

    setOptionsSpy.mockRestore();
  });
});
