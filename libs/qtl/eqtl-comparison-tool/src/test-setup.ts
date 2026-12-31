import '@testing-library/jest-dom';
import {
  mockChartColorTokens,
  mockDocumentFonts,
  mockResizeObserver,
} from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv();

mockChartColorTokens();
mockDocumentFonts();
mockResizeObserver();
