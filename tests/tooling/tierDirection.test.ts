/**
 * Tier direction: dependencies point down the runtime tiers only (schema ← core ← worker ←
 * browser). A lower tier never depends on, or imports, a higher one, and every cross-package import
 * is declared. `@glyphz/eslint` is development tooling and appears only as a dev dependency.
 */

import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { manifestOf, packageDirectories, REPO_ROOT, sourceFiles, TIER_ORDER } from './support/repoFiles.js';

const rank = (name: string): number => TIER_ORDER.indexOf(name);

/** The `@glyphz/<name>` packages a source file imports. */
function importedPackages(text: string): readonly string[] {
	return [...text.matchAll(/(?:from|import)\s*\(?\s*['"]@glyphz\/(?<name>[a-z-]+)(?:\/[^'"]*)?['"]/gu)].map((match) => match.groups?.['name'] ?? '');
}

describe('tier direction', () => {
	it('knows every runtime package, and only those', () => {
		expect([...TIER_ORDER].sort()).toEqual(packageDirectories().filter((name) => name !== 'eslint'));
	});

	it('parses static and dynamic imports, including subpaths', () => {
		expect(importedPackages("import { a } from '@glyphz/schema';\nexport * from \"@glyphz/core/x\";\nawait import('@glyphz/worker');")).toEqual(['schema', 'core', 'worker']);
	});

	it.each(TIER_ORDER)('@glyphz/%s depends only on lower tiers', (name) => {
		const manifest = manifestOf(name);
		const runtime = [...Object.keys(manifest.dependencies ?? {}), ...Object.keys(manifest.peerDependencies ?? {})].filter((dependency) => dependency.startsWith('@glyphz/'));

		for (const dependency of runtime) {
			const target = dependency.slice('@glyphz/'.length);

			expect(rank(target), `${name} → ${dependency}`).toBeGreaterThanOrEqual(0);
			expect(rank(target), `${name} → ${dependency} points up the tiers`).toBeLessThan(rank(name));
		}
		expect(Object.keys(manifest.devDependencies ?? {}).filter((dependency) => dependency.startsWith('@glyphz/') && dependency !== '@glyphz/eslint')).toEqual([]);
	});

	it.each(TIER_ORDER)('@glyphz/%s source imports only declared, lower-tier packages', (name) => {
		const declared = new Set(Object.keys(manifestOf(name).dependencies ?? {}).map((dependency) => dependency.slice('@glyphz/'.length)));
		const findings = sourceFiles(resolve(REPO_ROOT, 'packages', name, 'src')).flatMap((path) =>
			importedPackages(readFileSync(path, 'utf8'))
				.filter((target) => !declared.has(target) || rank(target) >= rank(name))
				.map((target) => `${relative(REPO_ROOT, path)} imports @glyphz/${target}`),
		);

		expect(findings).toEqual([]);
	});

	it('uses @glyphz/eslint only as a development dependency', () => {
		for (const name of packageDirectories()) {
			const manifest = manifestOf(name);

			expect(Object.keys(manifest.dependencies ?? {}), name).not.toContain('@glyphz/eslint');
			expect(Object.keys(manifest.peerDependencies ?? {}), name).not.toContain('@glyphz/eslint');
		}
	});
});
