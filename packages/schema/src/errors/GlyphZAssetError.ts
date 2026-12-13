import type { GlyphZAssetErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** A scene resource could not be fetched or decoded. */
export class GlyphZAssetError extends GlyphZError {
	declare readonly code: GlyphZAssetErrorCode;

	// eslint-disable-next-line @typescript-eslint/no-useless-constructor -- narrows `code` at construction; the base accepts every code
	constructor(code: GlyphZAssetErrorCode, message: string, options?: ErrorOptions) {
		super(code, message, options);
	}

	static {
		defineErrorName(this, 'GlyphZAssetError');
	}
}
