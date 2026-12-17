import { DestroyRef, inject, Injectable } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Params, Router } from '@angular/router';
import { KEEP_COMPARISON_TOOL_STATE_KEY } from '@sagebionetworks/explorers/constants';
import { ComparisonToolUrlParams } from '@sagebionetworks/explorers/models';
import { isEqual } from 'lodash';
import { Observable } from 'rxjs';
import { debounceTime, distinctUntilChanged, map, shareReplay } from 'rxjs/operators';
import {
  deserializeComparisonToolUrlParams,
  hasParamsChangedOnRead,
  serializeComparisonToolUrlParams,
} from './comparison-tool-url-params';
import { LoggerService } from './logger.service';

export const COMPARISON_TOOL_URL_SYNC_DEBOUNCE_MS = 50;

@Injectable()
export class ComparisonToolUrlService {
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly logger = inject(LoggerService).forSource('ComparisonToolUrlService');

  // Only this stream reports malformed params: it sees each URL change once, whereas syncToUrl
  // re-reads the same URL on every state write.
  readonly params$: Observable<ComparisonToolUrlParams> = this.route.queryParams.pipe(
    debounceTime(COMPARISON_TOOL_URL_SYNC_DEBOUNCE_MS),
    map((params) => deserializeComparisonToolUrlParams(params, this.logger)),
    distinctUntilChanged((prev, curr) => isEqual(prev, curr)),
    shareReplay({ bufferSize: 1, refCount: true }),
    takeUntilDestroyed(this.destroyRef),
  );

  currentParams(): ComparisonToolUrlParams {
    return this.deserialize(this.route.snapshot.queryParams);
  }

  /**
   * Whether the navigation that produced the current URL was marked with KEEP_COMPARISON_TOOL_STATE.
   * Re-entry runs during route activation, before the router records the navigation as the last
   * successful one, while the debounced on-tool params run after it ends, so both are checked.
   */
  isKeepStateNavigation(): boolean {
    const navigation = this.router.currentNavigation() ?? this.router.lastSuccessfulNavigation;
    return navigation?.extras.state?.[KEEP_COMPARISON_TOOL_STATE_KEY] === true;
  }

  syncToUrl(state: ComparisonToolUrlParams): void {
    const currentParams = this.route.snapshot.queryParams;
    const currentState = this.deserialize(currentParams);

    // Compare all tracked state properties. Params changed on read are written back even then, so a
    // shared link carries only the state the tool shows.
    if (this.isStateEqual(currentState, state) && !hasParamsChangedOnRead(currentParams)) {
      return;
    }

    const queryParams = this.serialize(state);

    this.router.navigate([], {
      relativeTo: this.route,
      queryParams,
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  clearUrl(): void {
    this.router.navigate([], {
      relativeTo: this.route,
      queryParams: {},
      replaceUrl: true,
    });
  }

  private isStateEqual(current: ComparisonToolUrlParams, next: ComparisonToolUrlParams): boolean {
    return (
      isEqual(current.pinnedItems ?? [], next.pinnedItems ?? []) &&
      isEqual(current.categories ?? [], next.categories ?? []) &&
      isEqual(current.sortFields ?? [], next.sortFields ?? []) &&
      isEqual(current.sortOrders ?? [], next.sortOrders ?? []) &&
      isEqual(current.filterSelections ?? {}, next.filterSelections ?? {}) &&
      (current.selectedRowId ?? null) === (next.selectedRowId ?? null)
    );
  }

  private serialize(state: ComparisonToolUrlParams): Params {
    return serializeComparisonToolUrlParams(state, this.route.snapshot.queryParams);
  }

  private deserialize(params: Params): ComparisonToolUrlParams {
    return deserializeComparisonToolUrlParams(params);
  }
}
