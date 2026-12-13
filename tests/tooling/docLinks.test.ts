/**
 * Every relative Markdown link points at a file that exists. Package READMEs ship to npm, where
 * relative links break, so they may not use relative links at all.
 */

import { existsSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { readRepoFile, REPO_ROOT, walkRepoFiles } from './support/repoFiles.js';

/** Link targets in Markdown text, ignoring fenced code blocks and inline code. */
function linkTargets(markdown: string): readonly string[] {
	const prose = markdown.replace(/^(?<fence>```|~~~)[^\n]*\n[\s\S]*?^\k<fence>[ \t]*$/gmu, '').replace(/`[^`\n]*`/gu, '');

	return [...prose.matchAll(/\]\((?<target><[^>]+>|[^)\s]+)(?:\s+"[^"]*")?\)/gu)].map((match) => (match.groups?.['target'] ?? '').replace(/^<|>$/gu, ''));
}

const isRelative = (target: string): boolean => !/^(?:[a-z][a-z0-9+.-]*:|#|\/\/)/iu.test(target);

/** Relative targets in `file` that resolve to nothing. */
function deadLinks(file: string, markdown: string): readonly string[] {
	return linkTargets(markdown)
		.filter(isRelative)
		.filter((target) => !existsSync(resolve(REPO_ROOT, dirname(file), decodeURIComponent(target.split('#')[0] ?? ''))))
		.map((target) => `${file} → ${target}`);
}

const DOCUMENTS = walkRepoFiles().filter((file) => file.endsWith('.md'));

describe('markdown links', () => {
	it('reports a dead target, passes a live one, and skips code and external links', () => {
		expect(deadLinks('README.md', '[a](./missing.md) [b](./LICENSE.md#x) [c](https://example.com) `[d](./nope.md)`\n```\n[e](./nope.md)\n```\n[f](#top)')).toEqual([
			'README.md → ./missing.md',
		]);
	});

	it('reads the documents it claims to check', () => {
		expect(DOCUMENTS).toEqual(expect.arrayContaining(['README.md', 'CONTRIBUTING.md', 'packages/schema/README.md']));
	});

	it('has no dead relative links anywhere in the repository', () => {
		expect(DOCUMENTS.flatMap((file) => deadLinks(file, readRepoFile(file)))).toEqual([]);
	});

	it('uses only absolute links in package READMEs, which ship to npm', () => {
		const relative = DOCUMENTS.filter((file) => /^packages\/[^/]+\/README\.md$/u.test(file)).flatMap((file) =>
			linkTargets(readRepoFile(file))
				.filter((target) => isRelative(target))
				.map((target) => `${file} → ${target}`),
		);

		expect(relative).toEqual([]);
	});
});
