import { ApplicationRef, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { mockRangeClientRects, mockResizeObserver } from '@sagebionetworks/explorers/testing/jsdom';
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
  template: `<div data-testid="container">
    <a explorersWidestLineWidth [capsOwnWidth]="capsOwnWidth" data-testid="link"
      ><span>{{ label() }}</span></a
    >
  </div>`,
})
class TestHostComponent {
  readonly label = signal('Disease Correlation');
  capsOwnWidth = false;
}

const observe = jest.fn();
const disconnect = jest.fn();
let notifyResize: ResizeObserverCallback | undefined;
let renderedLineWidths: number[];

let queuedFrames: Map<number, FrameRequestCallback>;
let lastFrameHandle: number;

function runFrame() {
  const callbacks = Array.from(queuedFrames.values());
  queuedFrames.clear();
  callbacks.forEach((callback) => callback(performance.now()));
}

// A host capped at the last width wraps its text into narrower lines.
function renderLinesNarrowerWhenCapped(link: HTMLElement) {
  jest.mocked(Range.prototype.getClientRects).mockImplementation(() => {
    const isCapped = link.style.getPropertyValue(WIDEST_LINE_WIDTH_PROPERTY) !== '';
    return (isCapped ? LINE_WIDTHS : WIDER_LINE_WIDTHS).map((width) => ({
      width,
    })) as unknown as DOMRectList;
  });
}

async function setup({ capsOwnWidth = false } = {}) {
  const { fixture } = await render(TestHostComponent, { componentProperties: { capsOwnWidth } });
  // afterNextRender callbacks, which measure and install the observers, only run on tick
  TestBed.inject(ApplicationRef).tick();

  const resizeCallback = notifyResize;
  if (!resizeCallback) throw new Error('The directive never constructed a ResizeObserver');

  const link = screen.getByTestId('link');
  return {
    fixture,
    link,
    container: screen.getByTestId('container'),
    widestLineWidth: () => link.style.getPropertyValue(WIDEST_LINE_WIDTH_PROPERTY),
    triggerResize: () => resizeCallback([], {} as ResizeObserver),
  };
}

describe('WidestLineWidthDirective', () => {
  mockResizeObserver();
  mockRangeClientRects();

  beforeEach(() => {
    notifyResize = undefined;
    observe.mockClear();
    disconnect.mockClear();
    jest.mocked(ResizeObserver).mockImplementation((callback) => {
      notifyResize = callback;
      return { observe, unobserve: jest.fn(), disconnect };
    });

    renderedLineWidths = LINE_WIDTHS;
    jest
      .mocked(Range.prototype.getClientRects)
      .mockImplementation(
        () => renderedLineWidths.map((width) => ({ width })) as unknown as DOMRectList,
      );

    queuedFrames = new Map();
    lastFrameHandle = 0;
    jest.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      lastFrameHandle += 1;
      queuedFrames.set(lastFrameHandle, callback);
      return lastFrameHandle;
    });
    jest.spyOn(window, 'cancelAnimationFrame').mockImplementation((handle) => {
      queuedFrames.delete(handle);
    });
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('should set the widest line width as a custom property once the text renders', async () => {
    const { widestLineWidth } = await setup();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);
  });

  it('should update the widest line width in the frame after the host resizes', async () => {
    const { widestLineWidth, triggerResize } = await setup();

    renderedLineWidths = WIDER_LINE_WIDTHS;
    triggerResize();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);

    runFrame();

    expect(widestLineWidth()).toBe(WIDER_WIDEST_LINE_WIDTH);
  });

  it('should measure once per frame, however many resizes come before it', async () => {
    const { triggerResize } = await setup();
    const measurementsBeforeResizes = jest.mocked(Range.prototype.getClientRects).mock.calls.length;

    triggerResize();
    triggerResize();
    runFrame();

    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(1);
    expect(jest.mocked(Range.prototype.getClientRects).mock.calls.length).toBe(
      measurementsBeforeResizes + 1,
    );

    triggerResize();

    expect(window.requestAnimationFrame).toHaveBeenCalledTimes(2);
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

  it('should observe only the host when it does not cap its own width', async () => {
    const { link, container } = await setup();

    expect(observe).toHaveBeenCalledWith(link);
    expect(observe).not.toHaveBeenCalledWith(container);
  });

  it('should keep its width while measuring when it does not cap its own width', async () => {
    const { link, widestLineWidth, triggerResize } = await setup();
    renderLinesNarrowerWhenCapped(link);

    triggerResize();
    runFrame();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);
  });

  it('should also observe its container when it caps its own width', async () => {
    const { link, container } = await setup({ capsOwnWidth: true });

    expect(observe).toHaveBeenCalledWith(link);
    expect(observe).toHaveBeenCalledWith(container);
  });

  it('should measure without its own width when it caps it, so the host can widen again', async () => {
    const { link, widestLineWidth, triggerResize } = await setup({ capsOwnWidth: true });
    renderLinesNarrowerWhenCapped(link);

    triggerResize();
    runFrame();

    expect(widestLineWidth()).toBe(WIDER_WIDEST_LINE_WIDTH);
  });

  it('should leave the custom property unset when the host renders no text lines', async () => {
    renderedLineWidths = [];
    const { widestLineWidth } = await setup();

    expect(widestLineWidth()).toBe('');
  });

  it('should keep the last width when the host stops rendering text lines', async () => {
    const { widestLineWidth, triggerResize } = await setup({ capsOwnWidth: true });

    renderedLineWidths = [];
    triggerResize();
    runFrame();

    expect(widestLineWidth()).toBe(WIDEST_LINE_WIDTH);
  });

  it('should disconnect its observers when destroyed', async () => {
    const disconnectTextObserver = jest.spyOn(MutationObserver.prototype, 'disconnect');
    const { fixture } = await setup();

    fixture.destroy();

    expect(disconnect).toHaveBeenCalled();
    expect(disconnectTextObserver).toHaveBeenCalled();
  });

  it('should cancel a pending update when destroyed', async () => {
    const { fixture, triggerResize } = await setup();
    triggerResize();
    const pendingFrame = lastFrameHandle;

    fixture.destroy();

    expect(window.cancelAnimationFrame).toHaveBeenCalledWith(pendingFrame);
    expect(queuedFrames.size).toBe(0);
  });
});
