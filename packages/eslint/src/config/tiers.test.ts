/**
 * Behavior tests for the runtime-tier boundary rules. Each case lints a small snippet with ESLint's
 * `Linter` and the tier's boundary rules only, so the tests need no type information.
 */

import { Linter } from 'eslint';
import { describe, expect, it } from 'vitest';

import {
	DOM_GLOBALS,
	isomorphic,
	ISOMORPHIC_FORBIDDEN_GLOBALS,
	isomorphicBoundaryRules,
	WORKER_FORBIDDEN_GLOBALS,
	workerSafe,
	workerSafeBoundaryRules,
} from './index.js';

const linter = new Linter({ configType: 'flat' });

const lint = (code: string, rules: Linter.RulesRecord): readonly string[] =>
	linter
		.verify(code, [{ languageOptions: { ecmaVersion: 'latest', sourceType: 'module' }, rules }])
		.map((message) => message.ruleId ?? 'parse-error');

describe('isomorphic boundary', () => {
	it.each(['window.innerWidth;', 'document.title;', 'new OffscreenCanvas(1, 1);', 'setTimeout(() => {}, 1);', 'fetch("/a");', 'process.env;'])(
		'rejects %s',
		(code) => {
			expect(lint(code, isomorphicBoundaryRules)).toContain('no-restricted-globals');
		},
	);

	it.each([
		['Math.random();', 'no-restricted-properties'],
		['Date.now();', 'no-restricted-properties'],
		['new Date();', 'no-restricted-syntax'],
	])('rejects the nondeterministic call %s', (code, rule) => {
		expect(lint(code, isomorphicBoundaryRules)).toContain(rule);
	});

	it('allows pure computation, typed arrays and dates built from explicit values', () => {
		expect(lint('const cells = new Uint32Array(4); const fixed = new Date(0); Math.floor(1.5);', isomorphicBoundaryRules)).toEqual([]);
	});

	it('does not flag a local binding that shadows a forbidden global', () => {
		expect(lint('const window = { innerWidth: 1 }; window.innerWidth;', isomorphicBoundaryRules)).toEqual([]);
	});
});

describe('worker-safe boundary', () => {
	it.each(['document.body;', 'window.name;', 'localStorage.getItem("a");', 'fetch("/a");', 'importScripts("a.js");'])('rejects %s', (code) => {
		expect(lint(code, workerSafeBoundaryRules)).toContain('no-restricted-globals');
	});

	it('allows OffscreenCanvas and timers', () => {
		expect(lint('const canvas = new OffscreenCanvas(1, 1); setTimeout(() => canvas, 1);', workerSafeBoundaryRules)).toEqual([]);
	});
});

describe('forbidden lists', () => {
	it('nest: every DOM global is forbidden in the worker tier, and every worker-tier global in the isomorphic tier', () => {
		expect(WORKER_FORBIDDEN_GLOBALS).toEqual(expect.arrayContaining([...DOM_GLOBALS]));
		expect(ISOMORPHIC_FORBIDDEN_GLOBALS).toEqual(expect.arrayContaining([...WORKER_FORBIDDEN_GLOBALS]));
	});

	it('contain no duplicates', () => {
		expect(new Set(ISOMORPHIC_FORBIDDEN_GLOBALS).size).toBe(ISOMORPHIC_FORBIDDEN_GLOBALS.length);
	});
});

describe('presets', () => {
	it('end with the tier block scoped to source files and excluding tests', () => {
		for (const preset of [isomorphic, workerSafe]) {
			const tierBlock = preset.at(-1) as Linter.Config;

			expect(tierBlock.files).toEqual(['src/**/*.{js,ts}']);
			expect(tierBlock.ignores).toEqual(['src/**/*.test.{js,ts}']);
		}
	});
});
