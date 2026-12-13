/**
 * Validation issues: what the validator reports instead of throwing on the first problem.
 *
 * @packageDocumentation
 */

/** Why a value failed validation. */
export type GlyphZValidationIssueCode =
	| 'DUPLICATE_ID'
	| 'FORMAT'
	| 'LIMIT'
	| 'RANGE'
	| 'REQUIRED'
	| 'TYPE'
	| 'UNKNOWN_KEY'
	| 'UNKNOWN_REFERENCE'
	| 'UNKNOWN_VALUE'
	| 'UNSUPPORTED_CAPABILITY'
	| 'UNSUPPORTED_SCHEMA_VERSION';

/** One problem found in a manifest. */
export interface GlyphZValidationIssue {
	/** Why the value failed. */
	readonly code: GlyphZValidationIssueCode;
	/** Human-readable explanation. */
	readonly message: string;
	/** JSON Pointer (RFC 6901) to the offending value; `''` is the document itself. */
	readonly path: string;
}
