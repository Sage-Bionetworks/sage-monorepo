import { Clipboard } from '@angular/cdk/clipboard';
import { TestBed } from '@angular/core/testing';
import { COPY_URL_ATTEMPTS_METRIC } from '@sagebionetworks/explorers/constants';
import * as Sentry from '@sentry/angular';
import { CopyUrlOutcomeEnum, CopyUrlService } from './copy-url.service';

jest.mock('@sentry/angular', () => ({
  metrics: { count: jest.fn() },
}));

const shareUrl = 'https://modeladexplorer.org/comparison/model-overview?pinned=3xTg-AD';
const source = 'comparison-tool-share-url';

function setup(isCopied: boolean) {
  const copyUrlService = TestBed.inject(CopyUrlService);
  const copySpy = jest.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(isCopied);
  return { copyUrlService, copySpy };
}

describe('CopyUrlService', () => {
  afterEach(() => {
    jest.clearAllMocks();
  });

  it('copies the URL to the clipboard', () => {
    const { copyUrlService, copySpy } = setup(true);

    copyUrlService.copy(shareUrl, source);

    expect(copySpy).toHaveBeenCalledWith(shareUrl);
  });

  it('reports the copy as copied, and counts it, when the browser allows it', () => {
    const { copyUrlService } = setup(true);

    const outcome = copyUrlService.copy(shareUrl, source);

    expect(outcome).toBe(CopyUrlOutcomeEnum.Copied);
    expect(Sentry.metrics.count).toHaveBeenCalledWith(COPY_URL_ATTEMPTS_METRIC, 1, {
      attributes: { source, outcome: CopyUrlOutcomeEnum.Copied },
    });
  });

  it('reports the copy as failed, and counts it, when the browser refuses it', () => {
    const { copyUrlService } = setup(false);

    const outcome = copyUrlService.copy(shareUrl, source);

    expect(outcome).toBe(CopyUrlOutcomeEnum.Failed);
    expect(Sentry.metrics.count).toHaveBeenCalledWith(COPY_URL_ATTEMPTS_METRIC, 1, {
      attributes: { source, outcome: CopyUrlOutcomeEnum.Failed },
    });
  });
});
