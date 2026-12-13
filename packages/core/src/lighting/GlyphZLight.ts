/**
 * The environment's light at one moment, and where the hour comes from.
 *
 * @remarks
 * Light is keyed by the hour of the day. Between keyframes every value is interpolated linearly,
 * including across midnight from the last keyframe back to the first; a single keyframe means the
 * same light all day. Colors and intensities combine into one multiplier per channel, so ambient
 * light `#ffffff` at intensity 1 leaves a layer's colors unchanged.
 *
 * @packageDocumentation
 */

import { type GlyphZLightColor, type GlyphZLightKeyframe, type GlyphZTimeOfDay, toTicks } from '@glyphz/schema';

import { parseColor } from '../color/GlyphZPalette.js';
import { sinCosDegrees } from './degrees.js';
import { hourSpan } from './hourKeys.js';

/** A red, green and blue multiplier. */
export type GlyphZRgb = readonly [number, number, number];

/** The environment's light, evaluated. */
export interface GlyphZLight {
	/** Per-channel multiplier every lit layer receives. */
	readonly ambient: GlyphZRgb;
	/** Per-channel light added at the lit side of each layer. */
	readonly directional: GlyphZRgb;
	/** Unit vector toward the light, in screen coordinates (y grows downward). */
	readonly direction: { readonly x: number; readonly y: number };
	/** Factor, 0–1, for emissive light that follows the environment. */
	readonly emissive: number;
}

/** Light that changes nothing: what a scene without an `environment` has. */
export const GLYPHZ_NEUTRAL_LIGHT: GlyphZLight = Object.freeze({
	ambient: Object.freeze([1, 1, 1] as const),
	direction: Object.freeze({ x: 0, y: -1 }),
	directional: Object.freeze([0, 0, 0] as const),
	emissive: 1,
});

/**
 * Whether light leaves a lit layer's colors exactly as they are.
 *
 * @param light - The light
 * @returns `true` for white ambient light at intensity 1 and no directional light
 */
export function isNeutralLight(light: GlyphZLight): boolean {
	return light.ambient.every((channel) => channel === 1) && light.directional.every((channel) => channel === 0);
}

/** A keyframe's light as numbers, ready to interpolate. */
interface KeyframeValues {
	readonly ambient: GlyphZRgb;
	readonly angle: number;
	readonly directional: GlyphZRgb;
	readonly emissive: number;
	readonly hour: number;
}

const multiplier = (light: GlyphZLightColor): GlyphZRgb => {
	const color = parseColor(light.color);

	return [((color >>> 16) / 255) * light.intensity, (((color >>> 8) & 0xff) / 255) * light.intensity, ((color & 0xff) / 255) * light.intensity];
};

const mix = (from: number, to: number, amount: number): number => from + (to - from) * amount;

const mixRgb = (from: GlyphZRgb, to: GlyphZRgb, amount: number): GlyphZRgb => [mix(from[0], to[0], amount), mix(from[1], to[1], amount), mix(from[2], to[2], amount)];

/** Evaluates a scene's lighting keyframes at any hour. */
export class GlyphZLighting {
	private readonly _keyframes: readonly KeyframeValues[];

	/**
	 * @param keyframes - Validated keyframes, hours rising strictly; at least one
	 */
	constructor(keyframes: readonly GlyphZLightKeyframe[]) {
		this._keyframes = keyframes.map((keyframe) => ({
			ambient: multiplier(keyframe.ambient),
			angle: keyframe.directional?.angle ?? 0,
			directional: keyframe.directional === undefined ? [0, 0, 0] : multiplier(keyframe.directional),
			emissive: keyframe.emissive ?? 1,
			hour: keyframe.hour,
		}));
	}

	/**
	 * The light at an hour.
	 *
	 * @param hour - 0 up to, not including, 24
	 * @returns The interpolated light
	 */
	lightAt(hour: number): GlyphZLight {
		const { amount, next, previous } = hourSpan(this._keyframes, hour);
		const { cos, sin } = sinCosDegrees(mix(previous.angle, next.angle, amount));

		return {
			ambient: mixRgb(previous.ambient, next.ambient, amount),
			direction: { x: sin, y: -cos },
			directional: mixRgb(previous.directional, next.directional, amount),
			emissive: mix(previous.emissive, next.emissive, amount),
		};
	}
}

/**
 * The hour of the day at a tick.
 *
 * @param timeOfDay - Where the hour comes from
 * @param tick - The tick
 * @param inputValue - The value of the input that drives the hour, for `input`
 * @param isReducedMotion - Whether reduced motion is on: a cycle then holds its start hour
 * @returns 0 up to, not including, 24
 */
export function hourAt(timeOfDay: GlyphZTimeOfDay, tick: number, inputValue: unknown, isReducedMotion: boolean): number {
	switch (timeOfDay.type) {
		case 'cycle': {
			if (isReducedMotion) {
				return timeOfDay.startHour;
			}
			const dayTicks = toTicks(timeOfDay.dayLengthMs);

			return (timeOfDay.startHour + ((tick % dayTicks) / dayTicks) * 24) % 24;
		}
		case 'fixed': {
			return timeOfDay.hour;
		}
		case 'input': {
			return (inputValue as number) % 24;
		}
	}
}
