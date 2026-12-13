import type { GlyphZInputErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** An input value or patch violates the scene's declared inputs. */
export class GlyphZInputError extends GlyphZError {
	declare readonly code: GlyphZInputErrorCode;

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows `code` at construction; the base accepts every code
	constructor(code: GlyphZInputErrorCode, message: string, options?: ErrorOptions) {
		super(code, message, options);
	}

	static {
		defineErrorName(this, 'GlyphZInputError');
	}
}
