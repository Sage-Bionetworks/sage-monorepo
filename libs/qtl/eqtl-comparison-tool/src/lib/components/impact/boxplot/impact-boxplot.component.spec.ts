import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { By } from '@angular/platform-browser';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { BoxplotDirective } from '@sagebionetworks/explorers/charts-angular';
import { SynapseApiService } from '@sagebionetworks/explorers/services';
import { provideLoadingIconColors, synapseWikiMock } from '@sagebionetworks/explorers/testing';
import { eqtlPhenotypeMock } from '@sagebionetworks/qtl/testing';
import { ResolvedCellSubclass, resolveCellSubclass } from '@sagebionetworks/qtl/util';
import { render, screen, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { of } from 'rxjs';
import { impactPlotInfoLabel, impactPlotLoadingLabel } from '../impact-plot-labels';
import { ImpactBoxplotComponent } from './impact-boxplot.component';
import {
  IMPACT_BOXPLOT_MAX_BOX_WIDTH_PX,
  IMPACT_BOXPLOT_WIKI_PARAMS,
  impactBoxplotTitle,
} from './impact-boxplot.constants';

const astrocyteSubclass = resolveCellSubclass('astro');
const adaptiveImmuneSubclass = resolveCellSubclass('adaptiveimmune');
const astrocyteBoxplotName = impactBoxplotTitle(astrocyteSubclass.name);

async function setup(cellSubclass: ResolvedCellSubclass = astrocyteSubclass) {
  const user = userEvent.setup();
  const { fixture } = await render(ImpactBoxplotComponent, {
    providers: [provideHttpClient(), provideNoopAnimations(), provideLoadingIconColors()],
    componentInputs: { cellSubclass, expressionSummaries: eqtlPhenotypeMock.expression_summaries },
  });
  const boxplot = fixture.debugElement
    .query(By.directive(BoxplotDirective))
    .injector.get(BoxplotDirective);
  const getWikiMarkdown = jest
    .spyOn(TestBed.inject(SynapseApiService), 'getWikiMarkdown')
    .mockReturnValue(of(synapseWikiMock));
  return { user, boxplot, getWikiMarkdown };
}

describe('ImpactBoxplotComponent', () => {
  it('captions the chart with the cell subclass', async () => {
    await setup();
    expect(within(screen.getByRole('figure')).getByText(astrocyteBoxplotName)).toBeVisible();
  });

  it('opens the plot’s wiki from a named info button', async () => {
    const { user, getWikiMarkdown } = await setup();
    await user.click(
      within(screen.getByRole('figure')).getByRole('button', {
        name: impactPlotInfoLabel(astrocyteBoxplotName),
      }),
    );
    expect(getWikiMarkdown).toHaveBeenCalledWith(
      IMPACT_BOXPLOT_WIKI_PARAMS.ownerId,
      IMPACT_BOXPLOT_WIKI_PARAMS.wikiId,
    );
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

  it('caps each box at the width Figma draws it', async () => {
    const { boxplot } = await setup();
    expect(boxplot.maxBoxWidth).toBe(IMPACT_BOXPLOT_MAX_BOX_WIDTH_PX);
  });

  it('shows a named loading status in place of the chart while loading, keeping the caption', async () => {
    const { fixture } = await render(ImpactBoxplotComponent, {
      providers: [provideLoadingIconColors()],
      componentInputs: {
        cellSubclass: astrocyteSubclass,
        expressionSummaries: [],
        isLoading: true,
      },
    });
    expect(
      screen.getByRole('status', { name: impactPlotLoadingLabel(astrocyteBoxplotName) }),
    ).toBeVisible();
    const figure = screen.getByRole('figure', { name: astrocyteBoxplotName });
    expect(within(figure).getByText(astrocyteBoxplotName)).toBeVisible();
    expect(
      within(figure).getByRole('button', { name: impactPlotInfoLabel(astrocyteBoxplotName) }),
    ).toBeVisible();
    expect(fixture.debugElement.query(By.directive(BoxplotDirective))).toBeNull();
  });
});
