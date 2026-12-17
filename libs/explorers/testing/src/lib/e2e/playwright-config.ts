/// <reference types="node" />
import { workspaceRoot } from '@nx/devkit';
import { nxE2EPreset } from '@nx/playwright/preset';
import { defineConfig, devices } from '@playwright/test';

export type ExplorerAppName = 'agora' | 'model-ad' | 'qtl';

const APEX_PORT = 8000;
const TEST_TIMEOUT_MS = 3 * 60 * 1000;
/**
 * The APIs cache their responses, and their first response to a query can take longer on CI than
 * Playwright's 5-second default.
 * TODO(EX-275): lower this once model-ad's transcriptomics query and agora's first gene page loads
 * are fast on CI.
 */
const EXPECT_TIMEOUT_MS = 15 * 1000;
/** Gives the `<app>-data` container time to populate `<app>-mongo`. */
const WEB_SERVER_TIMEOUT_MS = 3 * 60 * 1000;
const CI_RETRIES = 2;
const CI_WORKERS = 2;
const DESKTOP_VIEWPORT = { width: 1600, height: 900 };

export const baseURL = process.env['BASE_URL'] || `http://localhost:${APEX_PORT}`;

/**
 * Builds the Playwright config shared by the explorer e2e suites. Pass the app config's own
 * `__filename`: `nxE2EPreset` resolves the test and output directories relative to it.
 */
export function defineExplorerPlaywrightConfig(appName: ExplorerAppName, configFilename: string) {
  const isCI = !!process.env['CI'];

  return defineConfig({
    ...nxE2EPreset(configFilename, { testDir: './e2e' }),
    timeout: TEST_TIMEOUT_MS,
    expect: { timeout: EXPECT_TIMEOUT_MS },
    fullyParallel: true,
    forbidOnly: isCI,
    retries: isCI ? CI_RETRIES : 0,
    workers: isCI ? CI_WORKERS : undefined,
    reporter: isCI ? [['failures'], ['html', { open: 'never' }]] : 'html',
    use: {
      baseURL,
      trace: 'on-first-retry',
    },
    webServer: {
      command: `nx run ${appName}-apex:serve-detach`,
      url: `${baseURL}/health`,
      reuseExistingServer: true,
      cwd: workspaceRoot,
      timeout: WEB_SERVER_TIMEOUT_MS,
    },
    projects: [
      {
        name: 'chromium',
        use: {
          ...devices['Desktop Chrome'],
          viewport: DESKTOP_VIEWPORT,
        },
      },
    ],
  });
}
