/**
 * Small checks for behavior `config` objects.
 *
 * @packageDocumentation
 */

import type { GlyphZJsonObject } from '@glyphz/schema';

import { parseColor } from '../color/GlyphZPalette.js';

/**
 * Check that a config names only known keys.
 *
 * @param config - The instance's config
 * @param allowed - The keys the behavior reads
 * @returns The config, or an empty object when absent
 * @throws RangeError naming the first unknown key
 */
export function checkKeys(config: GlyphZJsonObject | undefined, allowed: readonly string[]): GlyphZJsonObject {
	const value = config ?? {};
	const unknown = Object.keys(value).find((key) => !allowed.includes(key));

	if (unknown !== undefined) {
		throw new RangeError(`unknown config key '${unknown}'; expected ${allowed.join(', ')}`);
	}

	return value;
}

/**
 * Read a `#rrggbb` color from a config.
 *
 * @param config - The config
 * @param key - The key
 * @param fallback - The value when the key is absent
 * @returns The packed color
 * @throws RangeError for a value that is not `#rrggbb`
 */
export function readColor(config: GlyphZJsonObject, key: string, fallback: string): number {
	const value = config[key] ?? fallback;

	if (typeof value !== 'string') {
		throw new RangeError(`'${key}' must be a '#rrggbb' color`);
	}

	return parseColor(value);
}

/**
 * Read a finite number within bounds from a config.
 *
 * @param config - The config
 * @param key - The key
 * @param bounds - Inclusive bounds, whether an integer is required, and the value when absent
 * @returns The number
 * @throws RangeError for a value that is not such a number
 */
export function readNumber(
	config: GlyphZJsonObject,
	key: string,
	bounds: { readonly fallback: number; readonly integer?: boolean; readonly maximum: number; readonly minimum: number },
): number {
	const value = config[key] ?? bounds.fallback;

	if (typeof value !== 'number' || !Number.isFinite(value) || value < bounds.minimum || value > bounds.maximum || (bounds.integer === true && !Number.isInteger(value))) {
		throw new RangeError(`'${key}' must be ${bounds.integer === true ? 'an integer' : 'a number'} from ${String(bounds.minimum)} to ${String(bounds.maximum)}`);
	}

	return value;
}

/**
 * Read one of a fixed set of strings from a config.
 *
 * @param config - The config
 * @param key - The key
 * @param options - The allowed values; the first is the value when absent
 * @returns The value
 * @throws RangeError for any other value
 */
export function readOption<Option extends string>(config: GlyphZJsonObject, key: string, options: readonly [Option, ...Option[]]): Option {
	const value = config[key] ?? options[0];

	if (!(options as readonly unknown[]).includes(value)) {
		throw new RangeError(`'${key}' must be one of ${options.join(', ')}`);
	}

	return value as Option;
}

/**
 * Read the name of an input a behavior reads, when the key is present.
 *
 * @param config - The config
 * @param key - The key
 * @returns The input name, or `undefined` when the key is absent
 * @throws RangeError for a value that is not an input name
 */
export function readInputName(config: GlyphZJsonObject, key: string): string | undefined {
	const value = config[key];

	if (value === undefined) {
		return undefined;
	}
	if (typeof value !== 'string' || !/^[a-z][A-Za-z0-9]*$/.test(value)) {
		throw new RangeError(`'${key}' must be an input name`);
	}

	return value;
}

/**
 * Read an optional boolean.
 *
 * @param config - The config object
 * @param key - The key to read
 * @param fallback - The value when the key is absent
 * @returns The boolean
 * @throws RangeError when the value is not a boolean
 */
export function readBoolean(config: GlyphZJsonObject, key: string, fallback: boolean): boolean {
	const value = config[key];

	if (value === undefined) {
		return fallback;
	}
	if (typeof value !== 'boolean') {
		throw new RangeError(`'${key}' must be true or false`);
	}

	return value;
}
