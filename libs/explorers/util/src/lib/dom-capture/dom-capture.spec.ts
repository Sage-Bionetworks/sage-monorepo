import { toCanvas } from 'html-to-image';
import {
  captureDomToBlob,
  DOM_CAPTURE_BACKGROUND_COLOR,
  DOM_CAPTURE_EXCLUDE_ATTRIBUTE,
  DOM_CAPTURE_IMAGE_QUALITY,
  DOM_CAPTURE_TIMEOUT_MESSAGE,
  DOM_CAPTURE_TIMEOUT_MS,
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

    await captureDomToBlob(target, PNG_MIME_TYPE, { paddingPx });

    expect(toCanvas).toHaveBeenCalledWith(
      target,
      expect.objectContaining({
        width: target.offsetWidth + paddingPx * 2,
        height: target.offsetHeight + paddingPx * 2,
        style: { padding: `${paddingPx}px` },
      }),
    );
  });

  it('should draw the image at the given pixel ratio', async () => {
    mockCanvas();
    const pixelRatio = 4;

    await captureDomToBlob(target, PNG_MIME_TYPE, { pixelRatio });

    expect(toCanvas).toHaveBeenCalledWith(target, expect.objectContaining({ pixelRatio }));
  });

  it('should leave a PNG background transparent when asked', async () => {
    mockCanvas();

    await captureDomToBlob(target, PNG_MIME_TYPE, { transparentBackground: true });

    expect(toCanvas).toHaveBeenCalledWith(
      target,
      expect.objectContaining({ backgroundColor: undefined }),
    );
  });

  it('should keep a JPEG background opaque even when asked for transparency', async () => {
    mockCanvas();

    await captureDomToBlob(target, JPEG_MIME_TYPE, { transparentBackground: true });

    expect(toCanvas).toHaveBeenCalledWith(
      target,
      expect.objectContaining({ backgroundColor: DOM_CAPTURE_BACKGROUND_COLOR }),
    );
  });

  it.each([
    { embedFonts: undefined, skipFonts: true },
    { embedFonts: true, skipFonts: false },
  ])(
    'should skip web fonts unless asked to embed them ($embedFonts)',
    async ({ embedFonts, skipFonts }) => {
      mockCanvas();

      await captureDomToBlob(target, PNG_MIME_TYPE, { embedFonts });

      expect(toCanvas).toHaveBeenCalledWith(target, expect.objectContaining({ skipFonts }));
    },
  );

  describe('canvas rendering', () => {
    const pixelRatio = 4;
    const sharpChartDataUrl = 'data:image/png;base64,c2hhcnAtY2hhcnQ=';

    function renderTargetWithCanvas() {
      const plot = document.createElement('figure');
      const chartCanvas = document.createElement('canvas');
      plot.appendChild(chartCanvas);
      const sharpCanvas = { toDataURL: () => sharpChartDataUrl } as HTMLCanvasElement;
      return { plot, chartCanvas, sharpCanvas };
    }

    it('should copy each canvas as drawn by renderCanvas while the capture runs', async () => {
      const { plot, chartCanvas, sharpCanvas } = renderTargetWithCanvas();
      const renderCanvas = jest.fn(() => sharpCanvas);
      let copiedDataUrl = '';
      (toCanvas as jest.Mock).mockImplementation(async () => {
        copiedDataUrl = chartCanvas.toDataURL();
        return { toBlob: (callback: BlobCallback) => callback(new Blob(['image'])) };
      });

      await captureDomToBlob(plot, PNG_MIME_TYPE, { pixelRatio, renderCanvas });

      expect(renderCanvas).toHaveBeenCalledWith(chartCanvas, pixelRatio);
      expect(copiedDataUrl).toBe(sharpChartDataUrl);
    });

    it('should restore each canvas after the capture', async () => {
      const { plot, chartCanvas, sharpCanvas } = renderTargetWithCanvas();
      mockCanvas();

      await captureDomToBlob(plot, PNG_MIME_TYPE, { pixelRatio, renderCanvas: () => sharpCanvas });

      expect(Object.hasOwn(chartCanvas, 'toDataURL')).toBe(false);
    });

    it('should fail the capture and leave the page as it was when renderCanvas throws', async () => {
      const { plot, chartCanvas, sharpCanvas } = renderTargetWithCanvas();
      const otherChartCanvas = document.createElement('canvas');
      plot.appendChild(otherChartCanvas);
      const renderFailure = new Error('chart was disposed');
      const renderCanvas = jest
        .fn()
        .mockReturnValueOnce(sharpCanvas)
        .mockImplementationOnce(() => {
          throw renderFailure;
        });
      const pageGetComputedStyle = window.getComputedStyle;

      await expect(
        captureDomToBlob(plot, PNG_MIME_TYPE, { pixelRatio, renderCanvas }),
      ).rejects.toBe(renderFailure);

      expect(Object.hasOwn(chartCanvas, 'toDataURL')).toBe(false);
      expect(window.getComputedStyle).toBe(pageGetComputedStyle);
      expect(toCanvas).not.toHaveBeenCalled();
    });

    describe('when the capture never finishes', () => {
      beforeEach(() => jest.useFakeTimers());
      afterEach(() => jest.useRealTimers());

      it('should fail after the timeout and leave the page as it was', async () => {
        const { plot, chartCanvas, sharpCanvas } = renderTargetWithCanvas();
        (toCanvas as jest.Mock).mockReturnValue(new Promise(() => undefined));
        const pageGetComputedStyle = window.getComputedStyle;

        const capture = captureDomToBlob(plot, PNG_MIME_TYPE, {
          pixelRatio,
          renderCanvas: () => sharpCanvas,
        });
        jest.advanceTimersByTime(DOM_CAPTURE_TIMEOUT_MS);

        await expect(capture).rejects.toThrow(DOM_CAPTURE_TIMEOUT_MESSAGE);

        expect(Object.hasOwn(chartCanvas, 'toDataURL')).toBe(false);
        expect(window.getComputedStyle).toBe(pageGetComputedStyle);
      });
    });

    it('should copy a canvas as it is when renderCanvas returns nothing', async () => {
      const { plot, chartCanvas } = renderTargetWithCanvas();
      let hadOwnToDataUrl = true;
      (toCanvas as jest.Mock).mockImplementation(async () => {
        hadOwnToDataUrl = Object.hasOwn(chartCanvas, 'toDataURL');
        return { toBlob: (callback: BlobCallback) => callback(new Blob(['image'])) };
      });

      await captureDomToBlob(plot, PNG_MIME_TYPE, { pixelRatio, renderCanvas: () => undefined });

      expect(hadOwnToDataUrl).toBe(false);
    });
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
