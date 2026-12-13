/**
 * The isomorphic packages load in plain Node with no DOM globals, the same environment a server,
 * a CLI or a Studio build step gives them.
 */

import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { exportTargets, manifestOf, readRepoFile, REPO_ROOT } from './support/repoFiles.js';

const ISOMORPHIC_PACKAGES = ['core', 'schema'] as const;

describe('isomorphic entries load in plain Node', () => {
	it('lints the isomorphic packages with the isomorphic preset', () => {
		for (const name of ISOMORPHIC_PACKAGES) {
			expect(readRepoFile(`packages/${name}/eslint.config.js`)).toContain("import { isomorphic } from '@glyphz/eslint/config';");
		}
	});

	it('runs without DOM globals', () => {
		for (const name of ['window', 'document', 'localStorage', 'OffscreenCanvas', 'HTMLCanvasElement']) {
			expect(name in globalThis, name).toBe(false);
		}
	});

	const entries = ISOMORPHIC_PACKAGES.flatMap((name) =>
		Object.entries(manifestOf(name).exports ?? {}).flatMap(([subpath, value]) => exportTargets(value).map((target) => [`@glyphz/${name}${subpath.slice(1)}`, resolve(REPO_ROOT, 'packages', name, target)] as const)),
	);

	it('finds every entry, so the imports below are not vacuous', () => {
		expect(entries.map(([label]) => label).sort()).toEqual([
			'@glyphz/core',
			'@glyphz/core/behaviors',
			'@glyphz/core/renderers/ansi',
			'@glyphz/core/renderers/ascii',
			'@glyphz/core/renderers/binary',
			'@glyphz/core/renderers/braille',
			'@glyphz/core/renderers/custom',
			'@glyphz/core/renderers/pixel',
			'@glyphz/core/renderers/unfiltered',
			'@glyphz/schema',
			'@glyphz/schema/migrations',
		]);
	});

	it.each(entries)('imports %s', async (_label, path) => {
		const module = (await import(pathToFileURL(path).href)) as Record<string, unknown>;

		expect(Object.keys(module).length).toBeGreaterThan(0);
	});
});
