/**
 * The manifest error category. Kept apart from the base hierarchy because it carries the
 * validator's issue list.
 *
 * @packageDocumentation
 */

import type { GlyphZValidationIssue } from '../manifest/issues.js';
import type { GlyphZManifestErrorCode } from './codes.js';

import { defineErrorName, GlyphZError } from './GlyphZError.js';

/** A manifest that cannot be loaded. `issues` lists every problem the validator found. */
export class GlyphZManifestError extends GlyphZError {
	declare readonly code: GlyphZManifestErrorCode;

	/** Every validation problem found, in document order. Empty when the error has no single document cause. */
	readonly issues: readonly GlyphZValidationIssue[];

	static {
		defineErrorName(this, 'GlyphZManifestError');
	}

	/**
	 * @param code - The machine-readable failure identifier
	 * @param message - Human-readable explanation
	 * @param issues - The validation issues behind the failure
	 * @param options - Standard `Error` options
	 */
	constructor(code: GlyphZManifestErrorCode, message: string, issues: readonly GlyphZValidationIssue[] = [], options?: ErrorOptions) {
		super(code, message, options);
		this.issues = Object.freeze([...issues]);
	}
}
