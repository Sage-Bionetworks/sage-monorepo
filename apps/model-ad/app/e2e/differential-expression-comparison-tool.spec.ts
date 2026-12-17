import { expect, Page, test } from '@playwright/test';
import { MAX_PIN_LIMIT } from '@sagebionetworks/explorers/constants';
import {
  CATEGORY_DROPDOWN_INDEX,
  CATEGORY_OPTION_INDEX,
  clickViewDetailsButtonByName,
  ColumnConfig,
  expectCategories,
  expectCategoriesParams,
  expectComparisonToolTableLoaded,
  expectFilterChiclets,
  expectFiltersParams,
  expectPinnedParams,
  expectPinnedResultsCount,
  expectPinnedRows,
  expectSearchResults,
  expectViewNounLabels,
  getCategoriesQueryParams,
  getHeatmapDetailsPanelSubHeadings,
  getPinnedTable,
  getQueryParamFromValues,
  getQueryParamsFromRecords,
  getRowByName,
  getUnpinnedTable,
  getVisibleHeatmapCircleButtons,
  navigateViaHeaderNav,
  pinByName,
  PinLimitCopy,
  runFilterPanelTests,
  runHeatmapDetailsPanelTests,
  searchViaFilterbox,
  selectCategoryOption,
  testClickColumnTogglesSortOrder,
  testClickColumnUpdatesSortUrl,
  testClickDifferentColumnsReplacesSingleSort,
  testFilterSelectionRestoredFromUrl,
  testFilterSelectionUpdatesUrl,
  testFiltersRemovedFromUrlOnClearAll,
  testFullCaseInsensitiveMatch,
  testMetaClickBuildsMultiColumnSort,
  testMetaClickTogglesExistingSortOrder,
  testMultiColumnSortRestoredFromUrl,
  testPinAllAcrossPages,
  testPinAllExceedsLimit,
  testPinLastItemLastPageGoesToPreviousPage,
  testPinsRemovedFromUrlOnClearAllPins,
  testSearchExcludesPinnedItems,
  testSortRestoredFromUrl,
  testTableReturnsToFirstPageWhenCategoriesChanged,
  testTableReturnsToFirstPageWhenFilterSelectedAndRemoved,
  testTableReturnsToFirstPageWhenSearchTermEnteredAndCleared,
  testTableReturnsToFirstPageWhenSortChanged,
  testUrlPinsExceedingLimitAreCapped,
  unPinByName,
} from '@sagebionetworks/explorers/testing/e2e';
import { Proteomics, Transcriptomics } from '@sagebionetworks/model-ad/api-client';
import {
  COMPARISON_TOOL_HEADER_TITLES,
  DIFFERENTIAL_EXPRESSION_CT_PAGE as CT_PAGE,
  DIFFERENTIAL_EXPRESSION_NAV_TRAILS,
  DIFFERENTIAL_EXPRESSION_DROPDOWN_INDEX as DROPDOWN_INDEX,
  DIFFERENTIAL_EXPRESSION_CEREBRAL_CORTEX_TISSUE as CEREBRAL_CORTEX_TISSUE,
  DIFFERENTIAL_EXPRESSION_HEMIBRAIN_TISSUE as HEMIBRAIN_TISSUE,
  DIFFERENTIAL_EXPRESSION_PROTEIN_CATEGORY as PROTEIN_MAIN_CATEGORY,
  DIFFERENTIAL_EXPRESSION_PROTEIN_HEMIBRAIN_CATEGORIES as proteinCategories,
  DIFFERENTIAL_EXPRESSION_RNA_CATEGORY as RNA_MAIN_CATEGORY,
  DIFFERENTIAL_EXPRESSION_RNA_HEMIBRAIN_CATEGORIES as rnaHemibrainCategories,
} from './constants';
import {
  fetchComparisonToolConfig,
  fetchProteinRows,
  fetchProteomics,
  fetchRnaRows,
  fetchTranscriptomics,
  getEnsemblGeneId,
  getProteinIds,
  getRowIds,
  navigateToComparison,
} from './helpers/comparison-tool';

const categories = [RNA_MAIN_CATEGORY, 'Tissue - Hippocampus'];
const categoriesQueryParams = getQueryParamFromValues(categories, 'categories');
const models = ['3xTg-AD', 'Abca7*V1599M'];
const modelsQueryParams = getQueryParamFromValues(models, 'models');
const categoriesAndModelsQueryParameters = [categoriesQueryParams, modelsQueryParams].join('&');
const modelsFilterParams = { name: models };
const cacul1EnsemblGeneId = 'ENSMUSG00000033417';
const cacul1Matches = [
  `${cacul1EnsemblGeneId}~3xTg-AD~Female`,
  `${cacul1EnsemblGeneId}~3xTg-AD~Male`,
  `${cacul1EnsemblGeneId}~Abca7*V1599M~Female`,
  `${cacul1EnsemblGeneId}~Abca7*V1599M~Male`,
];
const ensaEnsemblGeneId = 'ENSMUSG00000038619';
const ensaMatches = [
  `${ensaEnsemblGeneId}~3xTg-AD~Female`,
  `${ensaEnsemblGeneId}~3xTg-AD~Male`,
  `${ensaEnsemblGeneId}~Abca7*V1599M~Female`,
  `${ensaEnsemblGeneId}~Abca7*V1599M~Male`,
]; // Ensa
const plecGeneSymbol = 'plec';
const plecMatches = [
  'ENSMUSG00000022565~3xTg-AD~Female',
  'ENSMUSG00000022565~3xTg-AD~Male',
  'ENSMUSG00000022565~Abca7*V1599M~Female',
  'ENSMUSG00000022565~Abca7*V1599M~Male',
]; // Plec
const noGeneSymbolEnsemblGeneId = 'ENSMUSG00000037982';
const noGeneSymbolMatches = [
  `${noGeneSymbolEnsemblGeneId}~Abca7*V1599M~Female`,
  `${noGeneSymbolEnsemblGeneId}~Abca7*V1599M~Male`,
];
const tmpoGene = 'ENSMUSG00000019961~LOAD2~Male'; // Tmpo, which has both RNA and Protein rows
const tmpoFemaleGene = 'ENSMUSG00000019961~LOAD2~Female';
// Tmpo has no LOAD2 RNA rows in Cerebral Cortex
const rnaCerebralCortexCategories = [RNA_MAIN_CATEGORY, CEREBRAL_CORTEX_TISSUE];
const rnaOnlyGene = 'ENSMUSG00000086714~LOAD2~Male'; // has RNA rows but no Protein rows
const proteinOnlyGene = 'ENSMUSG00000005681~LOAD2~Female'; // Apoa2, which has no RNA rows
// A filter both views offer
const sexFilterParams = { sexes: ['Male'] };
const sexFilterChiclets = { Sex: ['Male'] };

const expectIndividualDetailsPopup = async (
  popup: Page,
  detailsPath: string,
  row: Transcriptomics | Proteomics,
  modality: 'RNA' | 'Protein',
) => {
  const modelQueryParam =
    row.model_group === null ? { model: row.name.link_text } : { modelGroup: row.model_group };

  await popup.waitForURL((url) => url.pathname === detailsPath);
  expect(Object.fromEntries(new URL(popup.url()).searchParams)).toEqual({
    ...modelQueryParam,
    tissue: row.tissue,
  });
  await expect(
    popup.getByRole('heading', {
      level: 2,
      name: `Individual ${modality} Expression (${row.tissue})`,
    }),
  ).toBeVisible();
};

const NO_GENES_FOUND_MESSAGE = 'No genes found...';
const NO_PROTEINS_FOUND_MESSAGE = 'No proteins found...';
const RNA_PIN_LIMIT_COPY: PinLimitCopy = {
  pinnedLabels: ['Pinned Results', `${MAX_PIN_LIMIT} Genes`],
  toast: `Only ${MAX_PIN_LIMIT} genes were pinned, because you reached the maximum of ${MAX_PIN_LIMIT} pinned genes.`,
  tooltip: `You have already pinned the maximum number of results (${MAX_PIN_LIMIT} genes). You must unpin some results before you can pin more.`,
};

const navigateToProteinViaHeaderNav = async (page: Page, shouldCloseTutorialDialog: boolean) => {
  await navigateViaHeaderNav(page, DIFFERENTIAL_EXPRESSION_NAV_TRAILS.PROTEIN);
  await expectComparisonToolTableLoaded(
    page,
    COMPARISON_TOOL_HEADER_TITLES[CT_PAGE] ?? CT_PAGE,
    shouldCloseTutorialDialog,
  );
};

const expectPinsAndSexFilter = async (page: Page, pinnedItems: string[]) => {
  await expectPinnedParams(page, pinnedItems);
  await expectPinnedRows(page, pinnedItems);
  await expectFiltersParams(page, sexFilterParams);
  await expectFilterChiclets(page, sexFilterChiclets);
};

test.describe('differential expression', () => {
  runFilterPanelTests(async (page) =>
    navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams),
  );
  runHeatmapDetailsPanelTests(async (page) =>
    navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams),
  );

  // The header links name only the main category, so the CT resolves the default tissue and writes
  // the full selection to the URL. The two tests below assert that selection in both places.
  test('header dropdown navigates to the RNA view', async ({ page }) => {
    // Start on a non-default tissue so the assertions below can only pass if the header link
    // resolved the selection, rather than the CT keeping the tissue already in the URL.
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams);
    await expectCategoriesParams(page, categories);

    // The tutorial dialog is only shown on the first visit to a comparison tool
    await navigateToComparison(page, CT_PAGE, false, 'link');

    // Goes to default tissue for the RNA main category
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectCategories(page, rnaHemibrainCategories);
  });

  // COMPARISON_TOOL_NAV_TRAILS keys 'Differential Expression' to the default RNA sub-link, so
  // navigate through the Protein trail explicitly rather than via navigateToComparison.
  test('header dropdown navigates to the Protein view', async ({ page }) => {
    // The tutorial dialog is only shown on the first visit to a comparison tool
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams);
    await expectCategoriesParams(page, categories);

    await navigateToProteinViaHeaderNav(page, false);

    await expectCategoriesParams(page, proteinCategories);
    await expectCategories(page, proteinCategories);
  });

  test('header dropdown switches from the RNA view to the Protein view and back, keeping pins and filters', async ({
    page,
  }) => {
    const rnaPins = getRowIds(await fetchRnaRows(page, [rnaOnlyGene, tmpoGene]));
    expect(rnaPins).toHaveLength(2);
    expect(await fetchProteinRows(page, [rnaOnlyGene])).toHaveLength(0);
    const tmpoProteinIds = getRowIds(await fetchProteinRows(page, [tmpoGene]));
    expect(tmpoProteinIds.length).toBeGreaterThan(0);
    const queryParameters = getQueryParamsFromRecords({
      categories: rnaHemibrainCategories,
      pinned: rnaPins,
      ...sexFilterParams,
    });

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinsAndSexFilter(page, rnaPins);

    await navigateToProteinViaHeaderNav(page, false);
    await expectCategoriesParams(page, proteinCategories);
    await expectPinsAndSexFilter(page, tmpoProteinIds);

    await navigateToComparison(page, CT_PAGE, false, 'link');
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectPinsAndSexFilter(page, rnaPins);
  });

  test('header dropdown switches from the Protein view to the RNA view and back, keeping pins and filters', async ({
    page,
  }) => {
    const proteinRows = await fetchProteinRows(page, [proteinOnlyGene, tmpoGene]);
    expect(getProteinIds(proteinRows, proteinOnlyGene)).not.toHaveLength(0);
    expect(await fetchRnaRows(page, [proteinOnlyGene])).toHaveLength(0);
    const proteinPins = getRowIds(proteinRows);
    const queryParameters = getQueryParamsFromRecords({
      categories: proteinCategories,
      pinned: proteinPins,
      ...sexFilterParams,
    });

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinsAndSexFilter(page, proteinPins);

    await navigateToComparison(page, CT_PAGE, false, 'link');
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectPinsAndSexFilter(page, [tmpoGene]);

    await navigateToProteinViaHeaderNav(page, false);
    await expectCategoriesParams(page, proteinCategories);
    await expectPinsAndSexFilter(page, proteinPins);
  });

  test('pins made in the Protein view return in RNA after switching through a tissue where they have no rows', async ({
    page,
  }) => {
    const tmpoGenes = [tmpoGene, tmpoFemaleGene];
    const proteinPins = getRowIds(await fetchProteinRows(page, tmpoGenes));
    expect(proteinPins).not.toHaveLength(0);
    const rnaPins = getRowIds(await fetchRnaRows(page, tmpoGenes));
    expect(rnaPins).toHaveLength(tmpoGenes.length);
    expect(await fetchRnaRows(page, tmpoGenes, rnaCerebralCortexCategories)).toHaveLength(0);
    const queryParameters = getQueryParamsFromRecords({
      categories: proteinCategories,
      pinned: proteinPins,
    });

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedParams(page, proteinPins);
    await expectPinnedRows(page, proteinPins);

    await selectCategoryOption(page, DROPDOWN_INDEX.MAIN_CATEGORY, RNA_MAIN_CATEGORY);
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectPinnedParams(page, rnaPins);
    await expectPinnedRows(page, rnaPins);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, CEREBRAL_CORTEX_TISSUE);
    await expectCategoriesParams(page, rnaCerebralCortexCategories);
    await expectPinnedParams(page, []);
    await expectPinnedResultsCount(page, 0, ['Pinned Results', '0 Genes 2 hidden']);
    await expect(page.getByText('No matching genes exist in the current view.')).toBeVisible();

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, HEMIBRAIN_TISSUE);
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectPinnedParams(page, rnaPins);
    await expectPinnedRows(page, rnaPins);

    await selectCategoryOption(page, DROPDOWN_INDEX.MAIN_CATEGORY, PROTEIN_MAIN_CATEGORY);
    await expectCategoriesParams(page, proteinCategories);
    await expectPinnedParams(page, proteinPins);
    await expectPinnedRows(page, proteinPins);
  });

  test('back after switching views from the header dropdown leaves the comparison tool', async ({
    page,
  }) => {
    await page.goto('/');
    await navigateToComparison(page, CT_PAGE, true, 'link');
    await navigateToProteinViaHeaderNav(page, false);
    await expectCategoriesParams(page, proteinCategories);

    await page.goBack();

    await expect.poll(() => new URL(page.url()).pathname).toBe('/');
  });

  test('header dropdown navigates to the Protein view after leaving the RNA view', async ({
    page,
  }) => {
    await page.goto('/');
    await navigateToComparison(page, CT_PAGE, true, 'link');
    await expectCategoriesParams(page, rnaHemibrainCategories);

    await page.getByRole('link', { name: 'Home' }).click();
    await navigateToProteinViaHeaderNav(page, false);

    await expectCategoriesParams(page, proteinCategories);
    await expectCategories(page, proteinCategories);
  });

  test('header dropdown navigates to the RNA view after leaving the Protein view, keeping pins and the other CT state', async ({
    page,
  }) => {
    const otherCtPage = 'Disease Correlation';
    const tmpoEnsemblGeneId = getEnsemblGeneId(tmpoGene);
    const [tmpoProteinId] = getProteinIds(await fetchProteinRows(page, [tmpoGene]), tmpoGene);
    expect(tmpoProteinId).toBeDefined();

    await page.goto('/');
    await navigateToProteinViaHeaderNav(page, true);
    await searchViaFilterbox(page, tmpoEnsemblGeneId);
    await pinByName(getUnpinnedTable(page), page, tmpoProteinId);
    await expectPinnedParams(page, [tmpoProteinId]);

    // A non-default category, so the final assertions can only pass if that CT kept its cache
    await navigateToComparison(page, otherCtPage, true, 'link');
    const otherCtCategory = await selectCategoryOption(
      page,
      CATEGORY_DROPDOWN_INDEX.first,
      CATEGORY_OPTION_INDEX.second,
    );
    await expect.poll(() => getCategoriesQueryParams(page.url())).toContain(otherCtCategory);
    const otherCtCategories = getCategoriesQueryParams(page.url());

    await navigateToComparison(page, CT_PAGE, true, 'link');
    await expectCategoriesParams(page, rnaHemibrainCategories);
    await expectCategories(page, rnaHemibrainCategories);
    await expectPinnedParams(page, [tmpoGene]);
    await expectPinnedRows(page, [tmpoGene]);

    await navigateToComparison(page, otherCtPage, true, 'link');
    await expectCategoriesParams(page, otherCtCategories);
    await expectCategories(page, otherCtCategories);
  });

  test('heatmap details panel sub-heading includes the model name', async ({ page }) => {
    const modelName = '3xTg-AD';
    const pinnedItem = `ENSMUSG00000000001~${modelName}~Female`; // Gnai3
    const queryParameters = [
      categoriesQueryParams,
      getQueryParamFromValues([pinnedItem], 'pinned'),
    ].join('&');

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, [pinnedItem]);

    const heatmapButton = getVisibleHeatmapCircleButtons(getPinnedTable(page)).first();
    await expect(heatmapButton).toBeVisible();
    await heatmapButton.click();

    await expect(getHeatmapDetailsPanelSubHeadings(page).first()).toContainText(modelName);
  });

  test('filterbox search without comma returns partial case-insensitive matches', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, 'acul', cacul1Matches);
  });

  test('filterbox search excludes pinned items from results', async ({ page }) => {
    const queryParameters = [
      categoriesAndModelsQueryParameters,
      getQueryParamFromValues(cacul1Matches, 'pinned'),
    ].join('&');
    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await testSearchExcludesPinnedItems(
      page,
      cacul1Matches,
      'acul',
      'cacul1,',
      NO_GENES_FOUND_MESSAGE,
    );
  });

  test('pinned header and result labels use the gene noun', async ({ page }) => {
    const queryParameters = [
      categoriesQueryParams,
      getQueryParamFromValues(cacul1Matches, 'pinned'),
    ].join('&');
    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedResultsCount(page, cacul1Matches.length, ['Pinned Results', '4 Genes']);
    await expectViewNounLabels(page, 'Genes', plecGeneSymbol);
  });

  test('filterbox search with commas returns full, case-insensitive matches', async ({ page }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await testFullCaseInsensitiveMatch(
      page,
      'fer,',
      [
        'ENSMUSG00000000127~3xTg-AD~Female',
        'ENSMUSG00000000127~3xTg-AD~Male',
        'ENSMUSG00000000127~Abca7*V1599M~Female',
        'ENSMUSG00000000127~Abca7*V1599M~Male',
      ], // Fer
      'ENSMUSG00000027356~3xTg-AD~Female', // Fermt1
    );
  });

  test('filterbox search partial case-insensitive matches with special characters', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, '(r', [
      'ENSMUSG00000086429~3xTg-AD~Female',
      'ENSMUSG00000086429~3xTg-AD~Male',
      'ENSMUSG00000086429~Abca7*V1599M~Female',
      'ENSMUSG00000086429~Abca7*V1599M~Male',
    ]); // Gt(ROSA)26Sor
  });

  test('filterbox search with full ensembl gene id returns rows for that gene', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, ensaEnsemblGeneId, ensaMatches);
  });

  test('filterbox search with lowercase full ensembl gene id returns rows for that gene', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, ensaEnsemblGeneId.toLowerCase(), ensaMatches);
  });

  test('filterbox search with comma-separated ensembl gene id and gene symbol returns both genes', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, `${ensaEnsemblGeneId},${plecGeneSymbol}`, [
      ...ensaMatches,
      ...plecMatches,
    ]);
  });

  test('filterbox search with full ensembl gene id returns rows for a gene without a gene symbol', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, noGeneSymbolEnsemblGeneId, noGeneSymbolMatches);
  });

  test('filterbox search with partial ensembl gene id matches rows without a gene symbol', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await expectSearchResults(page, noGeneSymbolEnsemblGeneId.slice(0, -1), noGeneSymbolMatches);
  });

  test('filterbox search with partial ensembl gene id matches gene symbols and ensembl gene ids', async ({
    page,
  }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await searchViaFilterbox(page, 'ens');

    const unpinnedTable = getUnpinnedTable(page);
    for (const rowName of [...ensaMatches, ...noGeneSymbolMatches]) {
      await expect(getRowByName(unpinnedTable, page, rowName)).toBeVisible();
    }
  });

  test('Pin All pins every matching row, including rows on later pages', async ({ page }) => {
    // Three full gene matches across both models and both sexes: more rows than one page holds,
    // but still under the pin limit
    const searchTerm = 'cacul1,ensa,plec';
    const transcriptomics = await fetchTranscriptomics(page, categories, modelsFilterParams, {
      search: searchTerm,
    });

    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    const pinnedIds = transcriptomics.map((row) => row.composite_id);
    await testPinAllAcrossPages(
      page,
      searchTerm,
      pinnedIds,
      ['Pinned Results', `${pinnedIds.length} Genes`],
      NO_GENES_FOUND_MESSAGE,
    );
  });

  test('Pin All pins every matching row for the protein main category', async ({ page }) => {
    // Eight ABCA-family genes across both sexes: more rows than one page holds, but still under
    // the pin limit
    const proteinSearchTerm = 'abca';

    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams);
    await selectCategoryOption(page, DROPDOWN_INDEX.MAIN_CATEGORY, PROTEIN_MAIN_CATEGORY);

    // The tissue dropdown re-populates for the protein modality, so query the categories the app
    // actually selected rather than assuming a tissue
    await expect.poll(() => getCategoriesQueryParams(page.url())[0]).toBe(PROTEIN_MAIN_CATEGORY);
    const proteinCategories = getCategoriesQueryParams(page.url());
    expect(proteinCategories.length).toBeGreaterThan(1);

    const proteomics = await fetchProteomics(
      page,
      proteinCategories,
      {},
      { search: proteinSearchTerm },
    );

    const pinnedIds = proteomics.map((row) => row.composite_id);
    const pinnedGeneCount = new Set(proteomics.map((row) => row.rna_composite_id)).size;
    await testPinAllAcrossPages(
      page,
      proteinSearchTerm,
      pinnedIds,
      ['Pinned Results', `${pinnedGeneCount} Genes`, `${pinnedIds.length} Proteins`],
      NO_PROTEINS_FOUND_MESSAGE,
    );
  });

  test('Pin All stops at the maximum number of pinned items', async ({ page }) => {
    const searchTerm = 'a';
    const transcriptomics = await fetchTranscriptomics(page, categories, modelsFilterParams, {
      search: searchTerm,
      remainingBudget: MAX_PIN_LIMIT,
    });

    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await testPinAllExceedsLimit(
      page,
      searchTerm,
      transcriptomics.map((row) => row.composite_id),
      RNA_PIN_LIMIT_COPY,
    );
  });

  test('pinned items in the URL are capped at the maximum number of pinned items', async ({
    page,
  }) => {
    const searchTerm = 'a';
    const transcriptomics = await fetchTranscriptomics(page, categories, modelsFilterParams, {
      search: searchTerm,
    });
    // More pins than the limit allows, while staying within the 100 rows a single request returns
    const urlPinnedCount = MAX_PIN_LIMIT + 10;
    const pinnedItems = transcriptomics.slice(0, urlPinnedCount).map((row) => row.composite_id);
    expect(pinnedItems).toHaveLength(urlPinnedCount);

    const queryParameters = [
      categoriesAndModelsQueryParameters,
      getQueryParamFromValues(pinnedItems, 'pinned'),
    ].join('&');

    await testUrlPinsExceedingLimitAreCapped(
      page,
      () => navigateToComparison(page, CT_PAGE, true, 'url', queryParameters),
      pinnedItems,
      searchTerm,
      RNA_PIN_LIMIT_COPY,
    );
  });

  test('pinned items are cached when switching between categories', async ({ page }) => {
    const firstCategories = [RNA_MAIN_CATEGORY, 'Tissue - Hippocampus'];
    const pinnedItems = [
      'ENSMUSG00000000001~5xFAD (UCI)~Female',
      'ENSMUSG00000000001~5xFAD (UCI)~Male',
    ]; // Gnai3
    const queryParameters = [
      getQueryParamFromValues(firstCategories, 'categories'),
      getQueryParamFromValues(pinnedItems, 'pinned'),
    ].join('&');

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, pinnedItems);
    await expectPinnedParams(page, pinnedItems);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, CEREBRAL_CORTEX_TISSUE);

    await expectPinnedRows(page, pinnedItems);
    await expectPinnedParams(page, pinnedItems);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, 'Tissue - Hippocampus');

    await expectPinnedRows(page, pinnedItems);
    await expectPinnedParams(page, pinnedItems);
  });

  test('pinned items cache is reset when new item is pinned', async ({ page }) => {
    const firstCategories = [RNA_MAIN_CATEGORY, 'Tissue - Hippocampus'];
    const initialPinned = ['ENSMUSG00000000001~5xFAD (UCI)~Female']; // Gnai3
    const afterPinPinned = [
      'ENSMUSG00000000001~5xFAD (UCI)~Female',
      'ENSMUSG00000000001~5xFAD (UCI)~Male',
    ];

    const queryParameters = [
      getQueryParamFromValues(firstCategories, 'categories'),
      getQueryParamFromValues(initialPinned, 'pinned'),
    ].join('&');

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, initialPinned);
    await expectPinnedParams(page, initialPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, CEREBRAL_CORTEX_TISSUE);

    await expectPinnedRows(page, initialPinned);
    await expectPinnedParams(page, initialPinned);

    await searchViaFilterbox(page, 'gnai3');
    await pinByName(getUnpinnedTable(page), page, 'ENSMUSG00000000001~5xFAD (UCI)~Male');
    await expectPinnedRows(page, afterPinPinned);
    await expectPinnedParams(page, afterPinPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, 'Tissue - Hippocampus');

    await expectPinnedRows(page, afterPinPinned);
    await expectPinnedParams(page, afterPinPinned);
  });

  test('pinned items cache is reset when new item is unpinned', async ({ page }) => {
    const firstCategories = [RNA_MAIN_CATEGORY, 'Tissue - Hippocampus'];
    const initialPinned = [
      'ENSMUSG00000000001~5xFAD (UCI)~Female',
      'ENSMUSG00000000001~5xFAD (UCI)~Male',
    ]; // Gnai3
    const afterUnpinPinned = ['ENSMUSG00000000001~5xFAD (UCI)~Male'];

    const queryParameters = [
      getQueryParamFromValues(firstCategories, 'categories'),
      getQueryParamFromValues(initialPinned, 'pinned'),
    ].join('&');

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, initialPinned);
    await expectPinnedParams(page, initialPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, CEREBRAL_CORTEX_TISSUE);

    await expectPinnedRows(page, initialPinned);
    await expectPinnedParams(page, initialPinned);

    await unPinByName(getPinnedTable(page), page, 'ENSMUSG00000000001~5xFAD (UCI)~Female');
    await expectPinnedRows(page, afterUnpinPinned);
    await expectPinnedParams(page, afterUnpinPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, 'Tissue - Hippocampus');

    await expectPinnedRows(page, afterUnpinPinned);
    await expectPinnedParams(page, afterUnpinPinned);
  });

  test('pinned table and URL should only include currently visible pinned items from cache', async ({
    page,
  }) => {
    const firstCategories = [RNA_MAIN_CATEGORY, 'Tissue - Hippocampus'];
    const firstPinned = [
      'ENSMUSG00000000001~3xTg-AD~Female',
      'ENSMUSG00000000001~5xFAD (UCI)~Female',
      'ENSMUSG00000000001~Abca7*V1599M~Female',
    ]; // Gnai3
    const queryParameters = [
      getQueryParamFromValues(firstCategories, 'categories'),
      getQueryParamFromValues(firstPinned, 'pinned'),
    ].join('&');
    const expectedSecondPinned = ['ENSMUSG00000000001~5xFAD (UCI)~Female'];

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, firstPinned);
    await expectPinnedParams(page, firstPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, CEREBRAL_CORTEX_TISSUE);

    await expectPinnedRows(page, expectedSecondPinned);
    await expectPinnedParams(page, expectedSecondPinned);

    await selectCategoryOption(page, DROPDOWN_INDEX.TISSUE, 'Tissue - Hippocampus');

    await expectPinnedRows(page, firstPinned);
    await expectPinnedParams(page, firstPinned);
  });

  test('pinned items are removed from URL when Clear All Pins is clicked', async ({ page }) => {
    const queryParameters = [
      categoriesQueryParams,
      getQueryParamFromValues(cacul1Matches, 'pinned'),
    ].join('&');

    await navigateToComparison(page, CT_PAGE, true, 'url', queryParameters);
    await expectPinnedRows(page, cacul1Matches);
    await testPinsRemovedFromUrlOnClearAllPins(page, cacul1Matches);
  });

  test('table loads previous page when last item on last page is pinned', async ({ page }) => {
    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesAndModelsQueryParameters);
    await testPinLastItemLastPageGoesToPreviousPage(page);
  });

  test('table returns to first page when filter selected and removed', async ({ page }) => {
    const configs = await fetchComparisonToolConfig(page, CT_PAGE);
    const config = configs[0];
    const categories = config.dropdowns;
    const filters = config.filters;
    expect(filters.length).toBeGreaterThan(1);
    const filter = filters[0];

    await navigateToComparison(
      page,
      CT_PAGE,
      true,
      'url',
      getQueryParamFromValues(categories, 'categories'),
    );
    await testTableReturnsToFirstPageWhenFilterSelectedAndRemoved(
      page,
      filter.name,
      filter.values[0],
    );
  });

  test('table returns to first page when search term entered and cleared', async ({ page }) => {
    await navigateToComparison(page, CT_PAGE, true);
    await testTableReturnsToFirstPageWhenSearchTermEnteredAndCleared(page);
  });

  test('table returns to first page when categories changed', async ({ page }) => {
    await navigateToComparison(page, CT_PAGE, true);
    await testTableReturnsToFirstPageWhenCategoriesChanged(page);
  });

  test('table returns to first page when sort changed', async ({ page }) => {
    await navigateToComparison(page, CT_PAGE, true);
    await testTableReturnsToFirstPageWhenSortChanged(page);
  });

  test('link for model with special characters opens model details page', async ({ page }) => {
    const specialModel = '5xFAD (IU/Jax/Pitt)';
    const specialModelEncoded = '5xFAD%20%2528IU%252FJax%252FPitt%2529';

    await navigateToComparison(page, CT_PAGE, true);

    const popupPromise = page.waitForEvent('popup');
    const link = page.getByRole('link', { name: specialModel }).first();
    await link.click();
    const popup = await popupPromise;

    await popup.waitForURL((url) =>
      url.toString().endsWith(`/models/${specialModelEncoded}?modelOrganism=mouse`),
    );
    await expect(popup.getByRole('heading', { level: 1, name: specialModel })).toBeVisible();
  });

  test('view details button opens the gene details page in a new tab', async ({ page }) => {
    const [firstRow] = await fetchTranscriptomics(page, categories);

    await navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams);

    const popupPromise = page.waitForEvent('popup');
    await clickViewDetailsButtonByName(getUnpinnedTable(page), page, firstRow.composite_id);
    const popup = await popupPromise;

    await expectIndividualDetailsPopup(
      popup,
      `/genes/${firstRow.ensembl_gene_id}`,
      firstRow,
      'RNA',
    );
  });

  test('view details button opens the protein details page in a new tab', async ({ page }) => {
    const [firstRow] = await fetchProteomics(page, proteinCategories);

    await navigateToComparison(
      page,
      CT_PAGE,
      true,
      'url',
      getQueryParamFromValues(proteinCategories, 'categories'),
    );

    const popupPromise = page.waitForEvent('popup');
    await clickViewDetailsButtonByName(getUnpinnedTable(page), page, firstRow.composite_id);
    const popup = await popupPromise;

    await expectIndividualDetailsPopup(
      popup,
      `/proteins/${firstRow.unique_id}`,
      firstRow,
      'Protein',
    );
  });

  test('sex filter returns only results for the selected sex', async ({ page }) => {
    const results = await fetchTranscriptomics(page, categories, { sex: ['Female'] });

    expect(results.length).toBeGreaterThan(0);
    expect(results.every((result) => result.sex === 'Female')).toBe(true);
  });

  test.describe('sort URL sync', () => {
    // Columns: 0=Gene (gene_symbol), 1=Model (name), 2=Control, 3=4 months, 4=12 months
    // Default sort: gene_symbol ASC, name ASC

    const sortColumns: ColumnConfig[] = [
      { name: '4 months', field: '4 months' },
      { name: '12 months', field: '12 months' },
      { name: 'Control', field: 'matched_control' },
    ];

    test('clicking column updates URL with sortFields and sortOrders', async ({ page }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testClickColumnUpdatesSortUrl(page, sortColumns[0].name, sortColumns[0].field);
    });

    test('clicking same column toggles between descending and ascending', async ({ page }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testClickColumnTogglesSortOrder(page, sortColumns[0].name, sortColumns[0].field);
    });

    test('sort is restored from URL on page load', async ({ page }) => {
      await navigateToComparison(
        page,
        CT_PAGE,
        true,
        'url',
        `${categoriesQueryParams}&sortFields=4%20months&sortOrders=1`,
      );
      await testSortRestoredFromUrl(page, sortColumns[0].name, sortColumns[0].field);
    });

    test('clicking different columns in sequence replaces single-column sort', async ({ page }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testClickDifferentColumnsReplacesSingleSort(page, sortColumns);
    });

    test('Meta+click builds multi-column sort and regular click resets', async ({ page }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testMetaClickBuildsMultiColumnSort(page, sortColumns);
    });

    test('multi-column sort is restored from URL', async ({ page }) => {
      await navigateToComparison(
        page,
        CT_PAGE,
        true,
        'url',
        `${categoriesQueryParams}&sortFields=4%20months,12%20months&sortOrders=-1,1`,
      );
      await testMultiColumnSortRestoredFromUrl(page, sortColumns.slice(0, 2), sortColumns[2]);
    });

    test('Meta+click on existing sort columns toggles their order', async ({ page }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testMetaClickTogglesExistingSortOrder(page, sortColumns.slice(0, 2));
    });
  });

  test.describe('filter URL sync', () => {
    test('filter selections are added to URL when selected and removed when cleared', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testFilterSelectionUpdatesUrl(page, 'modelTypes', 'Model Type', 'Familial AD');
    });

    test('sex filter selections are added to URL when selected and removed when cleared', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true);
      await testFilterSelectionUpdatesUrl(page, 'sexes', 'Sex', 'Female');
    });

    test('filter selections are restored from URL on page load', async ({ page }) => {
      const expectedFilterParams = {
        biodomains: ['Apoptosis', 'Epigenetic', 'Myelination'],
        models: ['APOE4'],
        sexes: ['Female'],
      };
      const expectedSelectedFilters = {
        'Biological Domain': ['Apoptosis', 'Epigenetic', 'Myelination'],
        'Mouse Model': ['APOE4'],
        Sex: ['Female'],
      };

      await navigateToComparison(
        page,
        CT_PAGE,
        true,
        'url',
        getQueryParamsFromRecords(expectedFilterParams),
      );
      await testFilterSelectionRestoredFromUrl(page, expectedFilterParams, expectedSelectedFilters);
    });

    test('filters are removed from URL when Clear All is clicked', async ({ page }) => {
      const expectedInitialFilterParams = {
        modelTypes: ['Familial AD'],
        biodomains: ['Apoptosis', 'Epigenetic', 'Myelination'],
        sexes: ['Female'],
      };

      await navigateToComparison(
        page,
        CT_PAGE,
        true,
        'url',
        getQueryParamsFromRecords(expectedInitialFilterParams),
      );
      await testFiltersRemovedFromUrlOnClearAll(page, expectedInitialFilterParams);
    });
  });

  // Share URLs created before sex moved from a category dropdown to a table column carry a trailing
  // `Sex - <cohort>` category and pinned ids without a sex segment, which the route guard replaces
  // with the current URL format before the tool loads. The full redirect matrix is covered by the
  // guard's unit spec; these tests are what prove the guard is wired to the route and that its
  // output resolves against real data. Their values are chosen to be the hardest to encode: the `&`
  // in the both-sexes cohort, and a model whose parentheses and slash go through the app's
  // CustomUrlSerializer, which the unit spec does not use.
  test.describe('share URLs created before sex became a table column', () => {
    const rnaHemibrainCategoriesQueryParams = getQueryParamFromValues(
      rnaHemibrainCategories,
      'categories',
    );
    // The last category is an option of the removed Sex dropdown.
    const oldShareUrlCategories = [RNA_MAIN_CATEGORY, HEMIBRAIN_TISSUE, 'Sex - Females & Males'];
    const hemibrainModels = ['5xFAD (IU/Jax/Pitt)', 'APOE4'];
    const cacul1PinsWithoutSex = [
      `${cacul1EnsemblGeneId}~5xFAD (IU/Jax/Pitt)`,
      `${cacul1EnsemblGeneId}~APOE4`,
    ];
    // Each old pin stood for its gene and model in the selected cohort, which here is both sexes,
    // so it becomes a Female pin and a Male pin.
    const expectedCacul1PinsForBothSexes = [
      `${cacul1EnsemblGeneId}~5xFAD (IU/Jax/Pitt)~Female`,
      `${cacul1EnsemblGeneId}~5xFAD (IU/Jax/Pitt)~Male`,
      `${cacul1EnsemblGeneId}~APOE4~Female`,
      `${cacul1EnsemblGeneId}~APOE4~Male`,
    ];
    const noPins: string[] = [];
    const oldShareUrlQueryParams = [
      getQueryParamFromValues(oldShareUrlCategories, 'categories'),
      getQueryParamFromValues(cacul1PinsWithoutSex, 'pinned'),
      getQueryParamFromValues(hemibrainModels, 'models'),
    ].join('&');

    const expectSexCategoryDroppedAndPinsShownForBothSexes = async (page: Page) => {
      await expectCategoriesParams(page, rnaHemibrainCategories);
      await expectCategories(page, rnaHemibrainCategories);
      await expectPinnedParams(page, expectedCacul1PinsForBothSexes);
      await expectPinnedRows(page, expectedCacul1PinsForBothSexes);
    };

    // Simulates Back or Forward to a history entry from the open tool, which reaches the guard as a
    // query-only navigation.
    const navigateWithinToolToOldShareUrl = async (page: Page) => {
      const oldShareUrl = `${new URL(page.url()).pathname}?${oldShareUrlQueryParams}`;
      await page.evaluate((url) => {
        history.pushState(null, '', url);
        window.dispatchEvent(new PopStateEvent('popstate'));
      }, oldShareUrl);
    };

    test('opening an old share URL drops its Sex category and pins each gene and model for both sexes', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true, 'url', oldShareUrlQueryParams);

      await expectSexCategoryDroppedAndPinsShownForBothSexes(page);
    });

    // The tool's URL is all query params, so reaching an old share URL from the open tool is a
    // query-only navigation, which skips canActivate unless the route opts in. Back and Forward into
    // history from before the release take this path, and are simulated here with pushState and
    // popstate.
    test('reaching an old share URL from within the open tool drops its Sex category and pins each gene and model for both sexes', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true, 'url', rnaHemibrainCategoriesQueryParams);

      await navigateWithinToolToOldShareUrl(page);

      await expectSexCategoryDroppedAndPinsShownForBothSexes(page);
    });

    // The router replaces the old share URL's history entry rather than adding one, so Back leaves
    // for the page before the old link, and Forward returns to the updated URL. Neither can land on
    // the old share URL again.
    test('after opening an old share URL, back returns to the previous page and forward returns to the updated URL', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true, 'url', categoriesQueryParams);
      await navigateToComparison(page, CT_PAGE, false, 'url', oldShareUrlQueryParams);
      await expectSexCategoryDroppedAndPinsShownForBothSexes(page);

      await page.goBack();
      await expectCategoriesParams(page, categories);

      await page.goForward();
      await expectCategoriesParams(page, rnaHemibrainCategories);
      await expectPinnedParams(page, expectedCacul1PinsForBothSexes);
    });

    test('after reaching an old share URL from within the tool, back returns to the tool without pins and forward returns to the updated URL', async ({
      page,
    }) => {
      await navigateToComparison(page, CT_PAGE, true, 'url', rnaHemibrainCategoriesQueryParams);

      await navigateWithinToolToOldShareUrl(page);
      await expectSexCategoryDroppedAndPinsShownForBothSexes(page);

      await page.goBack();
      await expectCategoriesParams(page, rnaHemibrainCategories);
      await expectPinnedParams(page, noPins);

      await page.goForward();
      await expectCategoriesParams(page, rnaHemibrainCategories);
      await expectPinnedParams(page, expectedCacul1PinsForBothSexes);
    });
  });
});
