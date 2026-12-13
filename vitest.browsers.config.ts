/**
 * vitest.browsers.config.ts
 * Location: repository root
 *
 * The `@glyphz/browser` tests again, in Playwright's Firefox and WebKit builds, so the compatibility
 * table can claim all three engines from automated runs. Chromium stays in the main config, which also
 * measures coverage: V8 coverage exists only in Chromium, so this run measures none.
 *
 * Run with `pnpm test:browsers` after `pnpm exec playwright install firefox webkit`.
 */

import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	test: {
		browser: {
			enabled: true,
			headless: true,
			instances: [{ browser: 'firefox' }, { browser: 'webkit' }],
			provider: playwright(),
			screenshotFailures: false,
		},
		clearMocks: true,
		include: ['packages/browser/src/**/*.test.ts'],
		name: 'browser-engines',
	},
});
