import { Clipboard } from '@angular/cdk/clipboard';
import { Component, computed, inject } from '@angular/core';
import {
  getShareUrlTooltip,
  TABLE_DATA_LOADING_MESSAGE,
  URL_COPIED_MESSAGE,
  URL_COPY_FAILED_MESSAGE,
} from '@sagebionetworks/explorers/constants';
import { ComparisonToolService } from '@sagebionetworks/explorers/services';
import { TooltipButtonComponent } from '@sagebionetworks/explorers/util';

type CopyOutcome = 'copied' | 'failed';

const COPY_OUTCOME_TOOLTIPS: Record<CopyOutcome, string> = {
  copied: URL_COPIED_MESSAGE,
  failed: URL_COPY_FAILED_MESSAGE,
};

@Component({
  selector: 'explorers-comparison-tool-share-url-button',
  imports: [TooltipButtonComponent],
  templateUrl: './comparison-tool-share-url-button.component.html',
  styleUrls: ['./comparison-tool-share-url-button.component.scss'],
})
export class ComparisonToolShareURLButtonComponent {
  private readonly clipboard = inject(Clipboard);
  private readonly comparisonToolService = inject(ComparisonToolService);

  disabled = computed(
    () =>
      this.comparisonToolService.isLoadingTableData() ||
      this.comparisonToolService.pinnedFetchFailed(),
  );

  private lastCopyOutcome?: CopyOutcome;
  private timeoutId?: ReturnType<typeof setTimeout>;

  copyUrl = () => {
    this.lastCopyOutcome = this.clipboard.copy(window.location.href) ? 'copied' : 'failed';

    if (this.timeoutId) {
      clearTimeout(this.timeoutId);
    }

    this.timeoutId = setTimeout(() => {
      this.lastCopyOutcome = undefined;
    }, 5000);
  };

  getTooltipText(): string {
    if (this.lastCopyOutcome) return COPY_OUTCOME_TOOLTIPS[this.lastCopyOutcome];
    return this.comparisonToolService.isLoadingTableData()
      ? TABLE_DATA_LOADING_MESSAGE
      : getShareUrlTooltip(this.comparisonToolService.nouns());
  }
}
