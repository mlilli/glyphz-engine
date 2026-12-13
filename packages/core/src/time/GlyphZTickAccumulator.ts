/**
 * Turns elapsed real time into whole simulation ticks.
 *
 * @remarks
 * Core never reads a clock. The runtime that does (the worker, or the main thread as a fallback)
 * passes each frame's elapsed milliseconds here and runs the ticks it gets back. The remainder
 * carries to the next frame, so the long-run rate is exact. After a stall, at most
 * `maxCatchUpTicks` run and the rest of the backlog is dropped: that time never happens in the
 * scene, which keeps the state consistent instead of fast-forwarding through it.
 *
 * Which tick an input lands on depends on this schedule; what the scene does at a given tick never
 * does. Replays and tests drive ticks directly and skip this class.
 *
 * @packageDocumentation
 */

import { GLYPHZ_TICKS_PER_SECOND } from '@glyphz/schema';

/** Ticks run at most per frame by default: a quarter of a second. */
export const GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS = 15;

/** Settings for a {@link GlyphZTickAccumulator}. */
export interface GlyphZTickAccumulatorOptions {
	/** Most ticks returned by one call. Default {@link GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS}. */
	readonly maxCatchUpTicks?: number;
	/** Scene time per real time; 0.8 runs the scene at 80% speed. Default 1. */
	readonly speed?: number;
}

/** Accumulates elapsed milliseconds and hands out whole ticks. */
export class GlyphZTickAccumulator {
	private readonly _maxCatchUpTicks: number;

	private _pendingTicks = 0;

	private readonly _ticksPerMillisecond: number;

	/**
	 * @param options - Speed and catch-up bound
	 * @throws RangeError for a non-positive or non-finite speed, or a catch-up bound that is not a positive integer
	 */
	constructor(options: GlyphZTickAccumulatorOptions = {}) {
		const { maxCatchUpTicks = GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS, speed = 1 } = options;

		if (!Number.isFinite(speed) || speed <= 0) {
			throw new RangeError(`GlyphZTickAccumulator: speed must be a positive number, got ${String(speed)}.`);
		}
		if (!Number.isInteger(maxCatchUpTicks) || maxCatchUpTicks < 1) {
			throw new RangeError(`GlyphZTickAccumulator: maxCatchUpTicks must be a positive integer, got ${String(maxCatchUpTicks)}.`);
		}
		this._maxCatchUpTicks = maxCatchUpTicks;
		this._ticksPerMillisecond = (GLYPHZ_TICKS_PER_SECOND * speed) / 1000;
	}

	/**
	 * Add elapsed time and take the whole ticks now due.
	 *
	 * @param elapsedMs - Real time since the previous call, finite and non-negative
	 * @returns The number of ticks to run now, at most the catch-up bound
	 * @throws RangeError for a negative or non-finite duration
	 */
	accumulate(elapsedMs: number): number {
		if (!Number.isFinite(elapsedMs) || elapsedMs < 0) {
			throw new RangeError(`GlyphZTickAccumulator: elapsed time must be a finite, non-negative number of milliseconds, got ${String(elapsedMs)}.`);
		}
		this._pendingTicks += elapsedMs * this._ticksPerMillisecond;
		const due = Math.floor(this._pendingTicks);

		if (due > this._maxCatchUpTicks) {
			this._pendingTicks = 0;

			return this._maxCatchUpTicks;
		}
		this._pendingTicks -= due;

		return due;
	}

	/** Drop any partial tick, for example when the scene resumes after being hidden. */
	reset(): void {
		this._pendingTicks = 0;
	}
}
