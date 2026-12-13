/**
 * Primitive value checks shared by the manifest validator: types, ranges, formats, keys and
 * references. Each check reports issues and returns whether the value had the expected basic type,
 * so callers can skip deeper checks.
 *
 * @packageDocumentation
 */

import type { GlyphZValidationIssue, GlyphZValidationIssueCode } from '../issues.js';

import { GLYPHZ_MANIFEST_LIMITS } from '../limits.js';
import { GLYPHZ_SCHEMA_VERSION } from '../types.js';

/** A parsed JSON object whose values are not yet checked. */
export type JsonRecord = Readonly<Record<string, unknown>>;

/** Inclusive numeric bounds; `exclusiveMinimum` rejects the lower bound itself. */
export interface NumberBounds {
	readonly exclusiveMaximum?: boolean;
	readonly exclusiveMinimum?: boolean;
	readonly integer?: boolean;
	readonly maximum?: number;
	readonly minimum?: number;
}

export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
export const INPUT_NAME_PATTERN = /^[A-Za-z][A-Za-z0-9]*$/u;
export const NAMESPACED_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*(?:\.[a-z0-9]+(?:-[a-z0-9]+)*)+$/u;
const COLOR_PATTERN = /^#[0-9a-f]{6}$/iu;
const MAX_ID_LENGTH = 64;

/** Record keys that could reach `Object.prototype` when copied. */
export const FORBIDDEN_KEYS: ReadonlySet<string> = new Set(['__proto__', 'constructor', 'prototype']);

/** Encode one JSON Pointer reference token (RFC 6901). */
export const pointerToken = (key: number | string): string => String(key).replaceAll('~', '~0').replaceAll('/', '~1');

export const isRecord = (value: unknown): value is JsonRecord => typeof value === 'object' && value !== null && !Array.isArray(value);

export const describeValue = (value: unknown): string => {
	if (value === null) {
		return 'null';
	}

	return Array.isArray(value) ? 'array' : typeof value;
};

const describeRange = (bounds: NumberBounds): string => {
	const lower = bounds.minimum === undefined ? '' : `${bounds.exclusiveMinimum === true ? '>' : '≥'} ${String(bounds.minimum)}`;
	const upper = bounds.maximum === undefined ? '' : `${bounds.exclusiveMaximum === true ? '<' : '≤'} ${String(bounds.maximum)}`;

	return ` (${[lower, upper].filter((part) => part !== '').join(', ')})`;
};

/** Collects issues while walking a document. */
export class IssueCollector {
	readonly issues: GlyphZValidationIssue[] = [];

	add(path: string, code: GlyphZValidationIssueCode, message: string): void {
		this.issues.push({ code, message, path });
	}
}

/** Base class of the manifest walker: the primitive checks. */
export abstract class ValueChecker {
	protected readonly issues: IssueCollector;

	constructor(issues: IssueCollector) {
		this.issues = issues;
	}

	protected checkArray(value: unknown, path: string, max: number): value is readonly unknown[] {
		if (!Array.isArray(value)) {
			this.issues.add(path, 'TYPE', `Expected an array, got ${describeValue(value)}.`);

			return false;
		}
		if (value.length > max) {
			this.issues.add(path, 'LIMIT', `At most ${String(max)} entries are allowed; found ${String(value.length)}.`);

			return false;
		}

		return true;
	}

	/** A keyed section such as `assets`: an object with safe, well-formed keys and bounded size. */
	protected checkBoolean(value: unknown, path: string): value is boolean {
		if (typeof value === 'boolean') {
			return true;
		}
		this.issues.add(path, 'TYPE', `Expected a boolean, got ${describeValue(value)}.`);

		return false;
	}

	protected checkColor(value: unknown, path: string): void {
		if (this.checkString(value, path) && !COLOR_PATTERN.test(value)) {
			this.issues.add(path, 'FORMAT', `'${value}' is not a #rrggbb color.`);
		}
	}

	/** A finite number within inclusive bounds; `exclusiveMinimum` rejects the lower bound itself. */
	protected checkEnum<Value extends string>(value: unknown, path: string, allowed: readonly Value[]): value is Value {
		if (typeof value === 'string' && (allowed as readonly string[]).includes(value)) {
			return true;
		}
		this.issues.add(path, 'UNKNOWN_VALUE', `Expected one of ${allowed.map((entry) => `'${entry}'`).join(', ')}.`);

		return false;
	}

	protected checkId(value: unknown, path: string): value is string {
		if (!this.checkString(value, path)) {
			return false;
		}
		if (!ID_PATTERN.test(value) || value.length > MAX_ID_LENGTH) {
			this.issues.add(path, 'FORMAT', `'${value}' must be lowercase kebab-case, at most ${String(MAX_ID_LENGTH)} characters.`);

			return false;
		}

		return true;
	}

	/** An `id` that must be unique within `seen`. */
	protected checkJsonValue(value: unknown, path: string, depth: number): void {
		if (depth > GLYPHZ_MANIFEST_LIMITS.maxJsonDepth) {
			this.issues.add(path, 'LIMIT', `Nested deeper than ${String(GLYPHZ_MANIFEST_LIMITS.maxJsonDepth)} levels.`);

			return;
		}
		if (value === null || typeof value === 'boolean') {
			return;
		}
		if (typeof value === 'number') {
			this.checkNumber(value, path);

			return;
		}
		if (typeof value === 'string') {
			if (value.length > GLYPHZ_MANIFEST_LIMITS.maxStringLength) {
				this.issues.add(path, 'LIMIT', `Longer than ${String(GLYPHZ_MANIFEST_LIMITS.maxStringLength)} characters.`);
			}

			return;
		}
		if (Array.isArray(value)) {
			value.forEach((entry: unknown, index) => {
				this.checkJsonValue(entry, `${path}/${String(index)}`, depth + 1);
			});

			return;
		}
		if (isRecord(value)) {
			for (const [key, entry] of Object.entries(value)) {
				if (FORBIDDEN_KEYS.has(key)) {
					this.issues.add(`${path}/${pointerToken(key)}`, 'FORMAT', `'${key}' is not a valid key here.`);
				} else {
					this.checkJsonValue(entry, `${path}/${pointerToken(key)}`, depth + 1);
				}
			}

			return;
		}
		this.issues.add(path, 'TYPE', `Expected a JSON value, got ${describeValue(value)}.`);
	}

	protected checkKeyedSection(value: unknown, path: string, max: number, keyPattern: RegExp): value is JsonRecord {
		if (!this.checkRecord(value, path)) {
			return false;
		}
		const keys = Object.keys(value);

		if (keys.length > max) {
			this.issues.add(path, 'LIMIT', `At most ${String(max)} entries are allowed; found ${String(keys.length)}.`);

			return false;
		}
		let isValid = true;

		for (const key of keys) {
			if (FORBIDDEN_KEYS.has(key) || !keyPattern.test(key) || key.length > MAX_ID_LENGTH) {
				this.issues.add(`${path}/${pointerToken(key)}`, 'FORMAT', `'${key}' is not a valid key here.`);
				isValid = false;
			}
		}

		return isValid;
	}

	protected checkKeys(
		value: JsonRecord,
		path: string,
		keys: { readonly optional?: readonly string[]; readonly required: readonly string[]; readonly reserved?: readonly string[] },
	): void {
		const known = new Set([...keys.required, ...(keys.optional ?? [])]);
		const reserved = new Set(keys.reserved ?? []);

		for (const key of keys.required) {
			if (!Object.hasOwn(value, key)) {
				this.issues.add(`${path}/${pointerToken(key)}`, 'REQUIRED', `'${key}' is required.`);
			}
		}
		for (const key of Object.keys(value)) {
			if (reserved.has(key)) {
				this.issues.add(
					`${path}/${pointerToken(key)}`,
					'UNSUPPORTED_CAPABILITY',
					`'${key}' is not supported by schema version ${String(GLYPHZ_SCHEMA_VERSION)}.`,
				);
			} else if (!known.has(key)) {
				this.issues.add(`${path}/${pointerToken(key)}`, 'UNKNOWN_KEY', `Unknown key '${key}'.`);
			}
		}
	}

	protected checkNumber(
		value: unknown,
		path: string,
		bounds: NumberBounds = {},
	): value is number {
		if (typeof value !== 'number' || !Number.isFinite(value)) {
			this.issues.add(path, 'TYPE', `Expected a finite number, got ${describeValue(value)}.`);

			return false;
		}
		if (bounds.integer === true && !Number.isInteger(value)) {
			this.issues.add(path, 'TYPE', `Expected an integer, got ${String(value)}.`);

			return false;
		}
		const { maximum, minimum } = bounds;
		const isBelowMinimum = minimum !== undefined && (bounds.exclusiveMinimum === true ? value <= minimum : value < minimum);

		const isAboveMaximum = maximum !== undefined && (bounds.exclusiveMaximum === true ? value >= maximum : value > maximum);

		if (isBelowMinimum || isAboveMaximum) {
			this.issues.add(path, 'RANGE', `${String(value)} is outside the allowed range${describeRange(bounds)}.`);

			return false;
		}

		return true;
	}

	protected checkOptionalString(value: unknown, path: string): void {
		if (value !== undefined) {
			this.checkString(value, path);
		}
	}

	protected checkRecord(value: unknown, path: string): value is JsonRecord {
		if (isRecord(value)) {
			return true;
		}
		this.issues.add(path, 'TYPE', `Expected an object, got ${describeValue(value)}.`);

		return false;
	}

	protected checkReference(value: unknown, path: string, declared: ReadonlySet<string>, section: string): void {
		if (this.checkString(value, path) && !declared.has(value)) {
			this.issues.add(path, 'UNKNOWN_REFERENCE', `'${value}' is not declared in '${section}'.`);
		}
	}

	protected checkString(value: unknown, path: string): value is string {
		if (typeof value !== 'string') {
			this.issues.add(path, 'TYPE', `Expected a string, got ${describeValue(value)}.`);

			return false;
		}
		if (value.length === 0) {
			this.issues.add(path, 'FORMAT', 'Must not be empty.');

			return false;
		}
		if (value.length > GLYPHZ_MANIFEST_LIMITS.maxStringLength) {
			this.issues.add(path, 'LIMIT', `Longer than ${String(GLYPHZ_MANIFEST_LIMITS.maxStringLength)} characters.`);

			return false;
		}

		return true;
	}

	protected checkUniqueId(value: unknown, path: string, seen: Set<string>): void {
		if (!this.checkId(value, path)) {
			return;
		}
		if (seen.has(value)) {
			this.issues.add(path, 'DUPLICATE_ID', `'${value}' is already used.`);

			return;
		}
		seen.add(value);
	}

	// ── Sections ───────────────────────────────────────────────────────────────
}
