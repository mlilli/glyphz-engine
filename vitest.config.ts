/**
 * vitest.config.ts
 * Location: repository root
 *
 * One Vitest run for the whole repository, split into projects by runtime tier:
 *
 *   - `isomorphic` — `@glyphz/schema`, `@glyphz/core` and `@glyphz/eslint` in plain Node. No DOM
 *     environment, so a stray browser global fails the test as it would fail a consumer.
 *   - `worker` — `@glyphz/worker` in Node, with fake canvases, clocks and worker scopes.
 *   - `browser` — `@glyphz/browser` in a real headless Chromium through Playwright: real module
 *     workers, `OffscreenCanvas` transfer and page signals. Locally it drives the installed Google
 *     Chrome (`channel: 'chrome'`) with a throwaway profile; CI installs Playwright's Chromium.
 *   - `integration` — `tests/integration/`, cross-package tests against the fixtures.
 *   - `tooling` — `tests/tooling/`, the repository guards.
 *
 * Coverage thresholds are 100% for every metric.
 */

import { playwright } from '@vitest/browser-playwright';
import { defineConfig } from 'vitest/config';

import { COVERAGE_EXCLUDE } from './vitest.coverage.config.js';

export default defineConfig({
	test: {
		clearMocks: true,
		coverage: {
			exclude: [...COVERAGE_EXCLUDE],
			include: ['packages/*/src/**/*.ts'],
			provider: 'v8',
			reporter: ['text', 'html', 'lcov', 'json'],
			reportOnFailure: true,
			reportsDirectory: 'coverage',
			thresholds: {
				branches: 100,
				functions: 100,
				lines: 100,
				statements: 100,
			},
		},
		passWithNoTests: true,
		projects: [
			{
				extends: true,
				test: {
					environment: 'node',
					include: ['packages/{schema,core,eslint}/src/**/*.test.ts'],
					name: 'isomorphic',
				},
			},
			{
				extends: true,
				test: {
					environment: 'node',
					include: ['packages/worker/src/**/*.test.ts'],
					name: 'worker',
				},
			},
			{
				extends: true,
				test: {
					browser: {
						enabled: true,
						headless: true,
						instances: [{ browser: 'chromium' }],
						provider: playwright({ launchOptions: process.env['CI'] === undefined ? { channel: 'chrome' } : {} }),
						screenshotFailures: false,
					},
					include: ['packages/browser/src/**/*.test.ts'],
					name: 'browser',
				},
			},
			{
				extends: true,
				test: {
					environment: 'node',
					include: ['tests/integration/**/*.test.ts'],
					name: 'integration',
				},
			},
			{
				extends: true,
				test: {
					environment: 'node',
					include: ['tests/tooling/**/*.test.ts'],
					name: 'tooling',
				},
			},
		],
	},
});
