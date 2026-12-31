import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { DownloadNote } from '@sagebionetworks/explorers/models';
import { SourceLogger } from '@sagebionetworks/explorers/services';
import { render, screen, waitFor, within } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { MessageService } from 'primeng/api';
import {
  BaseDownloadDomImageComponent,
  DOWNLOAD_CONTROL_NOT_ON_PAGE_MESSAGE,
  DOWNLOAD_FAILED_TEXT,
  PREPARE_DOWNLOAD_ERROR_MESSAGE,
  PREPARING_DOWNLOAD_LABEL,
} from './base-download-dom-image.component';
import { FILE_TYPE_PNG } from './file-types';

const triggerLabel = 'Download Pins';
const dialogHeading = 'Download pinned results as:';
const dialogButtonLabel = 'Download';

/** A download that stays in progress until the test finishes it. */
function pendingDownload() {
  let finish: () => void = () => undefined;
  let markStarted: () => void = () => undefined;
  const started = new Promise<void>((resolve) => (markStarted = resolve));
  const performDownload = jest.fn<Promise<void>, [string]>(
    () =>
      new Promise<void>((resolve) => {
        finish = resolve;
        markStarted();
      }),
  );
  return { performDownload, started, finish: () => finish() };
}

describe('BaseDownloadDomImageComponent', () => {
  const elementsAddedToPage: Element[] = [];
  let loggerError: jest.SpyInstance;
  let loggerWarn: jest.SpyInstance;

  beforeEach(() => {
    loggerError = jest.spyOn(SourceLogger.prototype, 'error').mockImplementation();
    loggerWarn = jest.spyOn(SourceLogger.prototype, 'warn').mockImplementation();
  });

  afterEach(() => {
    elementsAddedToPage.splice(0).forEach((element) => element.remove());
    jest.restoreAllMocks();
  });

  function addToPage(element: Element): Element {
    document.body.appendChild(element);
    elementsAddedToPage.push(element);
    return element;
  }

  async function setup(inputs: Partial<Record<keyof BaseDownloadDomImageComponent, unknown>> = {}) {
    const user = userEvent.setup();
    const { fixture } = await render(BaseDownloadDomImageComponent, {
      componentInputs: {
        filename: 'test-file',
        buttonLabel: triggerLabel,
        heading: dialogHeading,
        modalButtonLabel: dialogButtonLabel,
        performDownload: jest.fn().mockResolvedValue(undefined),
        ...inputs,
      },
      imports: [NoopAnimationsModule],
      providers: [provideRouter([]), MessageService],
    });

    const openDialog = async () => {
      await user.click(screen.getByRole('button', { name: triggerLabel }));
      return screen.findByRole('dialog', { name: dialogHeading });
    };

    return { user, fixture, openDialog };
  }

  it('should open the dialog when the button is clicked', async () => {
    const { openDialog } = await setup();

    expect(await openDialog()).toBeInTheDocument();
  });

  it('should disable the button when disabled', async () => {
    await setup({ disabled: true });

    expect(screen.getByRole('button', { name: triggerLabel })).toBeDisabled();
  });

  it('should render a text button when labeled and no variant is given', async () => {
    await setup();

    const button = screen.getByRole('button', { name: triggerLabel });
    expect(button).toHaveClass('p-button-text');
    expect(button).not.toHaveClass('p-button-fluid');
  });

  it('should render a full-width button in the given variant', async () => {
    await setup({ buttonVariant: 'outlined', buttonFluid: true });

    const button = screen.getByRole('button', { name: triggerLabel });
    expect(button).toHaveClass('p-button-outlined');
    expect(button).toHaveClass('p-button-fluid');
    expect(button).not.toHaveClass('p-button-text');
  });

  it('should show the download icon on the button', async () => {
    await setup();

    const button = screen.getByRole('button', { name: triggerLabel });
    expect(button.querySelector('[data-icon="download"]')).toBeInTheDocument();
  });

  it('should offer a radio button for each file type', async () => {
    const { fixture, openDialog } = await setup();

    const dialog = await openDialog();

    expect(within(dialog).getAllByRole('radio')).toHaveLength(
      fixture.componentInstance.types().length,
    );
  });

  it('should not start a download when the dialog button is clicked while disabled', async () => {
    const performDownload = jest.fn().mockResolvedValue(undefined);
    const { user, fixture, openDialog } = await setup({ performDownload });
    const dialog = await openDialog();

    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();
    await user.click(within(dialog).getByRole('button', { name: dialogButtonLabel }));

    expect(performDownload).not.toHaveBeenCalled();
  });

  it('should not show a note by default', async () => {
    const { openDialog } = await setup();

    const dialog = await openDialog();

    expect(within(dialog).queryByRole('link')).not.toBeInTheDocument();
  });

  it('should show the note with its link when provided', async () => {
    const note: DownloadNote = {
      textBefore: 'See the ',
      linkText: 'Model AD Explorer documentation',
      linkUrl: 'https://help.adknowledgeportal.org/',
      textAfter: ' for links to the study-specific data files.',
    };
    const { openDialog } = await setup({ note });

    const dialog = await openDialog();

    const link = within(dialog).getByRole('link', { name: note.linkText });
    expect(link).toHaveAttribute('href', note.linkUrl);
    expect(link).toHaveAttribute('target', '_blank');
    expect(link.parentElement).toHaveTextContent(
      `${note.textBefore}${note.linkText}${note.textAfter}`,
    );
  });

  describe('when a download is started from the dialog', () => {
    async function startDownload() {
      const download = pendingDownload();
      const rendered = await setup({ performDownload: download.performDownload });
      const dialog = await rendered.openDialog();
      const dialogButton = within(dialog).getByRole('button', { name: dialogButtonLabel });
      await rendered.user.click(dialogButton);
      await download.started;

      // a finished download closes the dialog
      const finishDownload = async () => {
        download.finish();
        await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
      };
      return { ...rendered, download, dialog, dialogButton, finishDownload };
    }

    it('should say the download is being prepared and ignore a second click', async () => {
      const { user, download, dialog, finishDownload } = await startDownload();

      const preparingButton = await within(dialog).findByRole('button', {
        name: PREPARING_DOWNLOAD_LABEL,
      });
      expect(preparingButton).toHaveAttribute('aria-disabled', 'true');
      await user.click(preparingButton);
      expect(download.performDownload).toHaveBeenCalledTimes(1);

      await finishDownload();
    });

    it('should keep focus on the dialog button, then return it to the button that opened the dialog', async () => {
      const { dialogButton, finishDownload } = await startDownload();

      expect(dialogButton).toHaveFocus();

      await finishDownload();

      expect(screen.getByRole('button', { name: triggerLabel })).toHaveFocus();
    });

    it('should disable the file type choices until the download finishes', async () => {
      const { dialog, finishDownload } = await startDownload();

      await waitFor(() =>
        within(dialog)
          .getAllByRole('radio')
          .forEach((radio) => expect(radio).toBeDisabled()),
      );

      await finishDownload();
    });

    it('should block the page outside the dialog until the download finishes', async () => {
      const pageContent = addToPage(document.createElement('main'));
      const { dialog, finishDownload } = await startDownload();

      expect(pageContent).toHaveAttribute('inert');
      expect(dialog.closest('[inert]')).toBeNull();
      expect(document.body.style.cursor).toBe('progress');

      await finishDownload();

      expect(document.querySelector('[inert]')).toBeNull();
      expect(document.body.style.cursor).toBe('');
    });

    it('should keep the dialog open when the page is clicked', async () => {
      const { user, dialog, finishDownload } = await startDownload();

      await user.click(document.body);

      expect(dialog).toBeInTheDocument();

      await finishDownload();
    });

    it('should leave elements that were already blocked blocked', async () => {
      const alreadyBlocked = document.createElement('div');
      alreadyBlocked.setAttribute('inert', '');
      addToPage(alreadyBlocked);
      const { finishDownload } = await startDownload();

      await finishDownload();

      expect(alreadyBlocked).toHaveAttribute('inert');
    });
  });

  describe('when a download from the dialog fails', () => {
    const failure = new Error('capture failed');

    it('should keep the dialog open with the error, keep focus, and report the failure', async () => {
      const { user, openDialog } = await setup({
        performDownload: jest.fn().mockRejectedValue(failure),
      });
      const dialog = await openDialog();
      const dialogButton = within(dialog).getByRole('button', { name: dialogButtonLabel });

      await user.click(dialogButton);

      expect(await within(dialog).findByText(DOWNLOAD_FAILED_TEXT)).toBeInTheDocument();
      expect(dialogButton).toHaveFocus();
      expect(loggerError).toHaveBeenCalledWith(PREPARE_DOWNLOAD_ERROR_MESSAGE, {
        error: failure,
        data: { fileType: FILE_TYPE_PNG },
      });
      expect(document.querySelector('[inert]')).toBeNull();
      expect(document.body.style.cursor).toBe('');
    });
  });

  // The dialog's Download button is the only way to start a dialog download, so only a direct call
  // can reach this.
  it('should warn and leave the page unblocked when a download starts without the dialog', async () => {
    const download = pendingDownload();
    const { fixture } = await setup({ performDownload: download.performDownload });
    const pageContent = addToPage(document.createElement('main'));

    const downloading = fixture.componentInstance.download();
    await download.started;

    expect(loggerWarn).toHaveBeenCalledWith(DOWNLOAD_CONTROL_NOT_ON_PAGE_MESSAGE);
    expect(pageContent).not.toHaveAttribute('inert');

    download.finish();
    await downloading;
  });

  describe('when it downloads right away', () => {
    const directDownloadLabel = 'Download Selected Variant';

    async function setupDirectDownload() {
      const download = pendingDownload();
      const rendered = await setup({
        buttonLabel: directDownloadLabel,
        directDownloadFileType: FILE_TYPE_PNG,
        performDownload: download.performDownload,
      });
      const button = screen.getByRole('button', { name: directDownloadLabel });

      // a finished download puts the button's label back
      const finishDownload = async () => {
        download.finish();
        await waitFor(() => expect(button).toHaveAccessibleName(directDownloadLabel));
      };
      return { ...rendered, download, button, finishDownload };
    }

    it('should download the file type without opening the dialog', async () => {
      const { user, download, button, finishDownload } = await setupDirectDownload();

      await user.click(button);
      await download.started;

      expect(download.performDownload).toHaveBeenCalledWith(FILE_TYPE_PNG);
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

      await finishDownload();
    });

    it('should say on the button that the download is being prepared until it finishes', async () => {
      const { user, download, button, finishDownload } = await setupDirectDownload();

      await user.click(button);
      await download.started;

      expect(await screen.findByRole('button', { name: PREPARING_DOWNLOAD_LABEL })).toBe(button);
      expect(button).toHaveAttribute('aria-disabled', 'true');
      expect(button.querySelector('[data-icon="spinner"]')).toBeInTheDocument();

      await finishDownload();

      expect(button).not.toHaveAttribute('aria-disabled');
    });

    it('should block the page but the button, so the button keeps focus', async () => {
      const pageContent = addToPage(document.createElement('main'));
      const { user, download, button, finishDownload } = await setupDirectDownload();

      await user.click(button);
      await download.started;

      expect(pageContent).toHaveAttribute('inert');
      expect(button.closest('[inert]')).toBeNull();
      expect(button).toHaveFocus();

      await finishDownload();

      expect(pageContent).not.toHaveAttribute('inert');
    });

    it('should unblock the page when it is removed before the download finishes', async () => {
      const pageContent = addToPage(document.createElement('main'));
      const { user, fixture, download, button } = await setupDirectDownload();
      await user.click(button);
      await download.started;

      fixture.destroy();

      expect(pageContent).not.toHaveAttribute('inert');
      expect(document.body.style.cursor).toBe('');

      download.finish();
    });

    it('should not start a second download while one is being prepared', async () => {
      const { user, download, button, finishDownload } = await setupDirectDownload();

      await user.click(button);
      await download.started;
      await user.click(button);

      expect(download.performDownload).toHaveBeenCalledTimes(1);

      await finishDownload();
    });
  });
});
