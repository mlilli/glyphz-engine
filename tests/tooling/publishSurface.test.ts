/**
 * Publish surface: what `pnpm publish` would ship for each package, checked before anything is
 * published. Provenance needs the repository fields; consumers need built output, never source.
 */

import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { exportTargets, manifestOf, packageDirectories, PUBLISHED_PACKAGES, readRepoFile, REPO_ROOT } from './support/repoFiles.js';

const REPOSITORY_URL = 'git+https://github.com/mlilli/glyphz-engine.git';
const ISSUES_URL = 'https://github.com/mlilli/glyphz-engine/issues';

describe.each(PUBLISHED_PACKAGES)('publish surface: %s', (name) => {
	const manifest = manifestOf(name);

	it('is named in the @glyphz scope and not private', () => {
		expect(manifest.name).toBe(`@glyphz/${name}`);
		expect(manifest.private).toBeUndefined();
	});

	it('points at the repository and its own subdirectory, because provenance depends on it', () => {
		expect(manifest.repository?.url).toBe(REPOSITORY_URL);
		expect(manifest.repository?.directory).toBe(`packages/${name}`);
		expect(manifest.bugs?.url).toBe(ISSUES_URL);
	});

	it('declares a files allow-list with built output and NOTICE.md, and no source maps', () => {
		expect(manifest.files).toEqual(['dist/**/*.js', 'dist/**/*.d.ts', 'NOTICE.md']);
	});

	it('publishes as a public scoped package', () => {
		expect(manifest.publishConfig?.access).toBe('public');
	});

	it('mirrors every exports subpath in publishConfig.exports', () => {
		expect(Object.keys(manifest.publishConfig?.exports ?? {}).sort()).toEqual(Object.keys(manifest.exports ?? {}).sort());
	});

	it('publishes built output whose source exists', () => {
		for (const value of Object.values(manifest.publishConfig?.exports ?? {})) {
			for (const target of exportTargets(value)) {
				expect(target, `${name}: published target must be under ./dist/`).toMatch(/^\.\/dist\/.+\.(?:d\.ts|js)$/u);
				const source = target.replace(/^\.\/dist\//u, './src/').replace(/(?:\.d\.ts|\.js)$/u, '.ts');

				expect(existsSync(resolve(REPO_ROOT, 'packages', name, source)), `${name}: ${target} has no source ${source}`).toBe(true);
			}
		}
	});

	it('carries the registry metadata a package page shows', () => {
		expect(manifest.license).toBe('Apache-2.0');
		expect(manifest.author).toBe('Michael Lilli');
		expect(manifest.homepage).toBe(`https://github.com/mlilli/glyphz-engine/tree/main/packages/${name}#readme`);
		expect(manifest.keywords).toContain('glyphz');
		expect(existsSync(resolve(REPO_ROOT, 'packages', name, 'README.md'))).toBe(true);
	});

	it('is side-effect free, so bundlers can drop unused modules', () => {
		expect(manifest.sideEffects).toBe(false);
	});
});

describe('publish surface: the workspace', () => {
	it('names exactly the packages that exist, so a new one is a decision rather than an accident', () => {
		expect(packageDirectories()).toEqual([...PUBLISHED_PACKAGES, 'eslint'].sort());
	});

	it('keeps the lint presets private until publishing them is decided', () => {
		expect(manifestOf('eslint').private).toBe(true);
	});

	it('keeps the workspace root private, because it has no files allow-list', () => {
		expect((JSON.parse(readRepoFile('package.json')) as { readonly private?: boolean }).private).toBe(true);
	});

	it('keeps pack output out of git', () => {
		expect(readRepoFile('.gitignore')).toMatch(/^\*\.tgz$/mu);
	});

	it('names only root license files that exist in sync-licenses.mjs', () => {
		const list = /const LICENSE_FILES = \[(?<list>[^\]]*)\]/u.exec(readRepoFile('scripts/sync-licenses.mjs'))?.groups?.['list'] ?? '';
		const named = [...list.matchAll(/'(?<file>[^']+)'/gu)].map((match) => match.groups?.['file'] ?? '');

		expect(named).toEqual(['LICENSE.md', 'NOTICE.md']);
		for (const file of named) {
			expect(existsSync(resolve(REPO_ROOT, file)), file).toBe(true);
		}
	});
});
