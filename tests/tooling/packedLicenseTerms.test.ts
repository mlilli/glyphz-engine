/**
 * No published package names a non-permissive license. A license scanner reads a package that
 * names one as a package that carries it.
 */

import { existsSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';

import { PUBLISHED_PACKAGES, readRepoFile, REPO_ROOT, sourceFiles } from './support/repoFiles.js';

const NON_PERMISSIVE_TERMS: readonly { readonly label: string; readonly pattern: RegExp; readonly sample: string }[] = [
	{ label: 'Creative Commons NonCommercial', pattern: /\bCC[\s-]?BY[\s-]NC/iu, sample: 'licensed CC BY-NC-SA 4.0' },
	{ label: 'Creative Commons NonCommercial', pattern: /\bnon-?commercial\b/iu, sample: 'NonCommercial-ShareAlike' },
	{ label: 'GNU GPL / AGPL', pattern: /\bA?GPL(?:v\d|\b)/iu, sample: 'AGPL-3.0-only' },
	{ label: 'Server Side Public License', pattern: /\bSSPL\b|\bserver side public license\b/iu, sample: 'SSPL-1.0' },
	{ label: 'Business Source License', pattern: /\bBUSL\b|\bbusiness source license\b/iu, sample: 'BUSL-1.1' },
	{ label: 'Commons Clause', pattern: /\bcommons clause\b/iu, sample: 'with the Commons Clause' },
];

const { packageCopyOf } = (await import(pathToFileURL(resolve(REPO_ROOT, 'scripts/lib/license-copies.mjs')).href)) as {
	readonly packageCopyOf: (body: string, name: string) => string;
};

/** The text of every file a package's tarball carries: manifest, README, license copies, compiled sources. */
function packedTexts(name: string): readonly { readonly label: string; readonly text: string }[] {
	const directory = resolve(REPO_ROOT, 'packages', name);
	const own = ['package.json', 'README.md']
		.map((file) => join(directory, file))
		.filter((path) => existsSync(path))
		.map((path) => ({ label: relative(REPO_ROOT, path), text: readFileSync(path, 'utf8') }));
	const copies = ['LICENSE.md', 'NOTICE.md'].map((file) => ({ label: `packages/${name}/${file}`, text: packageCopyOf(readRepoFile(file), file) }));
	const sources = sourceFiles(join(directory, 'src')).map((path) => ({ label: relative(REPO_ROOT, path), text: readFileSync(path, 'utf8') }));

	return [...own, ...copies, ...sources];
}

const findTerms = (text: string): readonly string[] =>
	text.split('\n').flatMap((line, index) =>
		NON_PERMISSIVE_TERMS.flatMap(({ label, pattern }) => {
			const match = pattern.exec(line);

			return match === null ? [] : [`line ${String(index + 1)}: "${match[0]}" (${label})`];
		}),
	);

describe('license names in packed files', () => {
	it.each(NON_PERMISSIVE_TERMS.map((term) => [term.sample, term] as const))('a pattern matches "%s"', (_sample, term) => {
		expect(term.pattern.test(term.sample)).toBe(true);
	});

	it('does not read LGPL as GPL', () => {
		expect(findTerms('LGPL-2.1-or-later')).toEqual([]);
	});

	it.each(PUBLISHED_PACKAGES)('@glyphz/%s ships none', (name) => {
		const texts = packedTexts(name);
		const findings = texts.flatMap((file) => findTerms(file.text).map((hit) => `${file.label} ${hit}`));

		expect(texts.length).toBeGreaterThanOrEqual(5);
		expect(findings).toEqual([]);
	});
});
