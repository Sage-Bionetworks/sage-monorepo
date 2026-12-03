import { By } from '@angular/platform-browser';
import { getBoxplotXAxisLabelFont, getTextWidth } from '@sagebionetworks/explorers/charts';
import { BoxplotDirective } from '@sagebionetworks/explorers/charts-angular';
import { Sex } from '@sagebionetworks/model-ad/api-client';
import { render, screen } from '@testing-library/angular';
import { BoxplotComponent, BoxplotData } from './boxplot.component';

jest.mock('@sagebionetworks/explorers/charts', () => {
  const actual = jest.requireActual('@sagebionetworks/explorers/charts');
  return { ...actual, getTextWidth: jest.fn(actual.getTextWidth) };
});

const mockBoxplotData: BoxplotData = {
  age: '6 months',
  units: 'ng/ml',
  y_axis_max: 10.0,
  data: [
    { genotype: '3xTg-AD', sex: 'Male', individual_id: '1001', value: 5.5 },
    { genotype: '3xTg-AD', sex: 'Male', individual_id: '1002', value: 6.2 },
    { genotype: '3xTg-AD', sex: 'Female', individual_id: '1003', value: 7.2 },
    { genotype: '3xTg-AD', sex: 'Female', individual_id: '1004', value: 4.4 },
  ],
};

async function setup(boxplotData = mockBoxplotData, sexFilter?: Sex[], xAxisOrder?: string[]) {
  const { fixture } = await render(BoxplotComponent, {
    imports: [],
    componentInputs: {
      boxplotData,
      sexFilter,
      xAxisOrder,
    },
  });
  const component = fixture.componentInstance;
  return { component, fixture };
}

describe('BoxplotComponent', () => {
  it('should render chart title with age', async () => {
    await setup();
    expect(screen.getByRole('heading', { level: 3, name: '6 months' })).toBeVisible();
  });

  it('should include all data when no sex filter is provided', async () => {
    const { component } = await setup(mockBoxplotData, undefined);
    const points = component.points();
    expect(points).toHaveLength(4);
  });

  it('should filter data by selected sexes when filter is provided', async () => {
    const { component } = await setup(mockBoxplotData, ['Male']);
    const points = component.points();
    expect(points).toHaveLength(2);
    expect(points.every((point) => point.pointCategory === 'Male')).toBe(true);
  });

  it('should include both sexes when both are in the filter', async () => {
    const { component } = await setup(mockBoxplotData, ['Female', 'Male']);

    const points = component.points();
    expect(points).toHaveLength(4);

    const malePoints = points.filter((point) => point.pointCategory === 'Male');
    const femalePoints = points.filter((point) => point.pointCategory === 'Female');
    expect(malePoints).toHaveLength(2);
    expect(femalePoints).toHaveLength(2);
  });

  it('should handle empty sexes filter', async () => {
    const { component } = await setup(mockBoxplotData, []);
    const points = component.points();
    expect(points).toHaveLength(0);
  });

  it('should compute yAxisMax from data when present', async () => {
    const { component } = await setup(mockBoxplotData);
    expect(component.yAxisMax()).toBe(10.0);
  });

  it('should pass a populated xAxisOrder through to the chart', async () => {
    const order = ['C57BL/6J', '3xTg-AD'];
    const { fixture } = await setup(mockBoxplotData, undefined, order);

    const directive = fixture.debugElement
      .query(By.directive(BoxplotDirective))
      .injector.get(BoxplotDirective);

    expect(directive.xAxisCategories).toEqual(order);
  });

  it('should cap points above yAxisMax on the chart', async () => {
    const { fixture } = await setup();

    const directive = fixture.debugElement
      .query(By.directive(BoxplotDirective))
      .injector.get(BoxplotDirective);

    expect(directive.capPointsAboveYAxisMax).toBe(true);
  });

  it('should return undefined yAxisMax when not present in data', async () => {
    const dataWithoutMax: BoxplotData = {
      age: '6 months',
      units: 'ng/ml',
      data: mockBoxplotData.data,
    };
    const { component } = await setup(dataWithoutMax);
    expect(component.yAxisMax()).toBeUndefined();
  });

  it('should format x-axis labels', async () => {
    const { component } = await setup();

    const labelToExpectedFormattedLabel = {
      '3xTg-AD': '3xTg-AD',
      'short*star': 'short*star',
      'Trem2-R47H_NSS.5xFAD': 'Trem2-\nR47H_NSS.5xFAD',
      'Abca7*V1599M.5xFAD': 'Abca7*\nV1599M.5xFAD',
      'long-label-multi-dash': 'long-\nlabel-multi-dash',
      'long*label*multi*star': 'long*\nlabel*multi*star',
    };

    for (const [label, expectedFormattedLabel] of Object.entries(labelToExpectedFormattedLabel)) {
      const formattedLabel = component.xAxisLabelFormatter(label);
      expect(formattedLabel).toBe(expectedFormattedLabel);
    }
  });

  it('measures x-axis labels in the font the chart draws them in', async () => {
    const { component } = await setup();
    const label = 'Trem2-R47H_NSS.5xFAD';

    component.xAxisLabelFormatter(label);

    expect(getTextWidth).toHaveBeenCalledWith(
      label,
      getBoxplotXAxisLabelFont(component.chartStyle),
    );
  });
});
