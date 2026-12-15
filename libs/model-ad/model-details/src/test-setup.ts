import '@testing-library/jest-dom';
import {
  mockChartColorTokens,
  mockElementClientSize,
  mockResizeObserver,
  mockSvgGetBBox,
} from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv();

mockChartColorTokens();
mockElementClientSize();
mockResizeObserver();
mockSvgGetBBox();
