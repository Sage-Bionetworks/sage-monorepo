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

/** Captured at module load so concurrent calls always restore to the real native function. */
let nativeGetComputedStyle: Window['getComputedStyle'];
if (typeof window !== 'undefined') {
  nativeGetComputedStyle = window.getComputedStyle.bind(window);
}

/**
 * Captures a DOM element as a Blob image using html-to-image,
 * with optimizations to skip fonts and CSS custom properties.
 */
export async function captureDomToBlob(
  target: HTMLElement,
  mimeType: ImageMimeType,
  paddingPx = 0,
): Promise<Blob | null> {
  paddingPx = Math.max(0, paddingPx);
  const restore = patchGetComputedStyleToSkipCSSVars();

  try {
    // html-to-image's toBlob ignores its type option and always encodes PNG, so encode the canvas here
    const canvas = await toCanvas(target, {
      backgroundColor: DOM_CAPTURE_BACKGROUND_COLOR,
      width: target.offsetWidth + paddingPx * 2,
      height: target.offsetHeight + paddingPx * 2,
      skipFonts: true,
      style: paddingPx > 0 ? { padding: `${paddingPx}px` } : undefined,
      filter: isIncludedInCapture,
    });
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, mimeType, DOM_CAPTURE_IMAGE_QUALITY),
    );
  } finally {
    restore();
  }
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
