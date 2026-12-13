import { describe, expect, it } from 'vitest';

import {
	defineErrorName,
	GlyphZAssetError,
	GlyphZCapabilityError,
	GlyphZError,
	GlyphZInputError,
	GlyphZManifestError,
	GlyphZRuntimeError,
	GlyphZWorkerError,
} from './index.js';

describe('GlyphZError hierarchy', () => {
	it.each([
		[new GlyphZAssetError('ASSET_LOAD_FAILED', 'm'), 'GlyphZAssetError'],
		[new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', 'm'), 'GlyphZCapabilityError'],
		[new GlyphZInputError('INVALID_INPUT', 'm'), 'GlyphZInputError'],
		[new GlyphZManifestError('INVALID_MANIFEST', 'm'), 'GlyphZManifestError'],
		[new GlyphZRuntimeError('RUNTIME_DISPOSED', 'm'), 'GlyphZRuntimeError'],
		[new GlyphZWorkerError('WORKER_PROTOCOL_MISMATCH', 'm'), 'GlyphZWorkerError'],
		[new GlyphZError('RENDER_FAILED', 'm'), 'GlyphZError'],
	])('%s keeps its name, code and prototype chain', (error, name) => {
		expect(error).toBeInstanceOf(GlyphZError);
		expect(error).toBeInstanceOf(Error);
		expect(error.name).toBe(name);
		expect(error.message).toBe('m');
		expect(Object.keys(error)).not.toContain('name');
	});

	it('carries the standard cause', () => {
		const cause = new Error('inner');

		expect(new GlyphZAssetError('ASSET_LOAD_FAILED', 'outer', { cause }).cause).toBe(cause);
	});

	it('freezes and copies manifest issues, defaulting to none', () => {
		const issues = [{ code: 'TYPE' as const, message: 'x', path: '' }];
		const error = new GlyphZManifestError('INVALID_MANIFEST', 'm', issues);

		issues.push({ code: 'TYPE', message: 'y', path: '/a' });
		expect(error.issues).toHaveLength(1);
		expect(Object.isFrozen(error.issues)).toBe(true);
		expect(new GlyphZManifestError('UNKNOWN_BEHAVIOR', 'm').issues).toEqual([]);
	});

	it('defineErrorName pins a writable, non-enumerable prototype name', () => {
		class Custom extends Error {}

		defineErrorName(Custom, 'Custom');
		const error = new Custom('m');

		expect(error.name).toBe('Custom');
		error.name = 'Renamed';
		expect(error.name).toBe('Renamed');
		expect(Object.getOwnPropertyDescriptor(Custom.prototype, 'name')?.enumerable).toBe(false);
	});
});
