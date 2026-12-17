import { Component, computed, inject } from '@angular/core';
import {
  getShareUrlTooltip,
  TABLE_DATA_LOADING_MESSAGE,
} from '@sagebionetworks/explorers/constants';
import {
  ComparisonToolService,
  COPY_URL_OUTCOME_MESSAGES,
  CopyUrlOutcome,
  CopyUrlService,
} from '@sagebionetworks/explorers/services';
import { TooltipButtonComponent } from '@sagebionetworks/explorers/util';

export const COMPARISON_TOOL_SHARE_URL_COPY_SOURCE = 'comparison-tool-share-url';

@Component({
  selector: 'explorers-comparison-tool-share-url-button',
  imports: [TooltipButtonComponent],
  templateUrl: './comparison-tool-share-url-button.component.html',
  styleUrls: ['./comparison-tool-share-url-button.component.scss'],
})
export class ComparisonToolShareURLButtonComponent {
  private readonly copyUrlService = inject(CopyUrlService);
  private readonly comparisonToolService = inject(ComparisonToolService);

  disabled = computed(
    () =>
      this.comparisonToolService.isLoadingTableData() ||
      this.comparisonToolService.pinnedFetchFailed(),
  );

  private lastCopyOutcome?: CopyUrlOutcome;
  private timeoutId?: ReturnType<typeof setTimeout>;

  copyUrl = () => {
    this.lastCopyOutcome = this.copyUrlService.copy(
      window.location.href,
      COMPARISON_TOOL_SHARE_URL_COPY_SOURCE,
    );

    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }

    this.timeoutId = setTimeout(() => {
      this.lastCopyOutcome = undefined;
    }, 5000);
  };

  getTooltipText(): string {
    if (this.lastCopyOutcome) return COPY_URL_OUTCOME_MESSAGES[this.lastCopyOutcome];
    return this.comparisonToolService.isLoadingTableData()
      ? TABLE_DATA_LOADING_MESSAGE
      : getShareUrlTooltip({
          ...this.comparisonToolService.nouns(),
          rowSelectionEnabled: this.comparisonToolService.viewConfig().rowSelectionEnabled,
        });
  }
}
