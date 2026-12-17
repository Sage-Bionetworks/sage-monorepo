import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import {
  getShareUrlTooltip,
  TABLE_DATA_LOADING_MESSAGE,
  URL_COPIED_MESSAGE,
  URL_COPY_FAILED_MESSAGE,
} from '@sagebionetworks/explorers/constants';
import {
  ComparisonToolService,
  ComparisonToolServiceOptions,
  CopyUrlService,
  provideComparisonToolService,
  SvgIconService,
} from '@sagebionetworks/explorers/services';
import { SvgIconServiceStub } from '@sagebionetworks/explorers/testing';
import { render, screen, waitFor } from '@testing-library/angular';
import { userEvent } from '@testing-library/user-event';
import { MessageService } from 'primeng/api';
import { NEVER } from 'rxjs';
import {
  COMPARISON_TOOL_SHARE_URL_COPY_SOURCE,
  ComparisonToolShareURLButtonComponent,
} from './comparison-tool-share-url-button.component';

async function setup(ctOptions: ComparisonToolServiceOptions = {}) {
  const component = await render(ComparisonToolShareURLButtonComponent, {
    providers: [
      provideRouter([]),
      provideNoopAnimations(),
      provideHttpClient(),
      MessageService,
      ...provideComparisonToolService(ctOptions),
      { provide: SvgIconService, useClass: SvgIconServiceStub },
    ],
  });
  const ctService = component.fixture.debugElement.injector.get(ComparisonToolService);
  const startLoadingTableData = () => {
    ctService.fetchUnpinned(NEVER);
    component.fixture.detectChanges();
  };
  const clipboard = component.fixture.debugElement.injector.get(Clipboard);
  const mockClipboardCopy = (isCopied: boolean) =>
    jest.spyOn(clipboard, 'copy').mockReturnValue(isCopied);
  return { ctService, startLoadingTableData, mockClipboardCopy };
}

const getShareUrlButton = () => screen.getByRole('button', { name: 'Share URL' });

describe('ComparisonToolShareURLButtonComponent', () => {
  it('should be enabled once the table data has loaded', async () => {
    await setup();
    expect(getShareUrlButton()).toBeEnabled();
  });

  it('should be disabled while the table data is loading', async () => {
    const { startLoadingTableData } = await setup();
    startLoadingTableData();
    expect(getShareUrlButton()).toBeDisabled();
  });

  it('should explain that it is waiting for data while the table data is loading', async () => {
    const user = userEvent.setup();
    const { startLoadingTableData } = await setup();
    startLoadingTableData();
    await user.hover(getShareUrlButton());

    await waitFor(() => {
      expect(screen.getByRole('tooltip', { name: TABLE_DATA_LOADING_MESSAGE })).toBeVisible();
    });
  });

  it.each([true, false])(
    'with rowSelectionEnabled=%s, should describe what the URL captures',
    async (rowSelectionEnabled) => {
      const user = userEvent.setup();
      const { ctService } = await setup({ viewConfig: { rowSelectionEnabled } });
      await user.hover(getShareUrlButton());

      const tooltip = getShareUrlTooltip({ ...ctService.nouns(), rowSelectionEnabled });
      await waitFor(() => {
        expect(screen.getByRole('tooltip', { name: tooltip })).toBeVisible();
      });
    },
  );

  it('should copy the current page URL, counted under the share URL source, when clicked', async () => {
    const user = userEvent.setup();
    const { mockClipboardCopy } = await setup();
    mockClipboardCopy(true);
    const copySpy = jest.spyOn(TestBed.inject(CopyUrlService), 'copy');

    await user.click(getShareUrlButton());

    expect(copySpy).toHaveBeenCalledWith(
      window.location.href,
      COMPARISON_TOOL_SHARE_URL_COPY_SOURCE,
    );
  });

  it('should confirm the URL was copied when the browser allows the copy', async () => {
    const user = userEvent.setup();
    const { mockClipboardCopy } = await setup();
    mockClipboardCopy(true);

    await user.click(getShareUrlButton());

    await waitFor(() => {
      expect(screen.getByRole('tooltip', { name: URL_COPIED_MESSAGE })).toBeVisible();
    });
  });

  it('should tell the user to copy the URL themselves when the browser refuses the copy', async () => {
    const user = userEvent.setup();
    const { mockClipboardCopy } = await setup();
    mockClipboardCopy(false);

    await user.click(getShareUrlButton());

    await waitFor(() => {
      expect(screen.getByRole('tooltip', { name: URL_COPY_FAILED_MESSAGE })).toBeVisible();
    });
    expect(screen.queryByRole('tooltip', { name: URL_COPIED_MESSAGE })).not.toBeInTheDocument();
  });

  it('should be disabled when the pinned rows failed to load, so it cannot share a URL missing the pins', async () => {
    await setup({ pinnedItems: ['a', 'b'], pinnedFetchFails: true });
    expect(getShareUrlButton()).toBeDisabled();
  });
});
