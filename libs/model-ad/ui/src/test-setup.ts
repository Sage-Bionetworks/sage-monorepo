import '@testing-library/jest-dom';
import {
  disableChartAnimation,
  mockElementClientSize,
  mockResizeObserver,
  mockSvgGetBBox,
} from '@sagebionetworks/explorers/testing/jsdom';
import { setupZoneTestEnv } from 'jest-preset-angular/setup-env/zone';
setupZoneTestEnv();

disableChartAnimation();
mockElementClientSize();
mockResizeObserver();
mockSvgGetBBox();
