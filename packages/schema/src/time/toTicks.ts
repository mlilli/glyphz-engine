/**
 * Milliseconds to simulation ticks.
 *
 * @remarks
 * Authored durations are milliseconds; the runtime only sees whole ticks at 60 per second. Rounding
 * up means a positive duration always lasts at least one tick, and 0 ms stays immediate.
 *
 * @packageDocumentation
 */

/** Simulation ticks per second. */
export const GLYPHZ_TICKS_PER_SECOND = 60;

/**
 * Convert a duration in milliseconds to whole ticks: `ceil(durationMs × 60 / 1000)`.
 *
 * @remarks
 * Exact for integer milliseconds up to `Number.MAX_SAFE_INTEGER / 60`, which is why manifests store
 * integer milliseconds.
 *
 * @param durationMs - A finite, non-negative duration
 * @returns The number of ticks
 * @throws RangeError for a negative, non-finite or too-large duration
 *
 * @example
 *   toTicks(0);    // 0
 *   toTicks(1);    // 1
 *   toTicks(1000); // 60
 */
export function toTicks(durationMs: number): number {
	if (!Number.isFinite(durationMs) || durationMs < 0) {
		throw new RangeError(`toTicks: expected a finite, non-negative duration in milliseconds, got ${String(durationMs)}.`);
	}
	const scaled = durationMs * GLYPHZ_TICKS_PER_SECOND;

	if (scaled > Number.MAX_SAFE_INTEGER) {
		throw new RangeError(`toTicks: ${String(durationMs)} ms is too long to convert exactly.`);
	}

	return Math.ceil(scaled / 1000);
}
