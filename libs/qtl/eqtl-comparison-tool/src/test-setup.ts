import '@testing-library/jest-dom';
import {
  disableChartAnimation,
  mockDocumentFonts,
  mockResizeObserver,
} from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv();

disableChartAnimation();
mockDocumentFonts();
mockResizeObserver();
