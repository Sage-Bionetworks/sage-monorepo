import '@testing-library/jest-dom';
import {
  mockChartColorTokens,
  mockElementClientSize,
  mockResizeObserver,
} from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv();

mockChartColorTokens();
mockElementClientSize();
mockResizeObserver();
