import {
	GlyphZAssetError,
	GlyphZCapabilityError,
	type GlyphZError,
	type GlyphZErrorCode,
	GlyphZInputError,
	GlyphZManifestError,
	GlyphZRuntimeError,
	GlyphZWorkerError,
} from '@glyphz/schema';
import { describe, expect, it } from 'vitest';

import { envelope, GLYPHZ_PROTOCOL_VERSION, isHostMessage, reviveError, serializeError } from './protocol.js';

describe('envelope and isHostMessage', () => {
	it('stamps the protocol version', () => {
		expect(envelope('HELLO', {}, 3, 2)).toEqual({ generation: 2, payload: {}, protocolVersion: GLYPHZ_PROTOCOL_VERSION, requestId: 3, type: 'HELLO' });
	});

	it('accepts well-formed host messages at any version and rejects the rest', () => {
		expect(isHostMessage(envelope('SET_INPUTS', { patch: {} }, 1, 1))).toBe(true);
		expect(isHostMessage({ ...envelope('HELLO', {}, 1, 1), protocolVersion: 9 })).toBe(true);
		for (const value of [
			undefined,
			7,
			envelope('READY', {}, 1, 1),
			{ ...envelope('HELLO', {}, 1, 1), requestId: 1.5 },
			{ ...envelope('HELLO', {}, 1, 1), generation: '1' },
			{ ...envelope('HELLO', {}, 1, 1), protocolVersion: '1' },
			{ ...envelope('HELLO', {}, 1, 1), payload: 'x' },
			{ ...envelope('HELLO', {}, 1, 1), type: 5 },
		]) {
			expect(isHostMessage(value)).toBe(false);
		}
	});
});

describe('serializeError and reviveError', () => {
	it('keeps a GlyphZError code and message', () => {
		expect(serializeError(new GlyphZInputError('INVALID_INPUT', 'bad'), 'RENDER_FAILED')).toEqual({ code: 'INVALID_INPUT', message: 'bad' });
	});

	it('wraps anything else under the fallback code', () => {
		expect(serializeError(new TypeError('oops'), 'RENDER_FAILED')).toEqual({ code: 'RENDER_FAILED', message: 'oops' });
		expect(serializeError('plain', 'WORKER_INITIALIZATION_FAILED')).toEqual({ code: 'WORKER_INITIALIZATION_FAILED', message: 'plain' });
	});

	it.each<[GlyphZErrorCode, abstract new (...args: never[]) => GlyphZError]>([
		['ASSET_LOAD_FAILED', GlyphZAssetError],
		['CANVAS_TRANSFER_FAILED', GlyphZWorkerError],
		['WORKER_INITIALIZATION_FAILED', GlyphZWorkerError],
		['WORKER_PROTOCOL_MISMATCH', GlyphZWorkerError],
		['INVALID_INPUT', GlyphZInputError],
		['INVALID_MANIFEST', GlyphZManifestError],
		['UNKNOWN_BEHAVIOR', GlyphZManifestError],
		['UNSUPPORTED_SCHEMA_VERSION', GlyphZManifestError],
		['RENDER_FAILED', GlyphZRuntimeError],
		['RUNTIME_DISPOSED', GlyphZRuntimeError],
		['UNSUPPORTED_CAPABILITY', GlyphZCapabilityError],
	])('revives %s as its category class', (code, errorClass) => {
		const error = reviveError({ code, message: 'from the worker' });

		expect(error).toBeInstanceOf(errorClass);
		expect([error.code, error.message]).toEqual([code, 'from the worker']);
	});
});
