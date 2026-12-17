import {
  afterNextRender,
  booleanAttribute,
  Directive,
  ElementRef,
  inject,
  input,
  OnDestroy,
} from '@angular/core';

// Components using this directive must read var(--widest-line-width) in their styles, with a
// fallback for before the first measurement. A style that caps the host's own width with it must
// also set capsOwnWidth on the host.
export const WIDEST_LINE_WIDTH_PROPERTY = '--widest-line-width';

/**
 * Exposes the width of the host's widest rendered line of text as a CSS custom property, so styles
 * can size the host, or decorations such as underlines, to the text rather than to the full element
 * box.
 */
@Directive({
  selector: '[explorersWidestLineWidth]',
})
export class WidestLineWidthDirective implements OnDestroy {
  /**
   * Measures the text without the host's cap, so a capped host can widen again, and also tracks the
   * container's width, since a capped host keeps its size when its container widens.
   */
  readonly capsOwnWidth = input(false, { transform: booleanAttribute });

  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  private resizeObserver?: ResizeObserver;
  private textObserver?: MutationObserver;
  private pendingFrame?: number;

  constructor() {
    afterNextRender(() => {
      this.updateWidestLineWidth();

      // A host sized from the property resizes when it is updated, and resizing an observed element
      // inside its own resize callback is a ResizeObserver loop error, so resizes update next frame.
      this.resizeObserver = new ResizeObserver(() => this.scheduleUpdate());
      this.resizeObserver.observe(this.element);
      const container = this.element.parentElement;
      if (this.capsOwnWidth() && container) this.resizeObserver.observe(container);

      // New text can wrap to a different widest line without resizing the host.
      this.textObserver = new MutationObserver(() => this.updateWidestLineWidth());
      this.textObserver.observe(this.element, {
        characterData: true,
        childList: true,
        subtree: true,
      });

      // A web font swap changes text metrics without necessarily resizing the host element.
      document.fonts?.ready.then(() => this.updateWidestLineWidth());
    });
  }

  ngOnDestroy() {
    this.resizeObserver?.disconnect();
    this.textObserver?.disconnect();
    if (this.pendingFrame !== undefined) cancelAnimationFrame(this.pendingFrame);
  }

  private scheduleUpdate() {
    if (this.pendingFrame !== undefined) return;
    this.pendingFrame = requestAnimationFrame(() => {
      this.pendingFrame = undefined;
      this.updateWidestLineWidth();
    });
  }

  private updateWidestLineWidth() {
    const style = this.element.style;
    const previousWidth = style.getPropertyValue(WIDEST_LINE_WIDTH_PROPERTY);
    if (this.capsOwnWidth()) style.removeProperty(WIDEST_LINE_WIDTH_PROPERTY);

    const lineWidths = this.getTextLineWidths();
    const width = lineWidths.length > 0 ? `${Math.ceil(Math.max(...lineWidths))}px` : previousWidth;
    if (width) style.setProperty(WIDEST_LINE_WIDTH_PROPERTY, width);
  }

  private getTextLineWidths(): number[] {
    // Ranges over text nodes yield one rect per rendered line; a range over the host would instead
    // yield the box of any block-level child, which is as wide as the host.
    const textNodes = document.createTreeWalker(this.element, NodeFilter.SHOW_TEXT);
    const textRange = document.createRange();
    const lineWidths: number[] = [];

    for (let textNode = textNodes.nextNode(); textNode; textNode = textNodes.nextNode()) {
      textRange.selectNodeContents(textNode);
      lineWidths.push(...Array.from(textRange.getClientRects(), (rect) => rect.width));
    }

    return lineWidths;
  }
}
