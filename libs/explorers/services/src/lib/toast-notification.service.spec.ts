import { TestBed } from '@angular/core/testing';
import { provideNoopAnimations } from '@angular/platform-browser/animations';
import {
  getPinLimitWarning,
  getToastDurationMs,
  MAX_PIN_LIMIT,
  TOAST_MIN_DURATION_MS,
} from '@sagebionetworks/explorers/constants';
import { render, RenderResult, screen } from '@testing-library/angular';
import userEvent from '@testing-library/user-event';
import { MessageService } from 'primeng/api';
import { Toast } from 'primeng/toast';
import { ToastNotificationService } from './toast-notification.service';

const SHORT_WARNING = getPinLimitWarning(MAX_PIN_LIMIT, MAX_PIN_LIMIT);
const LONG_WARNING = getPinLimitWarning(9, MAX_PIN_LIMIT, {
  viewNoun: { singular: 'Protein', plural: 'Proteins' },
  parentNoun: { singular: 'Gene', plural: 'Genes' },
});
const PIN_ALL_ERROR = 'Something went wrong while pinning all matching rows. Please try again.';
const SHARE_URL_INFO = 'URL copied to clipboard';

type TimedToastMethod = 'showWarning' | 'showSuccess' | 'showInfo';

describe('ToastNotificationService', () => {
  let fixture: RenderResult<unknown>['fixture'];
  let toastNotificationService: ToastNotificationService;

  beforeEach(async () => {
    ({ fixture } = await render('<p-toast></p-toast>', {
      imports: [Toast],
      providers: [provideNoopAnimations(), MessageService],
    }));
    toastNotificationService = TestBed.inject(ToastNotificationService);
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  // A removed toast leaves the DOM when its leave animation ends, which the fake timers hold as a
  // microtask. Advancing by 0 runs it, so a toast removed by MessageService.clear() is noticed too.
  const settle = () => {
    fixture.detectChanges();
    jest.advanceTimersByTime(0);
  };

  const show = (method: TimedToastMethod | 'showError', message: string) => {
    toastNotificationService[method](message);
    settle();
  };

  const advance = (ms: number) => {
    jest.advanceTimersByTime(ms);
    settle();
  };

  it.each<TimedToastMethod>(['showWarning', 'showSuccess', 'showInfo'])(
    'closes a short message from %s after the minimum duration',
    (method) => {
      show(method, SHORT_WARNING);

      advance(TOAST_MIN_DURATION_MS - 1);
      expect(screen.getByText(SHORT_WARNING)).toBeInTheDocument();

      advance(1);
      expect(screen.queryByText(SHORT_WARNING)).not.toBeInTheDocument();
    },
  );

  it('keeps a long message open past the minimum duration, until it can be read', () => {
    const longWarningDurationMs = getToastDurationMs(LONG_WARNING);
    expect(longWarningDurationMs).toBeGreaterThan(TOAST_MIN_DURATION_MS);

    show('showWarning', LONG_WARNING);

    advance(TOAST_MIN_DURATION_MS);
    expect(screen.getByText(LONG_WARNING)).toBeInTheDocument();

    advance(longWarningDurationMs - TOAST_MIN_DURATION_MS);
    expect(screen.queryByText(LONG_WARNING)).not.toBeInTheDocument();
  });

  it('keeps an error open until the user closes it', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const muchLongerThanAnyTimedToastMs = 10 * TOAST_MIN_DURATION_MS;

    show('showError', PIN_ALL_ERROR);

    advance(muchLongerThanAnyTimedToastMs);
    expect(screen.getByText(PIN_ALL_ERROR)).toBeInTheDocument();

    await user.click(screen.getByRole('button'));
    settle();
    expect(screen.queryByText(PIN_ALL_ERROR)).not.toBeInTheDocument();
  });

  it('closes only the toast whose time ran out', () => {
    const delayBeforeLaterToastsMs = TOAST_MIN_DURATION_MS - 1000;

    show('showWarning', SHORT_WARNING);
    advance(delayBeforeLaterToastsMs);
    show('showInfo', SHARE_URL_INFO);
    show('showError', PIN_ALL_ERROR);

    advance(TOAST_MIN_DURATION_MS - delayBeforeLaterToastsMs);
    expect(screen.queryByText(SHORT_WARNING)).not.toBeInTheDocument();
    expect(screen.getByText(SHARE_URL_INFO)).toBeInTheDocument();
    expect(screen.getByText(PIN_ALL_ERROR)).toBeInTheDocument();
  });

  it('keeps a toast open while the pointer is over it', async () => {
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
    const shortWarningDurationMs = getToastDurationMs(SHORT_WARNING);

    show('showWarning', SHORT_WARNING);
    const toast = screen.getByRole('alert');

    await user.hover(toast);
    advance(shortWarningDurationMs);
    expect(screen.getByText(SHORT_WARNING)).toBeInTheDocument();

    await user.unhover(toast);
    advance(shortWarningDurationMs);
    expect(screen.queryByText(SHORT_WARNING)).not.toBeInTheDocument();
  });
});
