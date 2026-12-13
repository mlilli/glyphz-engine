/**
 * `glyphz.particles.code-bits`: brief binary digits that appear, rise a little and fade.
 *
 * @remarks
 * Config: `color` (`#rrggbb`, default `#00ccff`), `count` (most digits shown at once, 1–256,
 * default 24), `perSecond` (new digits a second on average, 0–60, default 2), `lifetimeMs` (how
 * long each lasts, 200–10000, default 1500), `rise` (how far a digit drifts upward over its life, as
 * a fraction of the layer height, 0–1, default 0.05) and `size` (digit height as a fraction of the
 * layer height, 0–1, default 0.05).
 *
 * Each tick, the instance's random stream decides whether a digit starts, where, and whether it is
 * a 0 or a 1, so the pattern is the same on every run; spawning stops while the pool is full. A
 * digit fades in over its first quarter and out over its last. Its brightness and drift come from
 * whole ticks, and its position from 16-bit fractions of the layer, so it lands on the same samples
 * at any density. The two 3 × 5 digit shapes are original. Bind the layer's `opacity` to an input to
 * make the effect input-driven.
 *
 * @packageDocumentation
 */

import { toTicks } from '@glyphz/schema';

import type { GlyphZBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { checkKeys, readColor, readNumber } from './config.js';

const FIXED_POINT_SCALE = 0x1_00_00;

/** The digits, as five rows of three bits, most significant bit leftmost. */
const DIGITS: readonly (readonly number[])[] = [
	[0b111, 0b101, 0b101, 0b101, 0b111],
	[0b010, 0b110, 0b010, 0b010, 0b111],
];

/** Chance of a spawn per tick, in parts per this many. */
const SPAWN_SCALE = 6000;

/** The code bits' checked config. */
export interface CodeBitsConfiguration {
	readonly color: number;
	readonly count: number;
	/** Ticks each digit lasts. */
	readonly lifetime: number;
	readonly rise: number;
	readonly size: number;
	/** Spawn chance per tick, in parts per 6000. */
	readonly spawnChance: number;
}

/** The code bits' state. */
export interface CodeBitsState {
	/** Per digit slot: ticks since it appeared, or -1 when free. */
	readonly age: Int32Array;
	readonly configuration: CodeBitsConfiguration;
	/** Per digit slot: 0 or 1. */
	readonly digit: Uint8Array;
	/** Per digit slot: horizontal position in 1/65536ths of the layer width. */
	readonly x: Uint16Array;
	/** Per digit slot: starting vertical position in 1/65536ths of the layer height. */
	readonly y: Uint16Array;
}

/**
 * A digit's brightness at an age: up over the first quarter of its life, down over the last.
 *
 * @param age - Ticks since it appeared
 * @param lifetime - Ticks it lasts
 * @returns 0–255
 */
export function codeBitBrightness(age: number, lifetime: number): number {
	const ramp = Math.max(1, Math.floor(lifetime / 4));
	const level = Math.min(age + 1, lifetime - age, ramp);

	return Math.max(0, Math.floor((level * 255) / ramp));
}

/** The code bits behavior. */
export const GLYPHZ_CODE_BITS = Object.freeze<GlyphZBehavior<CodeBitsConfiguration, CodeBitsState>>({
	configure(config): CodeBitsConfiguration {
		const value = checkKeys(config, ['color', 'count', 'lifetimeMs', 'perSecond', 'rise', 'size']);

		return {
			color: readColor(value, 'color', '#00ccff'),
			count: readNumber(value, 'count', { fallback: 24, integer: true, maximum: 256, minimum: 1 }),
			lifetime: toTicks(readNumber(value, 'lifetimeMs', { fallback: 1500, maximum: 10_000, minimum: 200 })),
			rise: readNumber(value, 'rise', { fallback: 0.05, maximum: 1, minimum: 0 }),
			size: readNumber(value, 'size', { fallback: 0.05, maximum: 1, minimum: 0 }),
			spawnChance: Math.round(readNumber(value, 'perSecond', { fallback: 2, maximum: 60, minimum: 0 }) * 100),
		};
	},
	draw(state, target): void {
		const { color, lifetime, rise, size } = state.configuration;
		const red = color >>> 16;
		const green = (color >>> 8) & 0xff;
		const blue = color & 0xff;
		const scale = Math.max(1, Math.floor((target.height * size) / 5));

		for (let slot = 0; slot < state.age.length; slot += 1) {
			const age = state.age[slot] as number;

			if (age < 0) {
				continue;
			}
			const brightness = codeBitBrightness(age, lifetime);
			const left = Math.floor(((state.x[slot] as number) * target.width) / FIXED_POINT_SCALE);
			const lift = Math.floor((rise * target.height * age) / lifetime);
			const top = Math.floor(((state.y[slot] as number) * target.height) / FIXED_POINT_SCALE) - lift;
			const rows = DIGITS[state.digit[slot] as number] as readonly number[];

			for (let row = 0; row < 5 * scale; row += 1) {
				const y = top + row;
				const bits = rows[Math.floor(row / scale)] as number;

				for (let column = 0; column < 3 * scale; column += 1) {
					const x = left + column;
					const isLit = ((bits >> (2 - Math.floor(column / scale))) & 1) === 1;

					if (!isLit || x >= target.width || y < 0 || y >= target.height) {
						continue;
					}
					const offset = (y * target.width + x) * 4;

					if (brightness > (target.data[offset + 3] as number)) {
						target.data[offset] = red;
						target.data[offset + 1] = green;
						target.data[offset + 2] = blue;
						target.data[offset + 3] = brightness;
					}
				}
			}
		}
	},
	initialize(configuration): CodeBitsState {
		return {
			age: new Int32Array(configuration.count).fill(-1),
			configuration,
			digit: new Uint8Array(configuration.count),
			x: new Uint16Array(configuration.count),
			y: new Uint16Array(configuration.count),
		};
	},
	type: 'glyphz.particles.code-bits',
	update(state, { random }): void {
		const { lifetime, spawnChance } = state.configuration;
		let free = -1;

		for (let slot = 0; slot < state.age.length; slot += 1) {
			const age = state.age[slot] as number;

			if (age >= 0) {
				state.age[slot] = age + 1 >= lifetime ? -1 : age + 1;
			}
			if (state.age[slot] === -1 && free === -1) {
				free = slot;
			}
		}
		// Always draw the spawn roll, so the stream advances the same whether or not a slot is free.
		const isSpawning = random.nextInt(SPAWN_SCALE) < spawnChance;

		if (!isSpawning || free === -1) {
			return;
		}
		state.age[free] = 0;
		state.digit[free] = random.nextInt(2);
		state.x[free] = random.nextInt(FIXED_POINT_SCALE);
		state.y[free] = random.nextInt(FIXED_POINT_SCALE);
	},
	version: 1,
});
