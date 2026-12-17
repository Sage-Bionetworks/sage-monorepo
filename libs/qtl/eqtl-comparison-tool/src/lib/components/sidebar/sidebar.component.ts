import { Component, computed, ElementRef, inject, signal, viewChildren } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { renderChartCanvas } from '@sagebionetworks/explorers/charts';
import {
  HelperService,
  HttpErrorReportLevelEnum,
  LoggerService,
  PlatformService,
  reportHttpError,
} from '@sagebionetworks/explorers/services';
import { DownloadDomImageComponent, FILE_TYPE_PNG } from '@sagebionetworks/explorers/ui';
import { DomCaptureOptions } from '@sagebionetworks/explorers/util';
import {
  Eqtl,
  EqtlPhenotype,
  EqtlPhenotypeQuery,
  EqtlPhenotypeService,
  GenotypeExpressionSummary,
} from '@sagebionetworks/qtl/api-client';
import { CellClass } from '@sagebionetworks/qtl/config';
import { MetadataChicletComponent } from '@sagebionetworks/qtl/ui';
import {
  findCellClass,
  findCellSubclass,
  formatGenomicLocation,
  getCellClassMutedColor,
  ResolvedCellSubclass,
  unknownCellClass,
  unknownCellSubclass,
} from '@sagebionetworks/qtl/util';
import { ImpactBoxplotComponent } from '../impact/boxplot/impact-boxplot.component';
import { ImpactDetails, ImpactDetailsComponent } from '../impact/details/impact-details.component';
import {
  ColoredCellClassEffectSize,
  ImpactForestPlotComponent,
} from '../impact/forest-plot/impact-forest-plot.component';
import { LegendComponent } from '../legend/legend.component';
import { EqtlComparisonToolService } from '../../services/eqtl-comparison-tool.service';
import {
  catchError,
  distinctUntilChanged,
  EMPTY,
  filter,
  map,
  Observable,
  of,
  switchMap,
} from 'rxjs';

export const SIDEBAR_TABS = [
  { value: 'impact', label: 'Impact' },
  { value: 'legend', label: 'Legend' },
] as const;

type SidebarTab = (typeof SIDEBAR_TABS)[number]['value'];

export const SIDEBAR_CHICLET_LIST_ARIA_LABEL = 'Selected eQTL';
const UNKNOWN_CELL_CLASS_ID_MESSAGE = 'Unknown cell class ID';
const UNKNOWN_CELL_SUBCLASS_ID_MESSAGE = 'Unknown cell subclass ID';
export const EQTL_PHENOTYPE_ERROR_MESSAGE = 'Error loading eQTL phenotype data';
export const SIDEBAR_NO_DATA_MESSAGE = 'No data available';
export const SIDEBAR_DOWNLOAD_BUTTON_LABEL = 'Download Selected Variant';
export const SIDEBAR_IMAGE_CAPTURE_OPTIONS: Readonly<DomCaptureOptions> = {
  pixelRatio: 4,
  transparentBackground: true,
  embedFonts: true,
  renderCanvas: renderChartCanvas,
};

interface SelectedEqtlView {
  variant: string;
  geneSymbol: string;
  cellClass: CellClass;
  cellClassBackgroundColor: string;
  cellSubclass: ResolvedCellSubclass;
  impactDetails: ImpactDetails;
  downloadFilename: string;
}

interface ImpactPlotData {
  expressionSummaries: GenotypeExpressionSummary[];
  effectSizes: ColoredCellClassEffectSize[];
}

// Empty data draws each chart's no-data state.
const NO_IMPACT_PLOT_DATA: ImpactPlotData = { expressionSummaries: [], effectSizes: [] };

interface LoadedImpactPlotData {
  eqtlId: string;
  plotData: ImpactPlotData;
}

function toEqtlPhenotypeQuery(eqtl: Eqtl): EqtlPhenotypeQuery {
  return {
    variant: eqtl.variant,
    ensemblGeneId: eqtl.ensembl_gene_id,
    cellTypeId: eqtl.cell_type_id,
  };
}

@Component({
  selector: 'qtl-eqtl-comparison-tool-sidebar',
  imports: [
    DownloadDomImageComponent,
    ImpactBoxplotComponent,
    ImpactDetailsComponent,
    ImpactForestPlotComponent,
    LegendComponent,
    MetadataChicletComponent,
  ],
  templateUrl: './sidebar.component.html',
  styleUrls: ['./sidebar.component.scss'],
})
export class SidebarComponent {
  private readonly logger = inject(LoggerService).forSource('SidebarComponent');
  private readonly helperService = inject(HelperService);
  private readonly platformService = inject(PlatformService);
  private readonly eqtlPhenotypeService = inject(EqtlPhenotypeService);
  private readonly comparisonToolService = inject(EqtlComparisonToolService);

  protected readonly chicletListAriaLabel = SIDEBAR_CHICLET_LIST_ARIA_LABEL;
  protected readonly noDataMessage = SIDEBAR_NO_DATA_MESSAGE;
  protected readonly downloadButtonLabel = SIDEBAR_DOWNLOAD_BUTTON_LABEL;
  protected readonly downloadFileType = FILE_TYPE_PNG;
  protected readonly imageCaptureOptions = SIDEBAR_IMAGE_CAPTURE_OPTIONS;

  private readonly selectedEqtl = this.comparisonToolService.selectedRow;

  protected readonly selectedEqtlView = computed(() => {
    const eqtl = this.selectedEqtl();
    return eqtl && this.toSelectedEqtlView(eqtl);
  });

  private readonly loadedImpactPlotData = toSignal(this.loadImpactPlotData());

  // Undefined while the selected row's plot data loads. Matched by row, so a row switch never shows
  // the previous row's plots.
  protected readonly impactPlotData = computed(() => {
    const eqtl = this.selectedEqtl();
    const loaded = this.loadedImpactPlotData();
    if (!eqtl || !loaded || loaded.eqtlId !== this.comparisonToolService.rowId(eqtl)) {
      return undefined;
    }
    return loaded.plotData;
  });

  protected readonly hasImpactPlotData = computed(() => {
    const plotData = this.impactPlotData();
    return (
      !!plotData && (plotData.expressionSummaries.length > 0 || plotData.effectSizes.length > 0)
    );
  });

  protected readonly tabs = SIDEBAR_TABS;

  protected readonly activeTab = signal<SidebarTab>('impact');

  private readonly tabButtons = viewChildren<ElementRef<HTMLButtonElement>>('tabButton');

  private loadImpactPlotData(): Observable<LoadedImpactPlotData> {
    if (!this.platformService.isBrowser) return EMPTY;

    return toObservable(this.selectedEqtl).pipe(
      filter((eqtl): eqtl is Eqtl => eqtl !== undefined),
      map((eqtl) => ({ eqtl, eqtlId: this.comparisonToolService.rowId(eqtl) })),
      distinctUntilChanged((previous, current) => previous.eqtlId === current.eqtlId),
      // switchMap cancels the request for a row that's no longer selected.
      switchMap(({ eqtl, eqtlId }) =>
        this.fetchImpactPlotData(eqtl).pipe(map((plotData) => ({ eqtlId, plotData }))),
      ),
    );
  }

  private fetchImpactPlotData(eqtl: Eqtl): Observable<ImpactPlotData> {
    return this.eqtlPhenotypeService.getEqtlPhenotype(toEqtlPhenotypeQuery(eqtl)).pipe(
      map((phenotype) => this.toImpactPlotData(phenotype)),
      catchError((error) => {
        reportHttpError(this.logger, EQTL_PHENOTYPE_ERROR_MESSAGE, {
          error,
          level: HttpErrorReportLevelEnum.Error,
        });
        return of(NO_IMPACT_PLOT_DATA);
      }),
    );
  }

  private toSelectedEqtlView(eqtl: Eqtl): SelectedEqtlView {
    const cellSubclass = this.lookUpCellSubclass(eqtl.cell_type_id, eqtl.composite_id);
    const { cellClass } = cellSubclass;
    return {
      variant: eqtl.variant,
      geneSymbol: eqtl.gene_symbol,
      cellClass,
      cellClassBackgroundColor: getCellClassMutedColor(cellClass),
      cellSubclass,
      impactDetails: {
        beta: String(eqtl.beta),
        pValue: eqtl.adj_p_val,
        variantLocation: formatGenomicLocation(eqtl.variant_location),
        geneLocation: formatGenomicLocation(eqtl.gene_location),
        cellClass: cellClass.name,
      },
      downloadFilename: this.helperService.cleanFilename(
        `${eqtl.variant}_${eqtl.gene_symbol}_${eqtl.cell_subclass_short}`,
      ),
    };
  }

  private toImpactPlotData(phenotype: EqtlPhenotype): ImpactPlotData {
    return {
      expressionSummaries: phenotype.expression_summaries,
      effectSizes: phenotype.effect_size_cell_class_data.map((effectSize) => ({
        ...effectSize,
        color: this.lookUpCellClass(effectSize.cell_type_id, phenotype.variant).color,
      })),
    };
  }

  private lookUpCellClass(cellClassId: string, variant: string): CellClass {
    const cellClass = findCellClass(cellClassId);
    if (cellClass) return cellClass;
    this.logger.error(UNKNOWN_CELL_CLASS_ID_MESSAGE, { data: { cellClassId, variant } });
    return unknownCellClass(cellClassId);
  }

  private lookUpCellSubclass(cellSubclassId: string, eqtlId: string): ResolvedCellSubclass {
    const cellSubclass = findCellSubclass(cellSubclassId);
    if (cellSubclass) return cellSubclass;
    this.logger.error(UNKNOWN_CELL_SUBCLASS_ID_MESSAGE, { data: { cellSubclassId, eqtlId } });
    return unknownCellSubclass(cellSubclassId);
  }

  protected onTabKeydown(event: KeyboardEvent, index: number): void {
    const last = this.tabs.length - 1;
    let nextIndex: number | null = null;

    switch (event.key) {
      case 'ArrowRight':
        nextIndex = index === last ? 0 : index + 1;
        break;
      case 'ArrowLeft':
        nextIndex = index === 0 ? last : index - 1;
        break;
      case 'Home':
        nextIndex = 0;
        break;
      case 'End':
        nextIndex = last;
        break;
    }

    if (nextIndex === null) return;

    event.preventDefault();
    this.activeTab.set(this.tabs[nextIndex].value);
    this.tabButtons()[nextIndex]?.nativeElement.focus();
  }
}
