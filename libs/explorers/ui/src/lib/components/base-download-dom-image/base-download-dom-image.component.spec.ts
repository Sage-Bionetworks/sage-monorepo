import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NoopAnimationsModule } from '@angular/platform-browser/animations';
import { provideRouter } from '@angular/router';
import { LoggerService } from '@sagebionetworks/explorers/services';
import { BaseDownloadDomImageComponent } from './base-download-dom-image.component';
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

  it('should hide the download icon when asked to', () => {
    fixture.componentRef.setInput('showButtonIcon', false);
    fixture.detectChanges();

    expect(element.querySelector('button fa-icon')).not.toBeInTheDocument();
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
  });
});
