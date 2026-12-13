/**
 * tiers.js
 * Location: packages/eslint/src/config
 *
 * The GlyphZ runtime-tier presets. Every package declares which tier it runs in by importing one:
 *
 *   - `isomorphic` — `@glyphz/schema`, `@glyphz/core`. Runs in Node, workers, the main thread and
 *     tests. No DOM, no canvas, no network, no timers, no ambient clocks, no unseeded randomness.
 *   - `workerSafe` — `@glyphz/worker`. Runs in a dedicated worker or on the main thread as a
 *     fallback. Canvas and `OffscreenCanvas` are allowed; `document`, `window`, storage, DOM events
 *     and network access are not (the host fetches and decodes assets).
 *   - `browser` — `@glyphz/browser`. The main-thread host; browser globals are available.
 *
 * The boundaries use ESLint's built-in `no-restricted-globals`, which reports only references that
 * resolve to the global scope, so a local binding that shadows a name (`const window = …`) is not
 * flagged. Each package's `tsconfig.json` `lib` setting enforces the same tier at the type level.
 */

import { base } from './base.js';
import { loBrowserGlobals, loEcmaGlobals, loWorkerGlobals } from './globals.js';

/** Globals forbidden in every non-browser tier: DOM, storage, DOM events and page APIs. */
export const DOM_GLOBALS = Object.freeze([
	'alert',
	'cancelIdleCallback',
	'CustomEvent',
	'document',
	'getComputedStyle',
	'history',
	'HTMLCanvasElement',
	'HTMLElement',
	'HTMLImageElement',
	'indexedDB',
	'KeyboardEvent',
	'localStorage',
	'matchMedia',
	'MouseEvent',
	'PointerEvent',
	'requestIdleCallback',
	'sessionStorage',
	'window',
]);

/** Globals the worker-safe runtime must not use: it never fetches or imports code at runtime. */
export const WORKER_FORBIDDEN_GLOBALS = Object.freeze([
	...DOM_GLOBALS,
	'fetch',
	'importScripts',
	'WebSocket',
	'XMLHttpRequest',
]);

/**
 * Globals forbidden in the isomorphic tier: everything above, plus canvas and image types, workers,
 * timers, ambient clocks, unseeded randomness and Node-only globals.
 */
export const ISOMORPHIC_FORBIDDEN_GLOBALS = Object.freeze([
	...WORKER_FORBIDDEN_GLOBALS,
	'__dirname',
	'__filename',
	'Buffer',
	'cancelAnimationFrame',
	'CanvasRenderingContext2D',
	'clearInterval',
	'clearTimeout',
	'createImageBitmap',
	'crypto',
	'FontFace',
	'ImageBitmap',
	'ImageData',
	'location',
	'navigator',
	'OffscreenCanvas',
	'OffscreenCanvasRenderingContext2D',
	'Path2D',
	'performance',
	'postMessage',
	'process',
	'requestAnimationFrame',
	'require',
	'self',
	'setInterval',
	'setTimeout',
	'SharedArrayBuffer',
	'SharedWorker',
	'Worker',
]);

/** Member accesses that read a clock or draw unseeded random numbers. */
export const NONDETERMINISTIC_PROPERTIES = Object.freeze([
	{ message: 'Use the seeded GlyphZ random stream; core never draws unseeded random numbers.', object: 'Math', property: 'random' },
	{ message: 'Core never reads a clock; time arrives as ticks from the host.', object: 'Date', property: 'now' },
	{ message: 'Core never reads a clock; time arrives as ticks from the host.', object: 'performance', property: 'now' },
]);

const restrictGlobals = (names, tier) => [
	'error',
	...names.map((name) => ({
		message: `'${name}' is not available in the GlyphZ ${tier} tier.`,
		name,
	})),
];

/** The isomorphic boundary rules, without the rest of the preset (exported for tests). */
export const isomorphicBoundaryRules = Object.freeze({
	'no-restricted-globals': restrictGlobals(ISOMORPHIC_FORBIDDEN_GLOBALS, 'isomorphic'),
	'no-restricted-properties': ['error', ...NONDETERMINISTIC_PROPERTIES],
	'no-restricted-syntax': [
		'error',
		{
			message: 'Core never reads a clock: `new Date()` without arguments reads the current time.',
			selector: "NewExpression[callee.name='Date'][arguments.length=0]",
		},
	],
});

/** The worker-safe boundary rules, without the rest of the preset (exported for tests). */
export const workerSafeBoundaryRules = Object.freeze({
	'no-restricted-globals': restrictGlobals(WORKER_FORBIDDEN_GLOBALS, 'worker-safe'),
});

const sourceFiles = ['src/**/*.{js,ts}'];
const testFiles = ['src/**/*.test.{js,ts}'];

export const isomorphic = [
	...base,
	{
		files: sourceFiles,
		ignores: testFiles,
		languageOptions: { globals: loEcmaGlobals },
		rules: isomorphicBoundaryRules,
	},
];

export const workerSafe = [
	...base,
	{
		files: sourceFiles,
		ignores: testFiles,
		languageOptions: { globals: loWorkerGlobals },
		rules: workerSafeBoundaryRules,
	},
];

export const browser = [
	...base,
	{
		files: sourceFiles,
		languageOptions: { globals: loBrowserGlobals },
	},
];
