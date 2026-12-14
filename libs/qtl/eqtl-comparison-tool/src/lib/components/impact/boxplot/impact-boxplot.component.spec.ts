import { By } from '@angular/platform-browser';
import { BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX } from '@sagebionetworks/explorers/charts';
import { BoxplotDirective } from '@sagebionetworks/explorers/charts-angular';
import { provideLoadingIconColors } from '@sagebionetworks/explorers/testing';
import { GenotypeExpressionSummary } from '@sagebionetworks/qtl/api-client';
import { eqtlPhenotypeMock } from '@sagebionetworks/qtl/testing';
import { ResolvedCellSubclass, resolveCellSubclass } from '@sagebionetworks/qtl/util';
import { render, screen, within } from '@testing-library/angular';
import { impactPlotLoadingLabel } from '../impact-plot-loading';
import { ImpactBoxplotComponent } from './impact-boxplot.component';
import {
  IMPACT_BOXPLOT_STANDARD_SIDEBAR_BOX_WIDTH_PX,
  IMPACT_BOXPLOT_TITLE_PREFIX,
} from './impact-boxplot.constants';

const astrocyteSubclass = resolveCellSubclass('astro');
const adaptiveImmuneSubclass = resolveCellSubclass('adaptiveimmune');
const threeGenotypeSummaries = eqtlPhenotypeMock.expression_summaries;
const [ccSummary, ctSummary] = threeGenotypeSummaries;
const twoGenotypeSummaries = [ccSummary, ctSummary];

async function setup(
  cellSubclass: ResolvedCellSubclass = astrocyteSubclass,
  expressionSummaries: GenotypeExpressionSummary[] = threeGenotypeSummaries,
) {
  const { fixture } = await render(ImpactBoxplotComponent, {
    providers: [provideLoadingIconColors()],
    componentInputs: { cellSubclass, expressionSummaries },
  });
  const boxplot = fixture.debugElement
    .query(By.directive(BoxplotDirective))
    .injector.get(BoxplotDirective);
  return { boxplot };
}

describe('ImpactBoxplotComponent', () => {
  it('captions the chart with the cell subclass', async () => {
    await setup();
    expect(
      within(screen.getByRole('figure')).getByText(
        `${IMPACT_BOXPLOT_TITLE_PREFIX} (${astrocyteSubclass.name})`,
      ),
    ).toBeVisible();
  });

  it('plots one box per genotype, in the given order', async () => {
    const { boxplot } = await setup();
    const genotypes = eqtlPhenotypeMock.expression_summaries.map((summary) => summary.genotype);
    expect(boxplot.xAxisCategories).toEqual(genotypes);
    expect(boxplot.summaries?.map((summary) => summary.xAxisCategory)).toEqual(genotypes);
  });

  it('carries each summary statistic over to its box', async () => {
    const { boxplot } = await setup();
    const [firstSummary] = eqtlPhenotypeMock.expression_summaries;
    expect(boxplot.summaries?.[0]).toEqual({
      xAxisCategory: firstSummary.genotype,
      min: firstSummary.min,
      firstQuartile: firstSummary.first_quartile,
      median: firstSummary.median,
      thirdQuartile: firstSummary.third_quartile,
      max: firstSummary.max,
    });
  });

  it('fills the boxes with the color of the subclass’s cell class', async () => {
    const { boxplot } = await setup(adaptiveImmuneSubclass);
    expect(boxplot.boxplotBoxStyle?.fillColor).toBe(adaptiveImmuneSubclass.cellClass.color);
  });

  it('caps 3-genotype boxes at their width in the standard-width sidebar', async () => {
    const { boxplot } = await setup(astrocyteSubclass, threeGenotypeSummaries);
    expect(boxplot.maxBoxWidth).toBe(IMPACT_BOXPLOT_STANDARD_SIDEBAR_BOX_WIDTH_PX);
  });

  it('lets 2-genotype boxes grow 3/2 as wide as 3-genotype boxes, as their lanes do', async () => {
    const { boxplot } = await setup(astrocyteSubclass, twoGenotypeSummaries);
    const laneWidthRatio = threeGenotypeSummaries.length / twoGenotypeSummaries.length;
    expect(boxplot.maxBoxWidth).toBeCloseTo(
      IMPACT_BOXPLOT_STANDARD_SIDEBAR_BOX_WIDTH_PX * laneWidthRatio,
    );
  });

  it('keeps a single-genotype box within the shared boxplot’s default maximum width', async () => {
    const { boxplot } = await setup(astrocyteSubclass, [ccSummary]);
    expect(boxplot.maxBoxWidth).toBe(BOXPLOT_DEFAULT_MAX_BOX_WIDTH_PX);
  });

  it('shows a named loading status in place of the chart while loading, keeping the caption', async () => {
    const boxplotName = `${IMPACT_BOXPLOT_TITLE_PREFIX} (${astrocyteSubclass.name})`;
    const { fixture } = await render(ImpactBoxplotComponent, {
      providers: [provideLoadingIconColors()],
      componentInputs: {
        cellSubclass: astrocyteSubclass,
        expressionSummaries: [],
        isLoading: true,
      },
    });
    expect(screen.getByRole('status', { name: impactPlotLoadingLabel(boxplotName) })).toBeVisible();
    expect(screen.getByRole('figure', { name: boxplotName })).toBeVisible();
    expect(fixture.debugElement.query(By.directive(BoxplotDirective))).toBeNull();
  });
});
