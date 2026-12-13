/**
 * No committed secrets: no recognizable credential in any file, no credential-store file, and no
 * auth material in `.npmrc`. Publishing uses trusted publishing (OIDC), so the repository never
 * needs a token.
 */

// cspell:ignore AKIA xoxb

import { describe, expect, it } from 'vitest';

import { isBinaryPath, readRepoFile, walkRepoFiles } from './support/repoFiles.js';

const CREDENTIAL_PATTERNS: readonly { readonly label: string; readonly pattern: RegExp; readonly sample: string }[] = [
	{ label: 'PEM private key block', pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----/u, sample: ['-----BEGIN RSA ', 'PRIVATE KEY-----'].join('') },
	{ label: 'AWS access key id', pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/u, sample: ['AKIA', 'ABCDEFGHIJKLMNOP'].join('') },
	{ label: 'GitHub token', pattern: /\b(?:ghp|gho|ghs|ghu|ghr)_[A-Za-z0-9]{36}\b/u, sample: ['ghp_', 'a'.repeat(36)].join('') },
	{ label: 'GitHub fine-grained PAT', pattern: /\bgithub_pat_[A-Za-z0-9_]{22,}/u, sample: ['github_pat_', 'a'.repeat(22)].join('') },
	{ label: 'npm token', pattern: /\bnpm_[A-Za-z0-9]{36}\b/u, sample: ['npm_', 'a'.repeat(36)].join('') },
	{ label: 'API secret key', pattern: /\bsk-[A-Za-z0-9_-]{32,}/u, sample: ['sk-', 'a'.repeat(32)].join('') },
	{ label: 'Stripe live key', pattern: /\bsk_live_[A-Za-z0-9]{24,}/u, sample: ['sk_live_', 'a'.repeat(24)].join('') },
	{ label: 'Slack token', pattern: /(?:^|[^A-Za-z0-9])xox[a-z]-[A-Za-z0-9-]{10,}/u, sample: ['xoxb-', '1234567890'].join('') },
	{ label: 'Google API key', pattern: /\bAIza[0-9A-Za-z_-]{35}\b/u, sample: ['AIza', 'a'.repeat(35)].join('') },
	{ label: 'JWT', pattern: /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\./u, sample: ['eyJ', 'a'.repeat(10), '.eyJ', 'b'.repeat(10), '.c'].join('') },
];

const CREDENTIAL_FILES = /(?:^|\/)(?:\.env(?:\.[^/]*)?|\.dev\.vars|id_rsa|id_ed25519|[^/]*\.pem|[^/]*\.p12|[^/]*\.key)$/u;
const NPMRC_AUTH = /_authToken|_auth\s*=|_password\s*=|\/\/[^ ]*:always-auth/u;

const FILES = walkRepoFiles();

describe('no committed secrets', () => {
	it('reads the tree, skipping dependency and build directories', () => {
		expect(FILES.length).toBeGreaterThan(50);
		expect(FILES.filter((path) => path.split('/').includes('node_modules'))).toEqual([]);
	});

	it.each(CREDENTIAL_PATTERNS.map((entry) => [entry.label, entry] as const))('recognizes a %s', (_label, entry) => {
		expect(entry.pattern.test(entry.sample)).toBe(true);
	});

	it('contains no recognizable credential in any file', () => {
		const findings = FILES.filter((path) => !isBinaryPath(path)).flatMap((path) =>
			readRepoFile(path)
				.split('\n')
				.flatMap((line, index) => CREDENTIAL_PATTERNS.filter(({ pattern }) => pattern.test(line)).map(({ label }) => `${path}:${String(index + 1)} ${label}`)),
		);

		expect(findings).toEqual([]);
	});

	it('holds no credential-store file', () => {
		expect(FILES.filter((path) => CREDENTIAL_FILES.test(path))).toEqual([]);
	});

	it('ignores environment files in git', () => {
		expect(readRepoFile('.gitignore')).toMatch(/^\.env$/mu);
	});

	it('keeps auth material out of .npmrc', () => {
		expect(readRepoFile('.npmrc').split('\n').filter((line) => NPMRC_AUTH.test(line))).toEqual([]);
	});
});
