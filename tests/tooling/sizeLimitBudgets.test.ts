/**
 * Size budgets: every published entry point is measured, every budget measures built output, and
 * each number is marginal (the package's own `@glyphz` dependencies are excluded).
 */

import { describe, expect, it } from 'vitest';

import { manifestOf, PUBLISHED_PACKAGES, readRepoFile } from './support/repoFiles.js';

interface Budget {
	readonly gzip?: boolean;
	readonly ignore?: readonly string[];
	readonly limit?: string;
	readonly name: string;
	readonly path: string;
}

const BUDGETS = JSON.parse(readRepoFile('.size-limit.json')) as readonly Budget[];

/** `packages/schema/dist/migrations/index.js` for `@glyphz/schema` subpath `./migrations`. */
const builtEntry = (name: string, subpath: string): string =>
	subpath === '.' ? `packages/${name}/dist/index.js` : `packages/${name}/dist/${subpath.slice(2)}/index.js`;

describe('.size-limit.json', () => {
	it('measures every published entry point', () => {
		const measured = new Set(BUDGETS.map((budget) => budget.path));
		const entries = PUBLISHED_PACKAGES.flatMap((name) => Object.keys(manifestOf(name).exports ?? {}).map((subpath) => builtEntry(name, subpath)));

		expect(entries.length).toBeGreaterThanOrEqual(PUBLISHED_PACKAGES.length);
		expect(entries.filter((entry) => !measured.has(entry))).toEqual([]);
	});

	it('gives every entry a gzipped kB limit on built output', () => {
		for (const budget of BUDGETS) {
			expect(budget.limit, budget.name).toMatch(/^\d+(?:\.\d+)? kB$/u);
			expect(budget.gzip, budget.name).toBe(true);
			expect(budget.path, budget.name).toMatch(/^packages\/[^/]+\/dist\//u);
		}
	});

	it('ignores each package\'s own @glyphz dependencies, so every number is marginal', () => {
		for (const budget of BUDGETS) {
			const directory = /^packages\/(?<name>[^/]+)\//u.exec(budget.path)?.groups?.['name'] ?? '';
			const siblings = Object.keys(manifestOf(directory).dependencies ?? {}).filter((dependency) => dependency.startsWith('@glyphz/'));

			expect([...(budget.ignore ?? [])].sort(), budget.name).toEqual(siblings.sort());
		}
	});
});
