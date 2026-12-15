import { ApplicationRef, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { render, screen } from '@testing-library/angular';
import {
  WIDEST_LINE_WIDTH_PROPERTY,
  WidestLineWidthDirective,
} from './widest-line-width.directive';

const LINE_WIDTHS = [98.4, 100.2];
const WIDEST_LINE_WIDTH = '101px';
const WIDER_LINE_WIDTHS = [98.4, 140.6];
const WIDER_WIDEST_LINE_WIDTH = '141px';

@Component({
  imports: [WidestLineWidthDirective],
  template: `<a explorersWidestLineWidth data-testid="link"
    ><span>{{ label() }}</span></a
  >`,
})
class TestHostComponent {
  readonly label = signal('Disease Correlation');
}

let notifyResize: ResizeObserverCallback | undefined;
const disconnect = jest.fn();
let renderedLineWidths: number[];

class ResizeObserverStub {
  constructor(callback: ResizeObserverCallback) {
    notifyResize = callback;
  }
  observe = jest.fn();
  unobserve = jest.fn();
  disconnect = disconnect;
}

async function setup() {
  const { fixture } = await render(TestHostComponent);
  // afterNextRender callbacks, which measure and install the observers, only run on tick
  TestBed.inject(ApplicationRef).tick();

  const resizeCallback = notifyResize;
  if (!resizeCallback) throw new Error('The directive never constructed a ResizeObserver');

  const link = screen.getByTestId('link');
  return {
    fixture,
    link,
    widestLineWidth: () => link.style.getPropertyValue(WIDEST_LINE_WIDTH_PROPERTY),
    triggerResize: () => resizeCallback([], {} as ResizeObserver),
  };
}

describe('WidestLineWidthDirective', () => {
  beforeEach(() => {
    notifyResize = undefined;
    disconnect.mockClear();
    renderedLineWidths = LINE_WIDTHS;
    global.ResizeObserver = ResizeObserverStub as unknown as typeof ResizeObserver;
    Range.prototype.getClientRects = jest.fn(
      () => renderedLineWidths.map((width) => ({ width })) as unknown as DOMRectList,
    );
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      callback(0);
      return 0;
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should set the widest line width as a custom property once the text renders', async () => {
    const { widestLineWidth } = await setup();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);
  });

  it('should update the widest line width when the host or its container resizes', async () => {
    const { widestLineWidth, triggerResize } = await setup();

    renderedLineWidths = WIDER_LINE_WIDTHS;
    triggerResize();

    expect(widestLineWidth()).toBe(WIDER_WIDEST_LINE_WIDTH);
  });

  it('should update the widest line width when the text changes', async () => {
    const { fixture, widestLineWidth } = await setup();

    renderedLineWidths = WIDER_LINE_WIDTHS;
    fixture.componentInstance.label.set('Disease Correlation and Expression');
    fixture.detectChanges();
    // MutationObserver callbacks run as a microtask
    await Promise.resolve();

    expect(widestLineWidth()).toBe(WIDER_WIDEST_LINE_WIDTH);
  });

  it('should measure without its own width, so a host capped by it can widen again', async () => {
    const { link, widestLineWidth, triggerResize } = await setup();
    // A host capped at the last width wraps its text into narrower lines.
    Range.prototype.getClientRects = jest.fn(() => {
      const isCapped = link.style.getPropertyValue(WIDEST_LINE_WIDTH_PROPERTY) !== '';
      return (isCapped ? LINE_WIDTHS : WIDER_LINE_WIDTHS).map((width) => ({
        width,
      })) as unknown as DOMRectList;
    });

    triggerResize();

    expect(widestLineWidth()).toBe(WIDER_WIDEST_LINE_WIDTH);
  });

  it('should leave the custom property unset when the host renders no text lines', async () => {
    renderedLineWidths = [];
    const { widestLineWidth } = await setup();

    expect(widestLineWidth()).toBe('');
  });

  it('should keep the last width when the host stops rendering text lines', async () => {
    const { widestLineWidth, triggerResize } = await setup();

    renderedLineWidths = [];
    triggerResize();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);
  });

  it('should disconnect its observers when destroyed', async () => {
    const disconnectTextObserver = jest.spyOn(MutationObserver.prototype, 'disconnect');
    const { fixture } = await setup();

    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
    expect(disconnectTextObserver).toHaveBeenCalled();
  });
});
