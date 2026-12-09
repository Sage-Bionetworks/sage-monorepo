import { Clipboard } from '@angular/cdk/clipboard';
import { inject, Injectable } from '@angular/core';
import {
  COPY_URL_ATTEMPTS_METRIC,
  URL_COPIED_MESSAGE,
  URL_COPY_FAILED_MESSAGE,
} from '@sagebionetworks/explorers/constants';
import * as Sentry from '@sentry/angular';

export const CopyUrlOutcomeEnum = {
  Copied: 'copied',
  Failed: 'failed',
} as const;
export type CopyUrlOutcome = (typeof CopyUrlOutcomeEnum)[keyof typeof CopyUrlOutcomeEnum];

export const COPY_URL_OUTCOME_MESSAGES: Record<CopyUrlOutcome, string> = {
  [CopyUrlOutcomeEnum.Copied]: URL_COPIED_MESSAGE,
  [CopyUrlOutcomeEnum.Failed]: URL_COPY_FAILED_MESSAGE,
};

@Injectable({ providedIn: 'root' })
export class CopyUrlService {
  private readonly clipboard = inject(Clipboard);

  /**
   * Copies `url` to the clipboard and counts the attempt in a Sentry metric, labeled with `source`
   * and the outcome. A copy the browser refuses is counted rather than reported as a Sentry issue,
   * since the refusal comes from the user's browser, not our code. `source` names the button, so
   * keep each caller's value fixed: Sentry splits the counts by it.
   */
  copy(url: string, source: string): CopyUrlOutcome {
    const outcome = this.clipboard.copy(url)
      ? CopyUrlOutcomeEnum.Copied
      : CopyUrlOutcomeEnum.Failed;
    Sentry.metrics.count(COPY_URL_ATTEMPTS_METRIC, 1, { attributes: { source, outcome } });
    return outcome;
  }
}
