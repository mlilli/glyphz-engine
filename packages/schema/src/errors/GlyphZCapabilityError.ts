import type { GlyphZCapabilityErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** A requested feature is not implemented by this build. */
export class GlyphZCapabilityError extends GlyphZError {
	declare readonly code: GlyphZCapabilityErrorCode;

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows `code` at construction; the base accepts every code
	constructor(code: GlyphZCapabilityErrorCode, message: string, options?: ErrorOptions) {
		super(code, message, options);
	}

	static {
		defineErrorName(this, 'GlyphZCapabilityError');
	}
}
