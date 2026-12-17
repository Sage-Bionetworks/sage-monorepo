import { toCanvas } from 'html-to-image';

export const PNG_MIME_TYPE = 'image/png';
export const JPEG_MIME_TYPE = 'image/jpeg';
export type ImageMimeType = typeof PNG_MIME_TYPE | typeof JPEG_MIME_TYPE;

// opaque so JPEG, which has no alpha channel, does not render transparent areas black
export const DOM_CAPTURE_BACKGROUND_COLOR = '#fff';
// the canvas default (0.92) leaves compression artifacts around plot text
export const DOM_CAPTURE_IMAGE_QUALITY = 1;

/** Put this attribute on an element to leave it, and everything inside it, out of captured images. */
export const DOM_CAPTURE_EXCLUDE_ATTRIBUTE = 'data-dom-capture-exclude';

// html-to-image waits on image decodes and font fetches that can stay pending forever, and the
// page stays blocked while a download is captured, so the capture fails after this long instead.
// html-to-image can't be cancelled, so a capture that times out finishes in the background and its
// result is dropped.
export const DOM_CAPTURE_TIMEOUT_MS = 30_000;
export const DOM_CAPTURE_TIMEOUT_MESSAGE = 'The image capture did not finish in time';

export interface DomCaptureOptions {
  paddingPx?: number;
  /** Image pixels per CSS pixel. Defaults to the screen's `devicePixelRatio`. */
  pixelRatio?: number;
  /** PNG only. JPEG has no alpha channel, so a JPEG image keeps the white background. */
  transparentBackground?: boolean;
  /**
   * Text is drawn in a fallback font unless the page's web fonts are embedded, which fetches and
   * inlines each font file the element uses.
   */
  embedFonts?: boolean;
  /**
   * A canvas is copied at its own resolution, so a `pixelRatio` above the screen's blurs it. Return
   * a copy of the canvas drawn at `pixelRatio` to keep it sharp, or `undefined` to copy it as it is.
   */
  renderCanvas?: (canvas: HTMLCanvasElement, pixelRatio: number) => HTMLCanvasElement | undefined;
}

/** Captured at module load so concurrent calls always restore to the real native function. */
let nativeGetComputedStyle: Window['getComputedStyle'];
if (typeof window !== 'undefined') {
  nativeGetComputedStyle = window.getComputedStyle.bind(window);
}

/**
 * Captures a DOM element as a Blob image using html-to-image, skipping CSS custom properties and,
 * unless asked, web fonts to keep it fast.
 */
export async function captureDomToBlob(
  target: HTMLElement,
  mimeType: ImageMimeType,
  {
    paddingPx = 0,
    pixelRatio,
    transparentBackground = false,
    embedFonts = false,
    renderCanvas,
  }: DomCaptureOptions = {},
): Promise<Blob | null> {
  paddingPx = Math.max(0, paddingPx);
  const restoreCanvases =
    pixelRatio && renderCanvas
      ? copyCanvasesAsRendered(target, pixelRatio, renderCanvas)
      : () => undefined;
  const restoreGetComputedStyle = patchGetComputedStyleToSkipCSSVars();
  let timeoutId: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timeoutId = setTimeout(
      () => reject(new Error(DOM_CAPTURE_TIMEOUT_MESSAGE)),
      DOM_CAPTURE_TIMEOUT_MS,
    );
  });

  const capture = async (): Promise<Blob | null> => {
    // html-to-image's toBlob ignores its type option and always encodes PNG, so encode the canvas here
    const canvas = await toCanvas(target, {
      backgroundColor:
        transparentBackground && mimeType === PNG_MIME_TYPE
          ? undefined
          : DOM_CAPTURE_BACKGROUND_COLOR,
      width: target.offsetWidth + paddingPx * 2,
      height: target.offsetHeight + paddingPx * 2,
      pixelRatio,
      skipFonts: !embedFonts,
      style: paddingPx > 0 ? { padding: `${paddingPx}px` } : undefined,
      filter: isIncludedInCapture,
    });
    return new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mimeType, DOM_CAPTURE_IMAGE_QUALITY),
    );
  };

  try {
    return await Promise.race([capture(), timeout]);
  } finally {
    clearTimeout(timeoutId);
    restoreCanvases();
    restoreGetComputedStyle();
  }
}

// html-to-image copies each canvas through its toDataURL, so an own toDataURL on the canvas hands it
// the sharper copy instead.
function copyCanvasesAsRendered(
  target: HTMLElement,
  pixelRatio: number,
  renderCanvas: NonNullable<DomCaptureOptions['renderCanvas']>,
): () => void {
  const replacedCanvases: HTMLCanvasElement[] = [];
  const restore = () =>
    replacedCanvases.forEach((canvas) => Reflect.deleteProperty(canvas, 'toDataURL'));
  try {
    for (const canvas of Array.from(target.querySelectorAll('canvas'))) {
      const rendered = renderCanvas(canvas, pixelRatio);
      if (!rendered) continue;
      Object.defineProperty(canvas, 'toDataURL', {
        value: rendered.toDataURL.bind(rendered),
        configurable: true,
      });
      replacedCanvases.push(canvas);
    }
  } catch (error) {
    restore();
    throw error;
  }
  return restore;
}

// html-to-image types its filter argument as HTMLElement, but it also passes text and comment nodes
function isIncludedInCapture(node: Node): boolean {
  return !(node instanceof Element && node.hasAttribute(DOM_CAPTURE_EXCLUDE_ATTRIBUTE));
}

/**
 * Patches getComputedStyle to hide CSS custom properties (--vars) from html-to-image,
 * reducing the number of properties copied per node during serialization.
 * Returns a restore function to undo the patch after capture.
 */
function patchGetComputedStyleToSkipCSSVars(): () => void {
  window.getComputedStyle = (elt: Element, pseudo?: string | null): CSSStyleDeclaration => {
    const style = nativeGetComputedStyle(elt, pseudo);
    return new Proxy(style, {
      get(target, prop) {
        const allProps = target as CSSStyleDeclaration;

        if (prop === 'length') {
          let count = 0;
          for (let i = 0; i < allProps.length; i++) {
            if (!allProps[i].startsWith('--')) count++;
          }
          return count;
        }

        if (typeof prop === 'string' && !isNaN(Number(prop))) {
          const index = Number(prop);
          let count = 0;
          for (let i = 0; i < allProps.length; i++) {
            if (!allProps[i].startsWith('--')) {
              if (count === index) return allProps[i];
              count++;
            }
          }
          return undefined;
        }

        const value = (target as unknown as Record<string | symbol, unknown>)[prop];
        return typeof value === 'function' ? value.bind(target) : value;
      },
    });
  };

  return () => {
    window.getComputedStyle = nativeGetComputedStyle;
  };
}
