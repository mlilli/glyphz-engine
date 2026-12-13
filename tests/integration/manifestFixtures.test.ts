/**
 * The manifest fixtures, checked against the built-in validator through the public package entry.
 */

import { GLYPHZ_SCHEMA_VERSION, parseManifest, validateManifest } from '@glyphz/schema';
import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const FIXTURES = resolve(import.meta.dirname, '../../fixtures/manifests');

const load = (folder: string, file: string): unknown => JSON.parse(readFileSync(resolve(FIXTURES, folder, file), 'utf8'));
const list = (folder: string): readonly string[] => readdirSync(resolve(FIXTURES, folder)).filter((file) => file.endsWith('.json')).sort();

/** The issue codes the validator can report, minus the one only future documents produce. */
const RULES = ['DUPLICATE_ID', 'FORMAT', 'LIMIT', 'RANGE', 'REQUIRED', 'TYPE', 'UNKNOWN_KEY', 'UNKNOWN_REFERENCE', 'UNKNOWN_VALUE', 'UNSUPPORTED_CAPABILITY'];

describe('valid fixtures', () => {
	it.each(list('valid'))('%s validates', (file) => {
		expect(validateManifest(load('valid', file))).toMatchObject({ issues: [], ok: true });
	});
});

describe('invalid fixtures', () => {
	it('cover every validation rule', () => {
		expect(list('invalid').map((file) => file.replace(/\.json$/u, '').replaceAll('-', '_').toUpperCase())).toEqual(RULES);
	});

	it.each(list('invalid'))('%s fails with exactly that issue', (file) => {
		const result = validateManifest(load('invalid', file));
		const expected = file.replace(/\.json$/u, '').replaceAll('-', '_').toUpperCase();

		expect(result.ok).toBe(false);
		expect(result.issues.map((issue) => issue.code)).toEqual([expected]);
		expect(() => parseManifest(load('invalid', file))).toThrow(expect.objectContaining({ code: 'INVALID_MANIFEST' }));
	});
});

describe('future-version fixtures', () => {
	it.each(list('future'))('%s fails with UNSUPPORTED_SCHEMA_VERSION', (file) => {
		const document = load('future', file) as { readonly schemaVersion: number };

		expect(document.schemaVersion).toBeGreaterThan(GLYPHZ_SCHEMA_VERSION);
		expect(() => parseManifest(document)).toThrow(expect.objectContaining({ code: 'UNSUPPORTED_SCHEMA_VERSION' }));
	});
});
