/**
 * CSP-safe source: the runtime packages must work under a strict Content Security Policy with no
 * `unsafe-eval`, no `blob:` worker source and same-origin scripts only. So no package source may
 * evaluate strings as code, build workers from blob or data URLs, or load scripts at run time.
 * The host supplies workers through `createWorker`, from its own same-origin module.
 */

import { readFileSync } from 'node:fs';
import { relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import { REPO_ROOT, sourceFiles, TIER_ORDER } from './support/repoFiles.js';

/** Patterns a strict CSP refuses, with why. Comments are stripped before matching. */
const FORBIDDEN: readonly (readonly [RegExp, string])[] = [
	[/\beval\s*\(/u, 'eval needs unsafe-eval'],
	[/\bnew\s+Function\s*\(/u, 'new Function needs unsafe-eval'],
	[/\bsetTimeout\s*\(\s*['"`]/u, 'string timers need unsafe-eval'],
	[/\bsetInterval\s*\(\s*['"`]/u, 'string timers need unsafe-eval'],
	[/\bcreateObjectURL\s*\(/u, 'blob URLs need a blob: worker or script source'],
	[/['"`]data:(?:text|application)\/javascript/u, 'data: scripts need a data: script source'],
	[/\bimportScripts\s*\(/u, 'importScripts loads code at run time'],
	[/\bnew\s+(?:Shared)?Worker\s*\(/u, 'workers come from the host through createWorker'],
];

/** Source text with block and line comments removed, so documentation may name the patterns. */
function stripComments(text: string): string {
	return text.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/(^|[^:'"`])\/\/.*$/gmu, '$1');
}

describe('CSP-safe source', () => {
	it('strips comments but keeps code and URLs', () => {
		expect(stripComments("/** eval(x) */ a(); // new Function()\nconst u = 'https://x';")).toBe(" a(); \nconst u = 'https://x';");
	});

	it.each(FORBIDDEN)('finds %s', (pattern) => {
		const samples = ['eval(code)', 'new Function("a")', "setTimeout('x()', 1)", 'setInterval(`x`, 1)', 'URL.createObjectURL(blob)', "'data:text/javascript,1'", 'importScripts(u)', 'new Worker(u)', 'new SharedWorker(u)'];

		expect(samples.some((sample) => pattern.test(sample))).toBe(true);
	});

	it.each(TIER_ORDER)('@glyphz/%s source avoids what a strict CSP refuses', (name) => {
		const findings = sourceFiles(resolve(REPO_ROOT, 'packages', name, 'src')).flatMap((path) => {
			const code = stripComments(readFileSync(path, 'utf8'));

			return FORBIDDEN.filter(([pattern]) => pattern.test(code)).map(([, reason]) => `${relative(REPO_ROOT, path)}: ${reason}`);
		});

		expect(findings).toEqual([]);
	});
});
