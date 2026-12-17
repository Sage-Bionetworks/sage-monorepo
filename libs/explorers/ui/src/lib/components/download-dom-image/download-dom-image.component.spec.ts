import { captureDomToBlob } from '@sagebionetworks/explorers/util';
import { render } from '@testing-library/angular';
import { saveAs } from 'file-saver';
import { DownloadDomImageComponent } from './download-dom-image.component';
import { MessageService } from 'primeng/api';
import {
  FILE_TYPE_JPEG,
  FILE_TYPE_PNG,
  IMAGE_FILE_TYPE_MIME_TYPES,
  ImageFileType,
} from '../base-download-dom-image/file-types';

jest.mock('file-saver', () => ({ saveAs: jest.fn() }));

jest.mock('@sagebionetworks/explorers/util', () => ({
  ...jest.requireActual('@sagebionetworks/explorers/util'),
  captureDomToBlob: jest.fn(),
}));

describe('DownloadDomImageComponent', () => {
  beforeEach(() => jest.clearAllMocks());

  async function setup(inputs: Partial<Record<keyof DownloadDomImageComponent, unknown>> = {}) {
    const mockElement = {
      offsetWidth: 100,
      offsetHeight: 100,
    } as HTMLElement;

    const component = await render(DownloadDomImageComponent, {
      componentInputs: {
        target: mockElement,
        filename: 'test-file',
        ...inputs,
      },
      providers: [MessageService],
    });

    const instance = component.fixture.componentInstance;
    return { component, instance };
  }

  it('should create', async () => {
    const { instance } = await setup();
    expect(instance).toBeTruthy();
  });

  it('should throw when the plot capture fails, so the popover stays open', async () => {
    (captureDomToBlob as jest.Mock).mockResolvedValue(null);
    const mockElement = { offsetWidth: 100, offsetHeight: 100 } as HTMLElement;
    const { fixture } = await render(DownloadDomImageComponent, {
      componentInputs: { target: mockElement, filename: 'test-file' },
      providers: [MessageService],
    });

    await expect(fixture.componentInstance.performDownload(FILE_TYPE_PNG)).rejects.toThrow(
      'Failed to capture the plot image for download: test-file',
    );
  });

  it.each<ImageFileType>([FILE_TYPE_PNG, FILE_TYPE_JPEG])(
    'should capture and save the plot as the chosen %s image type',
    async (fileType) => {
      const mimeType = IMAGE_FILE_TYPE_MIME_TYPES[fileType];
      const blob = new Blob(['image'], { type: mimeType });
      (captureDomToBlob as jest.Mock).mockResolvedValue(blob);
      const downloadImagePaddingPx = 8;
      const { instance } = await setup({ downloadImagePaddingPx });

      await instance.performDownload(fileType);

      expect(captureDomToBlob).toHaveBeenCalledWith(instance.target(), mimeType, {
        paddingPx: downloadImagePaddingPx,
      });
      expect(saveAs).toHaveBeenCalledWith(blob, 'test-file' + fileType);
    },
  );

  it('should capture with the given image capture options', async () => {
    (captureDomToBlob as jest.Mock).mockResolvedValue(new Blob(['image']));
    const imageCaptureOptions = { pixelRatio: 4, transparentBackground: true };
    const { instance } = await setup({ imageCaptureOptions });

    await instance.performDownload(FILE_TYPE_PNG);

    expect(captureDomToBlob).toHaveBeenCalledWith(
      instance.target(),
      IMAGE_FILE_TYPE_MIME_TYPES[FILE_TYPE_PNG],
      { ...imageCaptureOptions, paddingPx: 0 },
    );
  });
});
