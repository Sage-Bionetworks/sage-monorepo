import { ViewportScroller } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import {
  Event,
  NavigationEnd,
  NavigationSkipped,
  NavigationSkippedCode,
  Router,
  Scroll,
} from '@angular/router';
import { Subject } from 'rxjs';
import { provideExplorersRouterScrolling } from './explorers-router-scrolling';

const TABLE_PATH = '/comparison/eqtl';
const OTHER_PATH = '/about';
const TOP: [number, number] = [0, 0];
const SAVED_POSITION: [number, number] = [0, 574];

function setup() {
  const events = new Subject<Event>();
  const viewportScroller = {
    scrollToPosition: jest.fn(),
    setHistoryScrollRestoration: jest.fn(),
  };

  TestBed.configureTestingModule({
    providers: [
      provideExplorersRouterScrolling(),
      { provide: Router, useValue: { events } },
      { provide: ViewportScroller, useValue: viewportScroller },
    ],
  });
  TestBed.inject(Router);

  let navigationId = 0;
  const navigateTo = (url: string, position: [number, number] | null = null) => {
    navigationId += 1;
    events.next(new Scroll(new NavigationEnd(navigationId, url, url), position, null));
  };
  const skipSameUrlNavigation = (url: string) => {
    navigationId += 1;
    const skipped = new NavigationSkipped(
      navigationId,
      url,
      '',
      NavigationSkippedCode.IgnoredSameUrlNavigation,
    );
    events.next(new Scroll(skipped, null, null));
  };

  return { navigateTo, skipSameUrlNavigation, viewportScroller };
}

describe('provideExplorersRouterScrolling', () => {
  it('takes over scroll restoration from the browser', () => {
    const { viewportScroller } = setup();
    expect(viewportScroller.setHistoryScrollRestoration).toHaveBeenCalledWith('manual');
  });

  it('scrolls to the top on the first navigation', () => {
    const { navigateTo, viewportScroller } = setup();

    navigateTo(`${TABLE_PATH}?selected=row-1`);

    expect(viewportScroller.scrollToPosition).toHaveBeenCalledWith(TOP);
  });

  it('scrolls to the top when the path changes', () => {
    const { navigateTo, viewportScroller } = setup();
    navigateTo(`${TABLE_PATH}?selected=row-1`);
    viewportScroller.scrollToPosition.mockClear();

    navigateTo(`${OTHER_PATH}?selected=row-1`);

    expect(viewportScroller.scrollToPosition).toHaveBeenCalledWith(TOP);
  });

  it('keeps the scroll position when only the query params change', () => {
    const { navigateTo, viewportScroller } = setup();
    navigateTo(TABLE_PATH);
    viewportScroller.scrollToPosition.mockClear();

    navigateTo(`${TABLE_PATH}?selected=row-2`);
    navigateTo(`${TABLE_PATH}?selected=row-2&pinned=row-1`);

    expect(viewportScroller.scrollToPosition).not.toHaveBeenCalled();
  });

  it('keeps the scroll position when only the fragment changes', () => {
    const { navigateTo, viewportScroller } = setup();
    navigateTo(TABLE_PATH);
    viewportScroller.scrollToPosition.mockClear();

    navigateTo(`${TABLE_PATH}#legend`);

    expect(viewportScroller.scrollToPosition).not.toHaveBeenCalled();
  });

  it('scrolls to the top on a path change that follows a query params change', () => {
    const { navigateTo, viewportScroller } = setup();
    navigateTo(TABLE_PATH);
    navigateTo(`${TABLE_PATH}?selected=row-2`);
    viewportScroller.scrollToPosition.mockClear();

    navigateTo(OTHER_PATH);

    expect(viewportScroller.scrollToPosition).toHaveBeenCalledWith(TOP);
  });

  it('restores the saved position on back and forward', () => {
    const { navigateTo, viewportScroller } = setup();
    navigateTo(TABLE_PATH);
    navigateTo(OTHER_PATH);
    viewportScroller.scrollToPosition.mockClear();

    navigateTo(TABLE_PATH, SAVED_POSITION);

    expect(viewportScroller.scrollToPosition).toHaveBeenCalledWith(SAVED_POSITION, {
      behavior: 'instant',
    });
  });

  it('scrolls to the top when a link to the current URL is clicked', () => {
    const { navigateTo, skipSameUrlNavigation, viewportScroller } = setup();
    navigateTo(TABLE_PATH);
    viewportScroller.scrollToPosition.mockClear();

    skipSameUrlNavigation(TABLE_PATH);

    expect(viewportScroller.scrollToPosition).toHaveBeenCalledWith(TOP);
  });
});
