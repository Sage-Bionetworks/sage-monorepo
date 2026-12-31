import '@testing-library/jest-dom';
import { mockRangeClientRects, mockResizeObserver } from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv({
  errorOnUnknownElements: true,
  errorOnUnknownProperties: true,
});

mockRangeClientRects();
mockResizeObserver();
