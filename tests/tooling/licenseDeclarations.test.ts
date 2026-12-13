/**
 * License declarations: every manifest says Apache-2.0, `LICENSE.md` is the verbatim Apache-2.0
 * text, and no formatter may rewrite it.
 */

import { readdirSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

import { manifestOf, packageDirectories, readRepoFile, REPO_ROOT } from './support/repoFiles.js';

const APACHE_LANDMARKS = [
	'Apache License',
	'Version 2.0, January 2004',
	'TERMS AND CONDITIONS FOR USE, REPRODUCTION, AND DISTRIBUTION',
	'1. Definitions.',
	'4. Redistribution.',
	'6. Trademarks.',
	'7. Disclaimer of Warranty.',
	'APPENDIX: How to apply the Apache License to your work.',
] as const;

describe('license declarations', () => {
	it('finds the packages, so the rule below has subjects', () => {
		expect(packageDirectories()).toEqual(['browser', 'core', 'eslint', 'schema', 'worker']);
	});

	it('is Apache-2.0 in the root and every package manifest', () => {
		const root = JSON.parse(readRepoFile('package.json')) as { readonly license?: string };
		const offenders = packageDirectories().filter((name) => manifestOf(name).license !== 'Apache-2.0');

		expect(root.license).toBe('Apache-2.0');
		expect(offenders).toEqual([]);
	});

	it('is the license LICENSE.md actually contains', () => {
		const text = readRepoFile('LICENSE.md');

		expect(APACHE_LANDMARKS.filter((landmark) => !text.includes(landmark)), 'LICENSE.md is not the verbatim Apache-2.0 text').toEqual([]);
	});

	it('ships no other license text beside LICENSE.md', () => {
		expect(readdirSync(REPO_ROOT).filter((name) => /^LICENSE[-.]/u.test(name) && name !== 'LICENSE.md')).toEqual([]);
	});

	it('protects LICENSE.md from both formatters', () => {
		expect(readRepoFile('.prettierignore'), '.prettierignore must list LICENSE.md').toMatch(/^LICENSE\.md$/mu);
		expect(readRepoFile('.markdownlint-cli2.yaml'), '.markdownlint-cli2.yaml must ignore LICENSE.md').toContain('"LICENSE.md"');
	});
});
