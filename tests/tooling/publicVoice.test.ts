/**
 * Public voice: the repository's files never name the maintainer in the third person, never name
 * the tools used to build the repository, and never read as a pre-release countdown.
 *
 * @remarks
 * The forbidden words are assembled from fragments so this file does not match itself. The one
 * exemption is the agent-guidance pair at the repository root (`AGENTS.md` and the pointer file
 * beside it), which exists to be read by those tools.
 */

// cspell:ignore anth ropic lished lish

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { isBinaryPath, REPO_ROOT, walkRepoFiles } from './support/repoFiles.js';

const join = (...parts: readonly string[]): string => parts.join('');

const FORBIDDEN: readonly { readonly label: string; readonly pattern: RegExp }[] = [
	{ label: 'maintainer first name', pattern: new RegExp(`\\b${join('Mi', 'ke')}\\b(?! Lilli)`, 'u') },
	{ label: 'AI vendor', pattern: new RegExp(join('anth', 'ropic'), 'iu') },
	{ label: 'AI vendor', pattern: new RegExp(`\\b${join('open', 'ai')}\\b`, 'iu') },
	{ label: 'AI assistant', pattern: new RegExp(`\\b${join('cla', 'ude')}\\b`, 'iu') },
	{ label: 'AI assistant', pattern: new RegExp(join('chat', 'gpt'), 'iu') },
	{ label: 'AI assistant', pattern: new RegExp(`\\b${join('co', 'dex')}\\b`, 'iu') },
	{ label: 'AI desktop agent', pattern: new RegExp(join('co', 'work'), 'iu') },
	...[
		['not yet pub', 'lished'],
		['not (?:yet )?on (?:npm|the regis', 'try)'],
		['(?:until|before|after) the first (?:npm )?(?:release|pub', 'lish)'],
		['pre-lau', 'nch'],
	].map(([head = '', tail = '']) => ({ label: 'launch countdown', pattern: new RegExp(`${head}${tail}`, 'iu') })),
];

/** The agent-guidance files, which name the tools by design. */
const POINTER_FILE = join('CLA', 'UDE.md');
const EXEMPT: ReadonlySet<string> = new Set(['AGENTS.md', POINTER_FILE]);

const FILES = walkRepoFiles().filter((file) => !isBinaryPath(file) && !EXEMPT.has(file));

describe('public voice', () => {
	it('scans the repository, so the check below is not vacuous', () => {
		expect(FILES.length).toBeGreaterThan(50);
		expect(FILES).toContain('README.md');
		expect(FILES).not.toContain('AGENTS.md');
	});

	it('exempts exactly the root agent-guidance pair', () => {
		expect(EXEMPT.size).toBe(2);
		expect(walkRepoFiles().filter((file) => file.endsWith('AGENTS.md') || file.endsWith(POINTER_FILE)).sort()).toEqual(['AGENTS.md', POINTER_FILE]);
	});

	it('recognizes each forbidden form', () => {
		const samples = [join('Mi', 'ke'), join('Anth', 'ropic'), join('Open', 'AI'), join('Cla', 'ude'), join('Chat', 'GPT'), join('Co', 'dex'), join('Co', 'work'), join('not yet pub', 'lished')];

		for (const sample of samples) {
			expect(FORBIDDEN.some(({ pattern }) => pattern.test(sample)), sample).toBe(true);
		}
		expect(FORBIDDEN.some(({ pattern }) => pattern.test(join('Mi', 'ke Lilli')))).toBe(false);
	});

	it('never names the maintainer in the third person, the tooling used to build the repo, or a launch countdown', () => {
		const findings: string[] = [];

		for (const file of FILES) {
			const lines = readFileSync(resolve(REPO_ROOT, file), 'utf8').split('\n');

			for (const [index, line] of lines.entries()) {
				for (const { label, pattern } of FORBIDDEN) {
					if (pattern.test(line)) {
						findings.push(`${file}:${String(index + 1)} (${label}): ${line.trim().slice(0, 120)}`);
					}
				}
			}
		}
		expect(findings, findings.join('\n')).toEqual([]);
	});
});
