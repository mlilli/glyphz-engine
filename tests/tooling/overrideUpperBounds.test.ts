/**
 * pnpm overrides stay bounded and live.
 *
 * @remarks
 * An override range resolves to the highest matching version, so an open range such as `>=1.2.3`
 * floats to the next major the day it is released. Every override must therefore carry an upper
 * bound, and must still match a package in the lockfile (a dead override hides the next real one).
 */

import { describe, expect, it } from 'vitest';

import { readRepoFile } from './support/repoFiles.js';

/** The `overrides:` entries of a pnpm-workspace.yaml, as `[selector, range]` pairs. */
function parseOverrides(workspace: string): readonly (readonly [string, string])[] {
	const block = /^overrides:[ \t]*\n(?<body>(?:[ \t]+.*\n|[ \t]*#.*\n|[ \t]*\n)*)/mu.exec(workspace)?.groups?.['body'] ?? '';

	return [...block.matchAll(/^[ \t]+(?<quote>['"]?)(?<selector>[^'"#\n]+?)\k<quote>:[ \t]*(?<q2>['"]?)(?<range>[^'"#\n]+?)\k<q2>[ \t]*(?:#.*)?$/gmu)].map(
		(match) => [match.groups?.['selector'] ?? '', match.groups?.['range'] ?? ''] as const,
	);
}

/** Whether a semver range has an upper bound: an exact version, a caret or tilde range, or an explicit `<`. */
function hasUpperBound(range: string): boolean {
	return range.split('||').every((part) => {
		const trimmed = part.trim();

		return /^\d+\.\d+\.\d+(?:-[\w.]+)?$/u.test(trimmed) || /^[~^]\d/u.test(trimmed) || /<\s*\d/u.test(trimmed);
	});
}

/** The package name an override selector targets (`a>b@1` → `b`, `@s/a@<2` → `@s/a`). */
const targetPackage = (selector: string): string => (selector.split('>').at(-1) ?? '').replace(/(?<=.)@[^@/]*$/u, '');

const OVERRIDES = parseOverrides(readRepoFile('pnpm-workspace.yaml'));
const LOCKFILE = readRepoFile('pnpm-lock.yaml');

describe('pnpm overrides', () => {
	it('parses both quoting styles and selector forms', () => {
		expect(parseOverrides("overrides:\n  # why\n  'a@<2': '^1.2.3'\n  \"@s/b>c\": '>=2.0.0 <3'\nnext: 1\n")).toEqual([
			['a@<2', '^1.2.3'],
			['@s/b>c', '>=2.0.0 <3'],
		]);
		expect(parseOverrides('packages:\n  - "packages/*"\n')).toEqual([]);
	});

	it('detects upper bounds', () => {
		expect(['1.2.3', '^1.2.3', '~1.2.3', '>=1.2.3 <2', '^1.0.0 || ^2.0.0'].filter((range) => !hasUpperBound(range))).toEqual([]);
		expect(['>=1.2.3', '*', '>1', '^1.0.0 || >=3'].filter((range) => hasUpperBound(range))).toEqual([]);
	});

	it('resolves override targets', () => {
		expect(['a', 'a@<2', '@s/a', '@s/a@<2', 'x>@s/a@1'].map(targetPackage)).toEqual(['a', 'a', '@s/a', '@s/a', '@s/a']);
	});

	it.each(OVERRIDES.map(([selector, range]) => [selector, range] as const))('%s → %s has an upper bound and matches the lockfile', (selector, range) => {
		expect(hasUpperBound(range), `${selector}: '${range}' has no upper bound`).toBe(true);
		expect(LOCKFILE, `${selector} matches nothing in pnpm-lock.yaml`).toContain(`${targetPackage(selector)}@`);
	});
});
