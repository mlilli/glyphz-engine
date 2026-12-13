/**
 * `glyphz.particles.signal-rings`: rings or arcs that spread from a point and fade, like a radio signal.
 *
 * @remarks
 * Config: `color` (`#rrggbb`, default `#00ccff`), `originX` and `originY` (the source, as fractions of
 * the layer, default 0.5), `radius` (how far a ring spreads, as a fraction of the layer height,
 * 0.01–1, default 0.2), `thickness` (ring width as a fraction of the layer height, 0–0.2, default
 * 0.01, at least one pixel), `shape` (`arc`, an upward fan, or `ring`, a full circle; default `arc`),
 * `periodMs` (time between rings while active, 200–10000, default 1500), `lifetimeMs` (how long each
 * ring lasts, 200–10000, default 1800), `activeInput` (a boolean input that turns the steady rings on
 * and off), `pulseInput` (a number input; each change sends a burst), `pulseRings` (rings in a burst,
 * 1–8, default 3) and `pulseSpacingMs` (time between them, 50–2000, default 250).
 *
 * Without `activeInput` the rings run steadily, unless `pulseInput` is given, which then makes the
 * rings bursts only. A scene that starts active starts with rings already spread, as if it had always
 * been on. A burst fires only for a change made through `setInputs`, so restoring a scene never
 * replays one. Nothing here is random.
 *
 * @packageDocumentation
 */

import { toTicks } from '@glyphz/schema';

import type { GlyphZBehavior, GlyphZInputType } from '../registry/GlyphZBehaviorRegistry.js';

import { checkKeys, readColor, readInputName, readNumber, readOption } from './config.js';

/** Most rings alive at once. */
const MAX_RINGS = 32;

/** The signal rings' checked config. */
export interface SignalRingsConfiguration {
	readonly activeInput: string | undefined;
	readonly color: number;
	/** Ticks each ring lasts. */
	readonly lifetime: number;
	readonly originX: number;
	readonly originY: number;
	/** Ticks between steady rings. */
	readonly period: number;
	readonly pulseInput: string | undefined;
	readonly pulseRings: number;
	/** Ticks between the rings of a burst. */
	readonly pulseSpacing: number;
	readonly radius: number;
	readonly shape: 'arc' | 'ring';
	readonly thickness: number;
}

/** The signal rings' state. */
export interface SignalRingsState {
	/** Per ring slot: ticks since it started, or -1 when free. */
	readonly age: Int32Array;
	/** Rings still to send in the current burst. */
	burstLeft: number;
	/** Ticks until the burst's next ring. */
	burstWait: number;
	readonly configuration: SignalRingsConfiguration;
	/** Whether the steady rings were on at the last tick. */
	isActive: boolean;
	/** Ticks since the last steady ring. */
	sinceLast: number;
}

/**
 * Start a ring in a free slot, or in the oldest one when none is free.
 *
 * @param state - The state
 */
function startRing(state: SignalRingsState): void {
	let chosen = 0;

	for (let slot = 0; slot < state.age.length; slot += 1) {
		const age = state.age[slot] as number;

		if (age < 0) {
			chosen = slot;
			break;
		}
		if (age > (state.age[chosen] as number)) {
			chosen = slot;
		}
	}
	state.age[chosen] = 0;
}

/**
 * Whether the steady rings are on for an input value.
 *
 * @param configuration - The checked config
 * @param value - The `activeInput` value
 * @returns `true` when on
 */
function isOn(configuration: SignalRingsConfiguration, value: unknown): boolean {
	if (configuration.activeInput !== undefined) {
		return value === true;
	}

	return configuration.pulseInput === undefined;
}

/**
 * A ring's brightness at an age: near full for most of its life, fading faster toward the end.
 *
 * @param age - Ticks since it started
 * @param lifetime - Ticks it lasts
 * @returns 0–255
 */
export function signalRingBrightness(age: number, lifetime: number): number {
	const spent = Math.min(age, lifetime);

	return Math.floor(((lifetime * lifetime - spent * spent) * 255) / (lifetime * lifetime));
}

/** The signal rings behavior. */
export const GLYPHZ_SIGNAL_RINGS = Object.freeze<GlyphZBehavior<SignalRingsConfiguration, SignalRingsState>>({
	configure(config): SignalRingsConfiguration {
		const value = checkKeys(config, [
			'activeInput',
			'color',
			'lifetimeMs',
			'originX',
			'originY',
			'periodMs',
			'pulseInput',
			'pulseRings',
			'pulseSpacingMs',
			'radius',
			'shape',
			'thickness',
		]);

		return {
			activeInput: readInputName(value, 'activeInput'),
			color: readColor(value, 'color', '#00ccff'),
			lifetime: toTicks(readNumber(value, 'lifetimeMs', { fallback: 1800, maximum: 10_000, minimum: 200 })),
			originX: readNumber(value, 'originX', { fallback: 0.5, maximum: 1, minimum: 0 }),
			originY: readNumber(value, 'originY', { fallback: 0.5, maximum: 1, minimum: 0 }),
			period: toTicks(readNumber(value, 'periodMs', { fallback: 1500, maximum: 10_000, minimum: 200 })),
			pulseInput: readInputName(value, 'pulseInput'),
			pulseRings: readNumber(value, 'pulseRings', { fallback: 3, integer: true, maximum: 8, minimum: 1 }),
			pulseSpacing: toTicks(readNumber(value, 'pulseSpacingMs', { fallback: 250, maximum: 2000, minimum: 50 })),
			radius: readNumber(value, 'radius', { fallback: 0.2, maximum: 1, minimum: 0.01 }),
			shape: readOption(value, 'shape', ['arc', 'ring']),
			thickness: readNumber(value, 'thickness', { fallback: 0.01, maximum: 0.2, minimum: 0 }),
		};
	},
	draw(state, target): void {
		const { color, lifetime, originX, originY, radius, shape, thickness } = state.configuration;
		const red = color >>> 16;
		const green = (color >>> 8) & 0xff;
		const blue = color & 0xff;
		const centerX = originX * target.width;
		const centerY = originY * target.height;
		const halfWidth = Math.max(1, thickness * target.height) / 2;

		for (const age of state.age) {
			if (age < 0) {
				continue;
			}
			const brightness = signalRingBrightness(age, lifetime);
			const ringRadius = (radius * target.height * age) / lifetime;
			const inner = Math.max(0, ringRadius - halfWidth);
			const outer = ringRadius + halfWidth;
			const top = Math.max(0, Math.floor(centerY - outer));
			const bottom = Math.min(target.height, Math.ceil(shape === 'arc' ? centerY : centerY + outer));
			const left = Math.max(0, Math.floor(centerX - outer));
			const right = Math.min(target.width, Math.ceil(centerX + outer));

			for (let y = top; y < bottom; y += 1) {
				const dy = y + 0.5 - centerY;

				for (let x = left; x < right; x += 1) {
					const dx = x + 0.5 - centerX;
					const distance = dx * dx + dy * dy;
					// The arc is the upward fan within about 63° of straight up: |dx| ≤ 2·(−dy).
					const isInShape = shape === 'ring' || (dy < 0 && Math.abs(dx) <= -2 * dy);

					if (!isInShape || distance < inner * inner || distance > outer * outer) {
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
	initialize(configuration, { input }): SignalRingsState {
		const pool = Math.min(MAX_RINGS, Math.ceil(configuration.lifetime / configuration.period) + configuration.pulseRings);
		const isActive = isOn(configuration, configuration.activeInput === undefined ? undefined : input(configuration.activeInput));
		const age = new Int32Array(pool).fill(-1);

		if (isActive) {
			// Already on: lay out the rings a steady signal would have spread by now.
			for (let ring = 0; ring * configuration.period < configuration.lifetime && ring < pool; ring += 1) {
				age[ring] = ring * configuration.period;
			}
		}

		return { age, burstLeft: 0, burstWait: 0, configuration, isActive, sinceLast: 0 };
	},
	reads(configuration): Readonly<Record<string, GlyphZInputType>> {
		const reads: Record<string, GlyphZInputType> = {};

		if (configuration.activeInput !== undefined) {
			reads[configuration.activeInput] = 'boolean';
		}
		if (configuration.pulseInput !== undefined) {
			reads[configuration.pulseInput] = 'number';
		}

		return reads;
	},
	type: 'glyphz.particles.signal-rings',
	update(state, { changed, input }): void {
		const { activeInput, lifetime, period, pulseInput, pulseRings, pulseSpacing } = state.configuration;

		for (let slot = 0; slot < state.age.length; slot += 1) {
			const age = state.age[slot] as number;

			if (age >= 0) {
				state.age[slot] = age + 1 >= lifetime ? -1 : age + 1;
			}
		}
		const isActive = isOn(state.configuration, activeInput === undefined ? undefined : input(activeInput));

		if (isActive) {
			state.sinceLast += 1;
			if (!state.isActive || state.sinceLast >= period) {
				startRing(state);
				state.sinceLast = 0;
			}
		}
		state.isActive = isActive;
		if (pulseInput !== undefined && changed(pulseInput)) {
			state.burstLeft = pulseRings;
			state.burstWait = 0;
		}
		if (state.burstLeft > 0) {
			if (state.burstWait <= 0) {
				startRing(state);
				state.burstLeft -= 1;
				state.burstWait = pulseSpacing;
			}
			state.burstWait -= 1;
		}
	},
	version: 1,
});
