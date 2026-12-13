/**
 * Values keyed by the hour of the day, interpolated across midnight.
 *
 * @remarks
 * Lighting keyframes and a layer's opacity by hour share one rule: between two entries a value
 * moves linearly, and from the last entry it continues across midnight to the first. A single
 * entry holds all day.
 *
 * @packageDocumentation
 */

import type { GlyphZHourOpacity } from '@glyphz/schema';

/** The two entries around an hour, and how far the hour is from the first toward the second. */
export interface GlyphZHourSpan<T> {
	/** 0 at `previous`, approaching 1 at `next`. */
	readonly amount: number;
	readonly next: T;
	readonly previous: T;
}

/**
 * Find the entries around an hour.
 *
 * @param keys - Entries whose hours rise strictly, 0 up to 24; at least one
 * @param hour - 0 up to, not including, 24
 * @returns The span the hour falls in
 */
export function hourSpan<T extends { readonly hour: number }>(keys: readonly T[], hour: number): GlyphZHourSpan<T> {
	const found = keys.findIndex((key) => key.hour > hour);
	// Before the first entry or after the last, the span crosses midnight.
	const nextIndex = found === -1 ? 0 : found;
	const next = keys[nextIndex] as T;
	const previous = keys[(nextIndex + keys.length - 1) % keys.length] as T;
	const span = (next.hour - previous.hour + 24) % 24 || 24;

	return { amount: ((hour - previous.hour + 24) % 24) / span, next, previous };
}

/**
 * A layer's opacity at an hour.
 *
 * @param keys - The layer's `opacityByHour`, validated
 * @param hour - 0 up to, not including, 24
 * @returns 0–1
 */
export function opacityAtHour(keys: readonly GlyphZHourOpacity[], hour: number): number {
	const { amount, next, previous } = hourSpan(keys, hour);

	return previous.opacity + (next.opacity - previous.opacity) * amount;
}
