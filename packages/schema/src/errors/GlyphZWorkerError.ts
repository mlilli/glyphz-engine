import type { GlyphZWorkerErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** A failure starting or talking to the worker runtime. */
export class GlyphZWorkerError extends GlyphZError {
	declare readonly code: GlyphZWorkerErrorCode;

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows `code` at construction; the base accepts every code
	constructor(code: GlyphZWorkerErrorCode, message: string, options?: ErrorOptions) {
		super(code, message, options);
	}

	static {
		defineErrorName(this, 'GlyphZWorkerError');
	}
}
