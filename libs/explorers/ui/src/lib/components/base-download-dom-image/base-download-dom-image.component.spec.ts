import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { LoggerService } from '@sagebionetworks/explorers/services';
import {
  BaseDownloadDomImageComponent,
  PREPARING_DOWNLOAD_LABEL,
} from './base-download-dom-image.component';
import { FILE_TYPE_PNG } from './file-types';
import { MessageService } from 'primeng/api';

describe('BaseDownloadDomImageComponent', () => {
  let fixture: ComponentFixture<BaseDownloadDomImageComponent>;
  let component: BaseDownloadDomImageComponent;
  let element: HTMLElement;

  beforeEach(async () => {
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [provideRouter([]), MessageService],
    }).compileComponents();
  });

  beforeEach(async () => {
    fixture = TestBed.createComponent(BaseDownloadDomImageComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
    element = fixture.nativeElement;
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  it('should have overlay', () => {
    expect(element.querySelector('p-popover')).toBeTruthy();
  });

  it('should open overlay on click', () => {
    const button = element.querySelector('button') as HTMLElement;

    expect(button).toBeTruthy();
    button.click();
    fixture.detectChanges();

    expect(document.querySelector('.base-download-dom-image-panel')).toBeTruthy();
  });

  it('should disable the download button when disabled', () => {
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    expect(element.querySelector('button')).toBeDisabled();
  });

  it('should render a text button when labeled and no variant is given', () => {
    const button = element.querySelector('button');

    expect(button).toHaveClass('p-button-text');
    expect(button).not.toHaveClass('p-button-fluid');
  });

  it('should render a full-width button in the given variant', () => {
    fixture.componentRef.setInput('buttonVariant', 'outlined');
    fixture.componentRef.setInput('buttonFluid', true);
    fixture.detectChanges();

    const button = element.querySelector('button');
    expect(button).toHaveClass('p-button-outlined');
    expect(button).toHaveClass('p-button-fluid');
    expect(button).not.toHaveClass('p-button-text');
  });

  it('should show the download icon by default', () => {
    expect(element.querySelector('button fa-icon')).toBeInTheDocument();
  });

  it('should not perform a download when disabled', async () => {
    const performDownload = jest.fn().mockResolvedValue(undefined);
    fixture.componentRef.setInput('performDownload', performDownload);
    fixture.componentRef.setInput('disabled', true);
    fixture.detectChanges();

    await component.download();

    expect(performDownload).not.toHaveBeenCalled();
  });

  it('should have a radiobox for each types', () => {
    const button = element.querySelector('button') as HTMLElement;

    expect(button).toBeTruthy();
    button.click();
    fixture.detectChanges();

    const overlayPanel = document.querySelector('.base-download-dom-image-panel') as HTMLElement;

    expect(overlayPanel).toBeTruthy();
    expect(overlayPanel.querySelectorAll('p-radiobutton>.p-radiobutton-input')?.length).toEqual(
      component.types().length,
    );
  });

  it('should not render a note by default', () => {
    const button = element.querySelector('button') as HTMLElement;
    button.click();
    fixture.detectChanges();

    expect(document.querySelector('.base-download-dom-image-note')).toBeFalsy();
  });

  it('should render the note with a link when provided', () => {
    fixture.componentRef.setInput('note', {
      textBefore: 'See the ',
      linkText: 'Model AD Explorer documentation',
      linkUrl: 'https://help.adknowledgeportal.org/',
      textAfter: ' for links to the study-specific data files.',
    });
    fixture.detectChanges();

    const button = element.querySelector('button') as HTMLElement;
    button.click();
    fixture.detectChanges();

    const note = document.querySelector('.base-download-dom-image-note') as HTMLElement;
    expect(note).toBeTruthy();
    expect(note.textContent).toContain(
      'See the Model AD Explorer documentation for links to the study-specific data files.',
    );

    const link = note.querySelector('a') as HTMLAnchorElement;
    expect(link).toBeTruthy();
    expect(link.textContent).toBe('Model AD Explorer documentation');
    expect(link.getAttribute('href')).toBe('https://help.adknowledgeportal.org/');
    expect(link.getAttribute('target')).toBe('_blank');
  });

  describe('while a download is being prepared', () => {
    const triggerLabel = 'Download Pins';
    const dialogButtonLabel = 'Download';
    let finishDownload: () => void;
    let downloadStarted: Promise<void>;

    const openDialog = () => {
      (element.querySelector('button') as HTMLElement).click();
      fixture.detectChanges();
      return document.querySelector('.base-download-dom-image-panel') as HTMLElement;
    };
    const dialogButton = (dialog: HTMLElement) =>
      dialog.querySelector('p-button button') as HTMLButtonElement;

    beforeEach(() => {
      let markStarted: () => void;
      downloadStarted = new Promise((resolve) => (markStarted = resolve));
      fixture.componentRef.setInput('buttonLabel', triggerLabel);
      fixture.componentRef.setInput('modalButtonLabel', dialogButtonLabel);
      fixture.componentRef.setInput(
        'performDownload',
        () =>
          new Promise<void>((resolve) => {
            finishDownload = resolve;
            markStarted();
          }),
      );
      fixture.detectChanges();
    });

    it('should tell the user the download is being prepared and stop a second click', async () => {
      const dialog = openDialog();

      const download = component.download();
      await downloadStarted;
      fixture.detectChanges();

      expect(dialogButton(dialog)).toHaveTextContent(PREPARING_DOWNLOAD_LABEL);
      expect(dialogButton(dialog)).toBeDisabled();

      finishDownload();
      await download;
      fixture.detectChanges();

      expect(dialogButton(dialog)).toHaveTextContent(dialogButtonLabel);
      expect(dialogButton(dialog)).toBeEnabled();
    });

    it('should block the page outside the dialog until the download finishes', async () => {
      const dialog = openDialog();

      const download = component.download();
      await downloadStarted;

      expect(element.closest('[inert]')).toBeInTheDocument();
      expect(dialog.closest('[inert]')).toBeNull();
      expect(document.body.style.cursor).toBe('progress');

      finishDownload();
      await download;

      expect(document.querySelector('[inert]')).toBeNull();
      expect(document.body.style.cursor).toBe('');
    });

    it('should keep the dialog open when the page is clicked', async () => {
      openDialog();

      const download = component.download();
      await downloadStarted;
      fixture.detectChanges();
      document.body.click();
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(document.querySelector('.base-download-dom-image-panel')).toBeInTheDocument();

      finishDownload();
      await download;
    });

    it('should leave elements that were already blocked blocked', async () => {
      const alreadyBlocked = document.createElement('div');
      alreadyBlocked.setAttribute('inert', '');
      document.body.appendChild(alreadyBlocked);
      openDialog();

      const download = component.download();
      await downloadStarted;
      finishDownload();
      await download;

      expect(alreadyBlocked).toHaveAttribute('inert');
      alreadyBlocked.remove();
    });
  });

  describe('when it downloads right away', () => {
    const buttonLabel = 'Download Selected Variant';
    let finishDownload: () => void;
    let downloadStarted: Promise<void>;
    let performDownload: jest.Mock<Promise<void>, [string]>;

    const actionButton = () => element.querySelector('button') as HTMLButtonElement;

    beforeEach(() => {
      let markStarted: () => void;
      downloadStarted = new Promise((resolve) => (markStarted = resolve));
      performDownload = jest.fn<Promise<void>, [string]>(
        () =>
          new Promise<void>((resolve) => {
            finishDownload = resolve;
            markStarted();
          }),
      );
      fixture.componentRef.setInput('buttonLabel', buttonLabel);
      fixture.componentRef.setInput('directDownloadFileType', FILE_TYPE_PNG);
      fixture.componentRef.setInput('performDownload', performDownload);
      fixture.detectChanges();
    });

    it('should download the file type without opening the dialog', async () => {
      actionButton().click();
      await downloadStarted;
      fixture.detectChanges();

      expect(performDownload).toHaveBeenCalledWith(FILE_TYPE_PNG);
      expect(document.querySelector('.base-download-dom-image-panel')).toBeNull();

      finishDownload();
    });

    it('should say the download is being prepared on the button until it finishes', async () => {
      actionButton().click();
      await downloadStarted;
      fixture.detectChanges();

      expect(actionButton()).toHaveTextContent(PREPARING_DOWNLOAD_LABEL);

      finishDownload();
      await fixture.whenStable();
      fixture.detectChanges();

      expect(actionButton()).toHaveTextContent(buttonLabel);
    });

    it('should block the page but the button, so the button keeps focus', async () => {
      const pageContent = document.createElement('main');
      document.body.appendChild(pageContent);
      actionButton().focus();

      actionButton().click();
      await downloadStarted;

      expect(pageContent).toHaveAttribute('inert');
      expect(actionButton().closest('[inert]')).toBeNull();
      expect(actionButton()).toHaveFocus();

      finishDownload();
      await fixture.whenStable();

      expect(pageContent).not.toHaveAttribute('inert');
      pageContent.remove();
    });

    it('should not start a second download while one is being prepared', async () => {
      actionButton().click();
      await downloadStarted;
      actionButton().click();

      expect(performDownload).toHaveBeenCalledTimes(1);

      finishDownload();
    });
  });

  it('should keep the popover open, show the error, and report it when a download throws', async () => {
    const error = jest.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({
      imports: [NoopAnimationsModule],
      providers: [
        provideRouter([]),
        { provide: LoggerService, useValue: { forSource: () => ({ error }) } },
        MessageService,
      ],
    });
    const f = TestBed.createComponent(BaseDownloadDomImageComponent);
    const failure = new Error('capture failed');
    f.componentRef.setInput('filename', 'test-file');
    f.componentRef.setInput('performDownload', () => Promise.reject(failure));
    f.detectChanges();
    const hide = jest.spyOn(f.componentInstance, 'hide');

    await f.componentInstance.download();
    f.detectChanges();

    expect(f.componentInstance.error()).toBe('Oops, something went wrong!');
    expect(hide).not.toHaveBeenCalled();
    expect(error).toHaveBeenCalledWith('Error preparing download', {
      error: failure,
      data: { fileType: FILE_TYPE_PNG },
    });
    expect(f.componentInstance.isLoading()).toBe(false);
    expect(document.querySelector('[inert]')).toBeNull();
    expect(document.body.style.cursor).toBe('');
  });
});
