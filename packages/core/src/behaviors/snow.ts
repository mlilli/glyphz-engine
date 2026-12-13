/**
 * `glyphz.particles.snow`: falling snow at four depths, with a light haze, scaled by an intensity.
 *
 * @remarks
 * Config: `color` (flakes, `#rrggbb`, default `#eef5f9`), `count` (most flakes, 1–2048, default
 * 300), `speed` (how far the nearest flakes fall each second, as a fraction of the layer height,
 * 0–2, default 0.12), `wind` (horizontal drift each second, as a fraction of the layer width, −1–1,
 * default 0.02), `sway` (side-to-side swing, as a fraction of the layer width, 0–0.1, default
 * 0.004), `size` (the nearest flakes' size, as a fraction of the layer height, 0–0.05, default
 * 0.006, at least one pixel), `hazeColor` (`#rrggbb`, default `#8a9aa8`), `haze` (the haze's opacity
 * at full intensity, 0–1, default 0.2), `dither` (draw flakes as soft discs whose edges break into
 * an ordered Bayer pattern, like dithered pixel art, instead of solid squares; default false) and
 * `intensityInput` (a number input from 0 to 1; values outside are clamped).
 *
 * The intensity sets how many of the flakes show, and the haze. A flake takes up a change only when
 * it starts again at the top, so snow thickens and thins by falling, not by popping in and out; the
 * haze follows over about a second. Without `intensityInput` the intensity is 1. Each flake's place,
 * depth and speed come from the instance's random stream, so the snow is the same on every run.
 * Positions are 16-bit fractions of the layer and the swing is a triangle wave, so no browser math
 * function is involved.
 *
 * @packageDocumentation
 */

import { toTicks } from '@glyphz/schema';

import type { GlyphZBehavior, GlyphZInputType } from '../registry/GlyphZBehaviorRegistry.js';

import { GLYPHZ_BAYER_4X4 } from '../dithering/bayer.js';
import { checkKeys, readBoolean, readColor, readInputName, readNumber } from './config.js';

const FIXED_POINT_SCALE = 0x1_00_00;

/** Depth levels; the farthest is 0. */
const DEPTHS = 4;

/** Ticks in one side-to-side swing. */
const SWAY_PERIOD = toTicks(4000);

/** Ticks the haze takes to follow a change in intensity, roughly. */
const HAZE_LAG = 60;

/** The snow's checked config. */
export interface SnowConfiguration {
	readonly color: number;
	readonly count: number;
	readonly dither: boolean;
	readonly haze: number;
	readonly hazeColor: number;
	readonly intensityInput: string | undefined;
	readonly size: number;
	/** Fall of the nearest flakes per tick, in 1/65536ths of the layer height. */
	readonly speed: number;
	readonly sway: number;
	/** Drift per tick, in 1/65536ths of the layer width. */
	readonly wind: number;
}

/** The snow's state. */
export interface SnowState {
	readonly configuration: SnowConfiguration;
	/** Per flake: 0 (farthest) to 3 (nearest). */
	readonly depth: Uint8Array;
	/** Per flake: fall per tick, in 1/65536ths of the layer height. */
	readonly fall: Int32Array;
	/** The haze's current strength, following the intensity. */
	haze: number;
	/** Per flake: where in its swing it starts, in ticks. */
	readonly phase: Uint16Array;
	/** Per flake: 1 when it shows. */
	readonly shown: Uint8Array;
	/** Per flake: horizontal position in 1/65536ths of the layer width. */
	readonly x: Int32Array;
	/** Per flake: vertical position in 1/65536ths of the layer height; may run above the top. */
	readonly y: Int32Array;
}

/**
 * The intensity for an input value.
 *
 * @param configuration - The checked config
 * @param value - The `intensityInput` value
 * @returns 0–1
 */
function intensityOf(configuration: SnowConfiguration, value: unknown): number {
	if (configuration.intensityInput === undefined) {
		return 1;
	}

	return typeof value === 'number' ? Math.min(Math.max(value, 0), 1) : 0;
}

/**
 * Give a flake a new depth, speed, column and swing.
 *
 * @param state - The state
 * @param slot - The flake
 * @param random - The instance's stream
 * @param random.nextInt - Draws an integer below a bound
 */
function respawn(state: SnowState, slot: number, random: { nextInt(bound: number): number }): void {
	const depth = random.nextInt(DEPTHS);
	// Far flakes fall at 45% of the nearest's speed; each flake varies by ±15%.
	const variation = 85 + random.nextInt(31);

	state.depth[slot] = depth;
	state.fall[slot] = Math.max(1, Math.round((state.configuration.speed * (45 + (55 * depth) / (DEPTHS - 1)) * variation) / 10_000));
	state.x[slot] = random.nextInt(FIXED_POINT_SCALE);
	state.phase[slot] = random.nextInt(SWAY_PERIOD);
}

/**
 * A triangle wave from −1 to 1.
 *
 * @param tick - Ticks into the swing
 * @returns The swing at that tick
 */
function triangle(tick: number): number {
	const position = (tick % SWAY_PERIOD) / SWAY_PERIOD;

	return position < 0.5 ? 4 * position - 1 : 3 - 4 * position;
}

/**
 * Whether a pixel of a dithered flake is lit: the flake is a soft disc, solid in the middle and fading
 * to nothing at its edge, and the fade is turned into on and off pixels by the Bayer pattern, which
 * is anchored to the layer so it does not travel with the flake.
 *
 * @param dx - Column within the flake's square
 * @param dy - Row within the flake's square
 * @param side - The square's side in pixels, 2 or more
 * @param x - Column in the layer
 * @param y - Row in the layer
 * @returns True to draw the pixel
 */
function isDitheredOn(dx: number, dy: number, side: number, x: number, y: number): boolean {
	const radius = side / 2;
	const distance = ((dx + 0.5 - radius) ** 2 + (dy + 0.5 - radius) ** 2) / (radius * radius);
	// A solid core, with only the outer part of the disc fading into the pattern.
	const coverage = 2 * (1 - distance);

	return coverage * 16 > (GLYPHZ_BAYER_4X4[((y & 3) << 2) | (x & 3)] as number) + 0.5;
}

/** The snow behavior. */
export const GLYPHZ_SNOW = Object.freeze<GlyphZBehavior<SnowConfiguration, SnowState>>({
	configure(config): SnowConfiguration {
		const value = checkKeys(config, ['color', 'count', 'dither', 'haze', 'hazeColor', 'intensityInput', 'size', 'speed', 'sway', 'wind']);

		return {
			color: readColor(value, 'color', '#eef5f9'),
			count: readNumber(value, 'count', { fallback: 300, integer: true, maximum: 2048, minimum: 1 }),
			dither: readBoolean(value, 'dither', false),
			haze: readNumber(value, 'haze', { fallback: 0.2, maximum: 1, minimum: 0 }),
			hazeColor: readColor(value, 'hazeColor', '#8a9aa8'),
			intensityInput: readInputName(value, 'intensityInput'),
			size: readNumber(value, 'size', { fallback: 0.006, maximum: 0.05, minimum: 0 }),
			speed: Math.round((readNumber(value, 'speed', { fallback: 0.12, maximum: 2, minimum: 0 }) * FIXED_POINT_SCALE) / 60),
			sway: readNumber(value, 'sway', { fallback: 0.004, maximum: 0.1, minimum: 0 }),
			wind: Math.round((readNumber(value, 'wind', { fallback: 0.02, maximum: 1, minimum: -1 }) * FIXED_POINT_SCALE) / 60),
		};
	},
	draw(state, target, { tick }): void {
		const { color, hazeColor, size, sway } = state.configuration;
		const hazeAlpha = Math.round(state.haze * 255);

		if (hazeAlpha > 0) {
			for (let offset = 0; offset < target.data.length; offset += 4) {
				target.data[offset] = hazeColor >>> 16;
				target.data[offset + 1] = (hazeColor >>> 8) & 0xff;
				target.data[offset + 2] = hazeColor & 0xff;
				target.data[offset + 3] = hazeAlpha;
			}
		}
		const nearest = Math.max(1, size * target.height);

		for (let slot = 0; slot < state.x.length; slot += 1) {
			const y = state.y[slot] as number;

			if (state.shown[slot] === 0 || y < 0) {
				continue;
			}
			const depth = state.depth[slot] as number;
			const side = Math.max(1, Math.round((nearest * (depth + 1)) / DEPTHS));
			const brightness = 120 + 45 * depth;
			const swing = sway * target.width * triangle(tick + (state.phase[slot] as number));
			const left = Math.floor(((state.x[slot] as number) * target.width) / FIXED_POINT_SCALE + swing);
			const top = Math.floor((y * target.height) / FIXED_POINT_SCALE);

			for (let row = top; row < top + side && row < target.height; row += 1) {
				for (let column = left; column < left + side; column += 1) {
					// Flakes that swing past an edge come back on the other side.
					const x = ((column % target.width) + target.width) % target.width;
					const offset = (row * target.width + x) * 4;

					if (state.configuration.dither && side > 1 && !isDitheredOn(column - left, row - top, side, x, row)) {
						continue;
					}
					if (brightness > (target.data[offset + 3] as number)) {
						target.data[offset] = color >>> 16;
						target.data[offset + 1] = (color >>> 8) & 0xff;
						target.data[offset + 2] = color & 0xff;
						target.data[offset + 3] = brightness;
					}
				}
			}
		}
	},
	initialize(configuration, { input, random }): SnowState {
		const { count } = configuration;
		const state: SnowState = {
			configuration,
			depth: new Uint8Array(count),
			fall: new Int32Array(count),
			haze: 0,
			phase: new Uint16Array(count),
			shown: new Uint8Array(count),
			x: new Int32Array(count),
			y: new Int32Array(count),
		};
		const intensity = intensityOf(configuration, configuration.intensityInput === undefined ? undefined : input(configuration.intensityInput));
		const shownCount = Math.round(count * intensity);

		// Start with the snow already spread through the layer, as if it had been falling.
		for (let slot = 0; slot < count; slot += 1) {
			respawn(state, slot, random);
			state.y[slot] = random.nextInt(FIXED_POINT_SCALE);
			state.shown[slot] = slot < shownCount ? 1 : 0;
		}
		state.haze = configuration.haze * intensity;

		return state;
	},
	reads(configuration): Readonly<Record<string, GlyphZInputType>> {
		return configuration.intensityInput === undefined ? {} : { [configuration.intensityInput]: 'number' };
	},
	type: 'glyphz.particles.snow',
	update(state, { input, random }): void {
		const { count, haze, intensityInput, wind } = state.configuration;
		const intensity = intensityOf(state.configuration, intensityInput === undefined ? undefined : input(intensityInput));
		const shownCount = Math.round(count * intensity);

		state.haze += (haze * intensity - state.haze) / HAZE_LAG;
		for (let slot = 0; slot < count; slot += 1) {
			const x = (state.x[slot] as number) + wind;

			state.x[slot] = ((x % FIXED_POINT_SCALE) + FIXED_POINT_SCALE) % FIXED_POINT_SCALE;
			state.y[slot] = (state.y[slot] as number) + (state.fall[slot] as number);
			if ((state.y[slot] as number) >= FIXED_POINT_SCALE) {
				// Back to the top, a little above it so flakes don't line up, with the current intensity.
				respawn(state, slot, random);
				state.y[slot] = -random.nextInt(FIXED_POINT_SCALE / 16);
				state.shown[slot] = slot < shownCount ? 1 : 0;
			}
		}
	},
	version: 1,
});
