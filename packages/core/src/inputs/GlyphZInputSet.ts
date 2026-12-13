/**
 * The scene's declared inputs and their current values.
 *
 * @remarks
 * Hosts drive a scene only through scalar inputs the manifest declares. A patch is checked as a
 * whole before anything changes: one bad entry (an undeclared key in strict mode, a wrong type, a
 * non-finite or out-of-range number, a string outside its `enum`) rejects the entire patch.
 *
 * @packageDocumentation
 */

import { type GlyphZInputDeclaration, GlyphZInputError } from '@glyphz/schema';

/** A value a host can give an input. */
export type GlyphZInputValue = boolean | number | string | null;

/** Input values by name. */
export type GlyphZInputs = Readonly<Record<string, GlyphZInputValue>>;

/** Scalar input values the scene holds: declared inputs never hold `null`. */
export type GlyphZInputScalar = boolean | number | string;

/**
 * Explain why a value does not fit a declaration.
 *
 * @param declaration - The input's declaration
 * @param value - The candidate value
 * @returns A reason, or `undefined` when the value fits
 */
function describeMismatch(declaration: GlyphZInputDeclaration, value: GlyphZInputValue): string | undefined {
	switch (declaration.type) {
		case 'boolean': {
			return typeof value === 'boolean' ? undefined : 'expected a boolean';
		}
		case 'number': {
			if (typeof value !== 'number' || !Number.isFinite(value)) {
				return 'expected a finite number';
			}
			if ((declaration.minimum !== undefined && value < declaration.minimum) || (declaration.maximum !== undefined && value > declaration.maximum)) {
				return `expected a number from ${String(declaration.minimum ?? '-∞')} to ${String(declaration.maximum ?? '∞')}`;
			}

			return undefined;
		}
		case 'string': {
			if (typeof value !== 'string') {
				return 'expected a string';
			}

			return declaration.enum === undefined || declaration.enum.includes(value) ? undefined : `expected one of ${declaration.enum.join(', ')}`;
		}
	}
}

/** Declared inputs, their current values, and patch validation. */
export class GlyphZInputSet {
	private readonly _declarations: ReadonlyMap<string, GlyphZInputDeclaration>;

	private readonly _isStrict: boolean;

	private readonly _values = new Map<string, GlyphZInputScalar>();

	/**
	 * @param declarations - The manifest's `inputs` section
	 * @param isStrict - Whether a patch naming an undeclared input is rejected (`true`) or has that entry ignored
	 */
	constructor(declarations: Readonly<Record<string, GlyphZInputDeclaration>> = {}, isStrict = true) {
		this._declarations = new Map(Object.entries(declarations));
		this._isStrict = isStrict;
		for (const [name, declaration] of this._declarations) {
			this._values.set(name, declaration.default);
		}
	}

	/**
	 * The current values, as a fresh frozen record.
	 *
	 * @returns Every declared input and its value
	 */
	snapshot(): Readonly<Record<string, GlyphZInputScalar>> {
		return Object.freeze(Object.fromEntries(this._values));
	}

	/**
	 * Check a patch. Nothing is stored.
	 *
	 * @param patch - Input values by name
	 * @returns Its entries for declared inputs, in the patch's order; in non-strict mode undeclared names are dropped
	 * @throws GlyphZInputError `INVALID_INPUT` listing every problem, when any entry is invalid
	 */
	check(patch: GlyphZInputs): ReadonlyMap<string, GlyphZInputScalar> {
		const entries = new Map<string, GlyphZInputScalar>();
		const problems: string[] = [];

		for (const [name, value] of Object.entries(patch)) {
			const declaration = this._declarations.get(name);

			if (declaration === undefined) {
				if (this._isStrict) {
					problems.push(`'${name}' is not a declared input`);
				}
				continue;
			}
			const mismatch = describeMismatch(declaration, value);

			if (mismatch !== undefined) {
				problems.push(`'${name}': ${mismatch}, got ${typeof value === 'string' ? JSON.stringify(value) : String(value)}`);
				continue;
			}
			entries.set(name, value as GlyphZInputScalar);
		}
		if (problems.length > 0) {
			throw new GlyphZInputError('INVALID_INPUT', `Invalid inputs: ${problems.join('; ')}.`);
		}

		return entries;
	}

	/**
	 * Store values already checked by {@link GlyphZInputSet.check}.
	 *
	 * @param changes - Values by name
	 */
	commit(changes: ReadonlyMap<string, GlyphZInputScalar>): void {
		for (const [name, value] of changes) {
			this._values.set(name, value);
		}
	}

	/**
	 * Check a complete snapshot: every declared input absent from it returns to its default.
	 *
	 * @param snapshot - Input values by name
	 * @returns The full set of values to hold, every declared input included
	 * @throws GlyphZInputError `INVALID_INPUT` when any entry is invalid
	 */
	resolveSnapshot(snapshot: GlyphZInputs): ReadonlyMap<string, GlyphZInputScalar> {
		const checked = new GlyphZInputSet(Object.fromEntries(this._declarations), this._isStrict);

		checked.commit(checked.check(snapshot));

		return new Map(checked._values);
	}

	/**
	 * The current value of a declared input.
	 *
	 * @param name - The input's name
	 * @returns Its value, or `undefined` for an undeclared name
	 */
	valueOf(name: string): GlyphZInputScalar | undefined {
		return this._values.get(name);
	}
}
