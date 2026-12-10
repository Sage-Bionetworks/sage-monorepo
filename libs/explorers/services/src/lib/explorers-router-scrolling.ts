import { ViewportScroller } from '@angular/common';
import {
  EnvironmentProviders,
  inject,
  makeEnvironmentProviders,
  provideEnvironmentInitializer,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Event, NavigationEnd, Router, Scroll, UrlSerializer, UrlTree } from '@angular/router';
import { filter } from 'rxjs';

/**
 * Scrolls like the router's `scrollPositionRestoration: 'enabled'`, except that a navigation that
 * changes only the query params keeps the scroll position. The comparison tool writes its state to
 * the query params on every change, such as a row click, so the user would otherwise lose their
 * place in the table.
 *
 * Pair it with `withInMemoryScrolling({ scrollPositionRestoration: 'disabled' })`: the router keeps
 * recording positions and emitting `Scroll` events, and this provider does the scrolling.
 */
export function provideExplorersRouterScrolling(): EnvironmentProviders {
  return makeEnvironmentProviders([provideEnvironmentInitializer(scrollOnNavigation)]);
}

function scrollOnNavigation(): void {
  const router = inject(Router);
  const viewportScroller = inject(ViewportScroller);
  const urlSerializer = inject(UrlSerializer);

  const withoutQueryParams = (url: string): string => {
    const { root, fragment } = urlSerializer.parse(url);
    return urlSerializer.serialize(new UrlTree(root, {}, fragment));
  };

  viewportScroller.setHistoryScrollRestoration('manual');

  let previousUrl: string | null = null;
  router.events
    .pipe(
      filter((event: Event): event is Scroll => event instanceof Scroll),
      takeUntilDestroyed(),
    )
    .subscribe(({ routerEvent, position }) => {
      const url =
        routerEvent instanceof NavigationEnd
          ? withoutQueryParams(routerEvent.urlAfterRedirects)
          : null;
      const isQueryParamsOnlyChange = url !== null && url === previousUrl;
      previousUrl = url ?? previousUrl;

      if (position) {
        viewportScroller.scrollToPosition(position, { behavior: 'instant' });
      } else if (!isQueryParamsOnlyChange) {
        viewportScroller.scrollToPosition([0, 0]);
      }
    });
}
