import { captureDomToBlob } from '@sagebionetworks/explorers/util';
import { render, screen } from '@testing-library/angular';
import { saveAs } from 'file-saver';
import JSZip from 'jszip';
import {
  DOWNLOAD_ALL_LABEL,
  DownloadDomImagesZipComponent,
} from './download-dom-images-zip.component';
import { MessageService } from 'primeng/api';
import {
  FILE_TYPE_JPEG,
  FILE_TYPE_PNG,
  IMAGE_FILE_TYPE_MIME_TYPES,
} from '../base-download-dom-image/file-types';

jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

jest.mock('@sagebionetworks/explorers/util', () => ({
  ...jest.requireActual('@sagebionetworks/explorers/util'),
  captureDomToBlob: jest.fn(),
}));

describe('DownloadDomImagesZipComponent', () => {
  beforeEach(() => jest.clearAllMocks());
  afterEach(() => jest.restoreAllMocks());

  async function setup(inputs: Partial<Record<keyof DownloadDomImagesZipComponent, unknown>> = {}) {
    const mockElement1 = {
      offsetWidth: 100,
      offsetHeight: 100,
    } as HTMLElement;
    const mockElement2 = {
      offsetWidth: 100,
      offsetHeight: 100,
    } as HTMLElement;

    const component = await render(DownloadDomImagesZipComponent, {
      componentInputs: {
        domFiles: [
          { target: mockElement1, filename: 'test-file-1' },
          { target: mockElement2, filename: 'test-file-2' },
        ],
        filename: 'test-file',
        ...inputs,
      },
      providers: [MessageService],
    });
    return { component };
  }

  it('should create', async () => {
    const { component } = await setup();
    expect(component.fixture.componentInstance).toBeTruthy();
  });

  it('should label its button Download All by default', async () => {
    await setup();
    expect(screen.getByRole('button', { name: DOWNLOAD_ALL_LABEL })).toBeEnabled();
  });

  it('should label its button with the given label', async () => {
    const buttonLabel = 'Download Selected Variant';
    await setup({ buttonLabel });
    expect(screen.getByRole('button', { name: buttonLabel })).toBeInTheDocument();
  });

  it('should disable its button when disabled', async () => {
    await setup({ disabled: true });
    expect(screen.getByRole('button', { name: DOWNLOAD_ALL_LABEL })).toBeDisabled();
  });

  it('should render a full-width button in the given variant, without the download icon', async () => {
    await setup({ buttonVariant: 'outlined', buttonFluid: true, showButtonIcon: false });

    const button = screen.getByRole('button', { name: DOWNLOAD_ALL_LABEL });
    expect(button).toHaveClass('p-button-outlined');
    expect(button).toHaveClass('p-button-fluid');
    expect(button.querySelector('fa-icon')).not.toBeInTheDocument();
  });

  it('should create a zip of CSV files when fileType is .csv', async () => {
    const mockElement = { offsetWidth: 100, offsetHeight: 100 } as HTMLElement;
    const { fixture } = await render(DownloadDomImagesZipComponent, {
      componentInputs: {
        domFiles: [{ target: mockElement, filename: 'img-1' }],
        filename: 'test-file',
        csvFiles: [
          {
            filename: 'data-1',
            data: [
              ['age', 'sex', 'value'],
              ['4 months', 'Female', '42.5'],
            ],
          },
          {
            filename: 'data-2',
            data: [
              ['age', 'sex', 'value'],
              ['6 months', 'Male', '55.1'],
            ],
          },
        ],
        hasCsvDownload: true,
      },
      providers: [MessageService],
    });

    await fixture.componentInstance.performDownload('.csv');

    expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), 'test-file.zip');
  });

  it('should save a single CSV file under its own name instead of zipping it', async () => {
    const mockElement = { offsetWidth: 100, offsetHeight: 100 } as HTMLElement;
    const { fixture } = await render(DownloadDomImagesZipComponent, {
      componentInputs: {
        domFiles: [{ target: mockElement, filename: 'img-1' }],
        filename: 'test-file',
        csvFiles: [
          {
            filename: 'data-1',
            data: [
              ['age', 'sex', 'value'],
              ['4 months', 'Female', '42.5'],
            ],
          },
        ],
        hasCsvDownload: true,
      },
      providers: [MessageService],
    });

    await fixture.componentInstance.performDownload('.csv');

    expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), 'data-1.csv');
  });

  it('should create a zip of images when there are multiple images', async () => {
    (captureDomToBlob as jest.Mock).mockResolvedValue(
      new Blob(['image'], { type: IMAGE_FILE_TYPE_MIME_TYPES[FILE_TYPE_PNG] }),
    );
    const fileSpy = jest.spyOn(JSZip.prototype, 'file');
    // jest-fixed-jsdom's global Blob is not jsdom's, so real zip generation cannot read it
    jest.spyOn(JSZip.prototype, 'generateAsync').mockResolvedValue(new Blob(['zip']) as never);
    const { component } = await setup();

    await component.fixture.componentInstance.performDownload(FILE_TYPE_PNG);

    expect(fileSpy).toHaveBeenCalledTimes(2);
    expect(saveAs).toHaveBeenCalledWith(expect.any(Blob), 'test-file.zip');
  });

  it('should throw when a plot capture fails rather than zip an incomplete set', async () => {
    (captureDomToBlob as jest.Mock).mockResolvedValue(null);
    const mockElement = { offsetWidth: 100, offsetHeight: 100 } as HTMLElement;
    const { fixture } = await render(DownloadDomImagesZipComponent, {
      componentInputs: {
        domFiles: [
          { target: mockElement, filename: 'img-1' },
          { target: mockElement, filename: 'img-2' },
        ],
        filename: 'test-file',
      },
      providers: [MessageService],
    });

    await expect(fixture.componentInstance.performDownload(FILE_TYPE_PNG)).rejects.toThrow(
      'Failed to capture a plot image for download: img-1',
    );
    expect(saveAs).not.toHaveBeenCalled();
  });

  it('should throw when there is nothing to download rather than save an empty zip', async () => {
    const { fixture } = await render(DownloadDomImagesZipComponent, {
      componentInputs: { domFiles: [], filename: 'test-file' },
      providers: [MessageService],
    });

    await expect(fixture.componentInstance.performDownload(FILE_TYPE_PNG)).rejects.toThrow(
      `No files were available for download: ${FILE_TYPE_PNG}`,
    );
    expect(saveAs).not.toHaveBeenCalled();
  });

  it('should save a single image under its own name instead of zipping it', async () => {
    const mockElement = { offsetWidth: 100, offsetHeight: 100 } as HTMLElement;
    const blob = new Blob(['image'], { type: IMAGE_FILE_TYPE_MIME_TYPES[FILE_TYPE_PNG] });
    (captureDomToBlob as jest.Mock).mockResolvedValue(blob);

    const { fixture } = await render(DownloadDomImagesZipComponent, {
      componentInputs: {
        domFiles: [{ target: mockElement, filename: 'img-1' }],
        filename: 'test-file',
      },
      providers: [MessageService],
    });

    await fixture.componentInstance.performDownload(FILE_TYPE_PNG);

    expect(saveAs).toHaveBeenCalledWith(blob, 'img-1' + FILE_TYPE_PNG);
  });

  it('should capture every plot as JPEG when JPEG is chosen', async () => {
    const jpegMimeType = IMAGE_FILE_TYPE_MIME_TYPES[FILE_TYPE_JPEG];
    (captureDomToBlob as jest.Mock).mockResolvedValue(new Blob(['image'], { type: jpegMimeType }));
    const fileSpy = jest.spyOn(JSZip.prototype, 'file');
    jest.spyOn(JSZip.prototype, 'generateAsync').mockResolvedValue(new Blob(['zip']) as never);
    const { component } = await setup();

    await component.fixture.componentInstance.performDownload(FILE_TYPE_JPEG);

    expect(captureDomToBlob).toHaveBeenCalledTimes(2);
    for (const [, mimeType] of (captureDomToBlob as jest.Mock).mock.calls) {
      expect(mimeType).toBe(jpegMimeType);
    }
    expect(fileSpy).toHaveBeenCalledWith('test-file-1' + FILE_TYPE_JPEG, expect.any(Blob));
    expect(fileSpy).toHaveBeenCalledWith('test-file-2' + FILE_TYPE_JPEG, expect.any(Blob));
  });

  it('should save nothing when another row is selected while the plots are being captured', async () => {
    const astrocytePlotsFilename = 'rs2120461_RERE_Astro';
    const microgliaPlotsFilename = 'rs2120461_RERE_MicroPVM';
    const capturedPlot = new Blob(['image'], { type: IMAGE_FILE_TYPE_MIME_TYPES[FILE_TYPE_PNG] });
    let finishFirstCapture: (blob: Blob) => void = () => undefined;
    (captureDomToBlob as jest.Mock)
      .mockResolvedValue(capturedPlot)
      .mockImplementationOnce(() => new Promise<Blob>((resolve) => (finishFirstCapture = resolve)));
    jest.spyOn(JSZip.prototype, 'generateAsync').mockResolvedValue(new Blob(['zip']) as never);
    const { component } = await setup({ filename: astrocytePlotsFilename });

    const download = component.fixture.componentInstance.performDownload(FILE_TYPE_PNG);
    component.fixture.componentRef.setInput('filename', microgliaPlotsFilename);
    finishFirstCapture(capturedPlot);

    await expect(download).rejects.toThrow(
      `The plots changed while the download was being prepared: ${astrocytePlotsFilename}`,
    );
    expect(saveAs).not.toHaveBeenCalled();
  });
});
