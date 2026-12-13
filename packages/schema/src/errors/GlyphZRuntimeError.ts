import type { GlyphZRuntimeErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** A failure while running, or a call on a disposed runtime. */
export class GlyphZRuntimeError extends GlyphZError {
	declare readonly code: GlyphZRuntimeErrorCode;

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows `code` at construction; the base accepts every code
	constructor(code: GlyphZRuntimeErrorCode, message: string, options?: ErrorOptions) {
		super(code, message, options);
	}

	static {
		defineErrorName(this, 'GlyphZRuntimeError');
	}
}
