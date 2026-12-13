/**
 * The error hierarchy: one base class, six category subclasses (one per file), and a stable `code` on every instance.
 *
 * @remarks
 * `instanceof GlyphZError` separates GlyphZ failures from everything else; the category subclass
 * narrows the family; `code` pins the exact case as a string that survives message rewording and
 * minification. Wrapped failures go in the standard ES2022 `cause` option.
 *
 * Each class pins its `name` with {@link defineErrorName}, because minifiers rename classes and
 * `this.constructor.name` would read as a single letter in a production bundle.
 *
 * @packageDocumentation
 */

import type { GlyphZErrorCode } from './codes.js';

/**
 * Pin an error class's `name` to a literal that survives minification.
 *
 * @remarks
 * Defined on the prototype, non-enumerable and writable, the same shape `Error.prototype.name` has.
 *
 * @param errorClass - The class whose instances should report `name`
 * @param name - The literal class name
 */
export function defineErrorName(errorClass: abstract new (...args: never[]) => Error, name: string): void {
	Object.defineProperty(errorClass.prototype, 'name', { configurable: true, value: name, writable: true });
}

/**
 * Base class of every error GlyphZ raises.
 *
 * @example
 *   try {
 *     parseManifest(untrustedDocument);
 *   } catch (error) {
 *     if (error instanceof GlyphZError) report(error.code, error.message);
 *     else throw error;
 *   }
 */
export class GlyphZError extends Error {
	/** Machine-readable failure identifier, stable across releases. */
	readonly code: GlyphZErrorCode;

	static {
		defineErrorName(this, 'GlyphZError');
	}

	/**
	 * @param code - The machine-readable failure identifier
	 * @param message - Human-readable explanation, including how to fix it
	 * @param options - Standard `Error` options; pass `{ cause }` when wrapping another failure
	 */
	constructor(code: GlyphZErrorCode, message: string, options?: ErrorOptions) {
		super(message, options);
		Object.setPrototypeOf(this, new.target.prototype);
		this.code = code;
	}
}
