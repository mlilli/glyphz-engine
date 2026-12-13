/**
 * `glyphz.motion.drift`: moves the layers it is attached to at a constant velocity.
 *
 * @remarks
 * Config: `velocityX` and `velocityY`, in scene widths and heights per second (each −10 to 10,
 * default 0). The offset is kept as an integer count of millionths, advanced by a whole number of
 * millionths each tick, so it is exact on every JavaScript engine however long the scene runs.
 *
 * @packageDocumentation
 */

import { GLYPHZ_TICKS_PER_SECOND } from '@glyphz/schema';

import type { GlyphZBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { checkKeys, readNumber } from './config.js';

const MICRO_UNITS = 1_000_000;

/** The drift's checked config: velocity per tick, in millionths. */
export interface DriftConfiguration {
	readonly stepX: number;
	readonly stepY: number;
}

/** The drift's state: the offset so far, in millionths. */
export interface DriftState {
	offsetX: number;
	offsetY: number;
	readonly stepX: number;
	readonly stepY: number;
}

/** The drift behavior. */
export const GLYPHZ_DRIFT = Object.freeze<GlyphZBehavior<DriftConfiguration, DriftState>>({
	configure(config): DriftConfiguration {
		const value = checkKeys(config, ['velocityX', 'velocityY']);
		const bounds = { fallback: 0, maximum: 10, minimum: -10 };

		return {
			stepX: Math.round((readNumber(value, 'velocityX', bounds) * MICRO_UNITS) / GLYPHZ_TICKS_PER_SECOND),
			stepY: Math.round((readNumber(value, 'velocityY', bounds) * MICRO_UNITS) / GLYPHZ_TICKS_PER_SECOND),
		};
	},
	evaluate(state): { offsetX: number; offsetY: number } {
		return { offsetX: state.offsetX / MICRO_UNITS, offsetY: state.offsetY / MICRO_UNITS };
	},
	initialize(configuration): DriftState {
		return { offsetX: 0, offsetY: 0, stepX: configuration.stepX, stepY: configuration.stepY };
	},
	type: 'glyphz.motion.drift',
	update(state): void {
		state.offsetX += state.stepX;
		state.offsetY += state.stepY;
	},
	version: 1,
});
