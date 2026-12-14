import { toCanvas } from 'html-to-image';
import {
  captureDomToBlob,
  DOM_CAPTURE_BACKGROUND_COLOR,
  DOM_CAPTURE_EXCLUDE_ATTRIBUTE,
  DOM_CAPTURE_IMAGE_QUALITY,
  ImageMimeType,
  JPEG_MIME_TYPE,
  PNG_MIME_TYPE,
} from './dom-capture';

jest.mock('html-to-image', () => ({ toCanvas: jest.fn() }));

describe('captureDomToBlob', () => {
  const target = { offsetWidth: 400, offsetHeight: 300 } as HTMLElement;

  function mockCanvas() {
    const canvas = {
      toBlob: jest.fn((callback: BlobCallback, mimeType: string) =>
        callback(new Blob(['image'], { type: mimeType })),
      ),
    };
    (toCanvas as jest.Mock).mockResolvedValue(canvas);
    return canvas;
  }

  beforeEach(() => jest.clearAllMocks());

  it.each<ImageMimeType>([PNG_MIME_TYPE, JPEG_MIME_TYPE])(
    'should encode the capture as %s',
    async (mimeType) => {
      const canvas = mockCanvas();

      const blob = await captureDomToBlob(target, mimeType);

      expect(canvas.toBlob).toHaveBeenCalledWith(
        expect.any(Function),
        mimeType,
        DOM_CAPTURE_IMAGE_QUALITY,
      );
      expect(blob?.type).toBe(mimeType);
    },
  );

  it('should capture on an opaque background so JPEG transparency does not turn black', async () => {
    mockCanvas();

    await captureDomToBlob(target, JPEG_MIME_TYPE);

    expect(toCanvas).toHaveBeenCalledWith(
      target,
      expect.objectContaining({ backgroundColor: DOM_CAPTURE_BACKGROUND_COLOR }),
    );
  });

  it('should grow the capture by the padding on every side', async () => {
    mockCanvas();
    const paddingPx = 16;

    await captureDomToBlob(target, PNG_MIME_TYPE, paddingPx);

    expect(toCanvas).toHaveBeenCalledWith(
      target,
      expect.objectContaining({
        width: target.offsetWidth + paddingPx * 2,
        height: target.offsetHeight + paddingPx * 2,
        style: { padding: `${paddingPx}px` },
      }),
    );
  });

  describe('capture filter', () => {
    const plotTitle = 'Effect Sizes by Cell Class';

    async function getCaptureFilter(): Promise<(node: Node) => boolean> {
      mockCanvas();
      await captureDomToBlob(target, PNG_MIME_TYPE);
      return (toCanvas as jest.Mock).mock.calls[0][1].filter;
    }

    it('should leave out an element marked for exclusion', async () => {
      const isIncludedInCapture = await getCaptureFilter();
      const infoButton = document.createElement('button');
      infoButton.setAttribute(DOM_CAPTURE_EXCLUDE_ATTRIBUTE, '');

      expect(isIncludedInCapture(infoButton)).toBe(false);
    });

    it('should keep unmarked elements and text', async () => {
      const isIncludedInCapture = await getCaptureFilter();
      const caption = document.createElement('figcaption');
      const captionText = document.createTextNode(plotTitle);

      expect(isIncludedInCapture(caption)).toBe(true);
      expect(isIncludedInCapture(captionText)).toBe(true);
    });
  });
});
