import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
process.env.CUBIKE_TEST_DIR ||= mkdtempSync(join(tmpdir(), 'cubikerepair-test-'));
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: './tests', testMatch: '*.spec.mjs', workers: 1, timeout: 30000,
  use: { baseURL: 'http://127.0.0.1:45422', browserName: 'chromium' },
  webServer: { command: 'node tests/server.mjs', url: 'http://127.0.0.1:45422/guides', timeout: 30000, reuseExistingServer: false },
});
