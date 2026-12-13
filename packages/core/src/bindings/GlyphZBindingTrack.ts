/**
 * One binding's value over time.
 *
 * @remarks
 * A binding maps an input to a layer property. When the input changes, the property moves from its
 * current value to the new target over the binding's transition, measured in whole ticks. A change
 * that lands mid-transition starts the new transition from the value at that tick
 * (`continue-from-current`). Easing curves are polynomials, so every value is exact arithmetic and
 * identical on every JavaScript engine.
 *
 * @packageDocumentation
 */

import { type GlyphZBinding, type GlyphZEasing, toTicks } from '@glyphz/schema';

import type { GlyphZInputScalar } from '../inputs/GlyphZInputSet.js';

/**
 * Apply an easing curve.
 *
 * @param easing - The curve
 * @param progress - Linear progress, 0–1
 * @returns Eased progress, 0–1
 */
export function ease(easing: GlyphZEasing, progress: number): number {
	switch (easing) {
		case 'ease-in': {
			return progress * progress * progress;
		}
		case 'ease-in-out': {
			if (progress < 0.5) {
				return 4 * progress * progress * progress;
			}
			const remaining = 2 - 2 * progress;

			return 1 - (remaining * remaining * remaining) / 2;
		}
		case 'ease-out': {
			const remaining = 1 - progress;

			return 1 - remaining * remaining * remaining;
		}
		case 'linear': {
			return progress;
		}
	}
}

/**
 * The target value a binding gives an input value.
 *
 * @param binding - The binding
 * @param value - The input's value
 * @returns The property value
 */
export function bindingTarget(binding: GlyphZBinding, value: GlyphZInputScalar): number {
	if (binding.mapping === undefined) {
		return value as number;
	}

	return binding.mapping[String(value)] ?? 0;
}

/** A binding's transition state. */
export class GlyphZBindingTrack {
	/** The binding this track animates. */
	readonly binding: GlyphZBinding;

	private readonly _durationTicks: number;

	private readonly _easing: GlyphZEasing;

	private _from: number;

	private _startTick = 0;

	private _to: number;

	/**
	 * @param binding - The binding
	 * @param initialValue - The input's value when the scene starts; the property starts at its target, with no transition
	 */
	constructor(binding: GlyphZBinding, initialValue: GlyphZInputScalar) {
		this.binding = binding;
		this._durationTicks = binding.transition === undefined ? 0 : toTicks(binding.transition.durationMs);
		this._easing = binding.transition?.easing ?? 'linear';
		this._from = bindingTarget(binding, initialValue);
		this._to = this._from;
	}

	/**
	 * Jump to the target for an input value, with no transition. Used for hydration and reduced motion.
	 *
	 * @param value - The input's value
	 */
	settle(value: GlyphZInputScalar): void {
		this._from = bindingTarget(this.binding, value);
		this._to = this._from;
	}

	/**
	 * Start the transition to the target for a new input value.
	 *
	 * @param value - The input's new value
	 * @param tick - The tick the change lands on
	 */
	start(value: GlyphZInputScalar, tick: number): void {
		this._from = this.valueAt(tick);
		this._to = bindingTarget(this.binding, value);
		this._startTick = tick;
	}

	/**
	 * The property value at a tick.
	 *
	 * @param tick - A tick at or after the latest change
	 * @returns The eased value
	 */
	valueAt(tick: number): number {
		const elapsed = tick - this._startTick;

		if (elapsed >= this._durationTicks) {
			return this._to;
		}
		const eased = ease(this._easing, elapsed / this._durationTicks);

		return this._from + (this._to - this._from) * eased;
	}
}
