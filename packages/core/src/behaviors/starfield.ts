/**
 * `glyphz.procedural.starfield`: seeded points of light that twinkle.
 *
 * @remarks
 * Config: `count` (stars, 1–4096, default 64), `color` (`#rrggbb`, default white) and `twinkle`
 * (stars re-rolled per tick, 0–64, default 1). Star positions are drawn from the instance's random
 * stream when the scene starts and kept as 16-bit fixed-point fractions, so they land on the same
 * samples at any density. Each tick, `twinkle` random stars get a new brightness.
 *
 * @packageDocumentation
 */

import type { GlyphZBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { checkKeys, readColor, readNumber } from './config.js';

const FIXED_POINT_SCALE = 0x1_00_00;

/** The starfield's checked config. */
export interface StarfieldConfiguration {
	/** Packed star color at full brightness. */
	readonly color: number;
	readonly count: number;
	readonly twinkle: number;
}

/** The starfield's state. */
export interface StarfieldState {
	/** Per star, 0–255. */
	readonly brightness: Uint8Array;
	readonly color: number;
	readonly twinkle: number;
	/** Per star, horizontal position in 1/65536ths of the layer width. */
	readonly x: Uint16Array;
	/** Per star, vertical position in 1/65536ths of the layer height. */
	readonly y: Uint16Array;
}

/** The starfield behavior. */
export const GLYPHZ_STARFIELD = Object.freeze<GlyphZBehavior<StarfieldConfiguration, StarfieldState>>({
	configure(config): StarfieldConfiguration {
		const value = checkKeys(config, ['color', 'count', 'twinkle']);

		return {
			color: readColor(value, 'color', '#ffffff'),
			count: readNumber(value, 'count', { fallback: 64, integer: true, maximum: 4096, minimum: 1 }),
			twinkle: readNumber(value, 'twinkle', { fallback: 1, integer: true, maximum: 64, minimum: 0 }),
		};
	},
	draw(state, target): void {
		const red = state.color >>> 16;
		const green = (state.color >>> 8) & 0xff;
		const blue = state.color & 0xff;

		for (let star = 0; star < state.x.length; star += 1) {
			const column = Math.floor(((state.x[star] as number) * target.width) / FIXED_POINT_SCALE);
			const row = Math.floor(((state.y[star] as number) * target.height) / FIXED_POINT_SCALE);
			const offset = (row * target.width + column) * 4;
			const brightness = state.brightness[star] as number;

			if (brightness > (target.data[offset + 3] as number)) {
				target.data[offset] = red;
				target.data[offset + 1] = green;
				target.data[offset + 2] = blue;
				target.data[offset + 3] = brightness;
			}
		}
	},
	initialize(configuration, { random }): StarfieldState {
		const state: StarfieldState = {
			brightness: new Uint8Array(configuration.count),
			color: configuration.color,
			twinkle: configuration.twinkle,
			x: new Uint16Array(configuration.count),
			y: new Uint16Array(configuration.count),
		};

		for (let star = 0; star < configuration.count; star += 1) {
			state.x[star] = random.nextInt(FIXED_POINT_SCALE);
			state.y[star] = random.nextInt(FIXED_POINT_SCALE);
			state.brightness[star] = 128 + random.nextInt(128);
		}

		return state;
	},
	type: 'glyphz.procedural.starfield',
	update(state, { random }): void {
		for (let roll = 0; roll < state.twinkle; roll += 1) {
			state.brightness[random.nextInt(state.x.length)] = 64 + random.nextInt(192);
		}
	},
	version: 1,
});
