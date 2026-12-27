/**
 * `glyphz.light.beam`: a beam of light that turns, like a lighthouse's, seen from the side.
 *
 * @remarks
 * Config: `color` (`#rrggbb`, default `#ffd27a`), `originX` and `originY` (the lamp, as fractions of
 * the layer, default 0.5 and 0.3), `length` (how far the beam reaches when it points straight to one
 * side, as a fraction of the layer width, 0.05–2, default 0.7), `spread` (half the beam's angle, in
 * degrees, 0.5–20, default 3), `glow` (the lamp's glow, as a fraction of the layer height, 0–0.5,
 * default 0.05; 0 draws none) and `periodMs` (one full turn, 1000–60000, default 8000).
 *
 * The lamp turns about an upright axis. From the side, the beam reaches out to the right, shortens as
 * it swings toward the viewer, which is when the lamp flares, then reaches out to the left, and is
 * dimmer while it points away. It starts pointing right.
 *
 * Nothing here is random, and there is no state: the angle follows from the tick, so a restored scene
 * shows the beam where it was. To switch the lamp off, bind an input to the layer's opacity.
 *
 * @packageDocumentation
 */

import { toTicks } from '@glyphz/schema';

import type { GlyphZImage } from '../pixels/GlyphZImage.js';
import type { GlyphZBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { sinCosDegrees } from '../lighting/degrees.js';
import { checkKeys, readColor, readNumber } from './config.js';

/** The beam's strength while it points away from the viewer, against 1 while it points toward them. */
const AWAY_STRENGTH = 0.55;

/** The glow's brightness at its center: at rest, and what facing the viewer adds. */
const GLOW_REST = 150;
const GLOW_FLARE = 105;

/** How much wider the glow is, at most, when the lamp faces the viewer. */
const FLARE_GROWTH = 1.5;

/** The beam's checked config. */
export interface BeamConfiguration {
	readonly color: number;
	readonly glow: number;
	readonly length: number;
	readonly originX: number;
	readonly originY: number;
	/** Ticks per full turn. */
	readonly period: number;
	/** How much the beam's half-width grows per pixel along it: the tangent of half its angle. */
	readonly slope: number;
}

/**
 * Where the beam points at a tick.
 *
 * @param tick - The tick
 * @param period - Ticks per full turn
 * @returns `across`, from −1 (left) to 1 (right), and `toward`, from −1 (away) to 1 (at the viewer)
 */
export function beamDirection(tick: number, period: number): { readonly across: number; readonly toward: number } {
	const { cos, sin } = sinCosDegrees((360 * (tick % period)) / period);

	return { across: cos, toward: sin };
}

/**
 * Draw a pixel where it is brighter than what is there.
 *
 * @param target - The layer's image
 * @param x - Column
 * @param y - Row
 * @param color - Packed color
 * @param brightness - 0–255
 */
function plot(target: GlyphZImage, x: number, y: number, color: number, brightness: number): void {
	const offset = (y * target.width + x) * 4;

	if (brightness > (target.data[offset + 3] as number)) {
		target.data[offset] = color >>> 16;
		target.data[offset + 1] = (color >>> 8) & 0xff;
		target.data[offset + 2] = color & 0xff;
		target.data[offset + 3] = brightness;
	}
}

/**
 * Draw the beam: a widening wedge, brightest at the lamp and along its middle.
 *
 * @param target - The layer's image
 * @param configuration - The checked config
 * @param across - Which side it points to and how far, −1 to 1
 * @param strength - Its brightness at the lamp, 0–1
 */
function drawWedge(target: GlyphZImage, configuration: BeamConfiguration, across: number, strength: number): void {
	const { color, length, originX, originY, slope } = configuration;
	const centerX = originX * target.width;
	const centerY = originY * target.height;
	const reach = length * target.width * Math.abs(across);

	if (reach < 1) {
		return;
	}
	const side = across < 0 ? -1 : 1;
	const widest = 1 + reach * slope;
	const top = Math.max(0, Math.floor(centerY - widest));
	const bottom = Math.min(target.height, Math.ceil(centerY + widest));
	const left = Math.max(0, Math.floor(side < 0 ? centerX - reach : centerX));
	const right = Math.min(target.width, Math.ceil(side < 0 ? centerX : centerX + reach));

	for (let y = top; y < bottom; y += 1) {
		const dy = Math.abs(y + 0.5 - centerY);

		for (let x = left; x < right; x += 1) {
			const along = (x + 0.5 - centerX) * side;
			const offCenter = dy / (1 + along * slope);

			if (along > 0 && along < reach && offCenter < 1) {
				plot(target, x, y, color, Math.floor(255 * strength * (1 - along / reach) * (1 - offCenter * offCenter)));
			}
		}
	}
}

/**
 * Draw the lamp's glow, which widens and brightens as the lamp comes to face the viewer.
 *
 * @param target - The layer's image
 * @param configuration - The checked config
 * @param toward - How much the lamp faces the viewer, −1 to 1
 */
function drawGlow(target: GlyphZImage, configuration: BeamConfiguration, toward: number): void {
	const { color, glow, originX, originY } = configuration;
	const facing = Math.max(0, toward) * Math.max(0, toward);
	// The sixth power keeps the flare to the moment the beam passes over the viewer.
	const flare = facing * facing * facing;
	const centerX = originX * target.width;
	const centerY = originY * target.height;
	const radius = glow * target.height * (1 + FLARE_GROWTH * flare);
	const top = Math.max(0, Math.floor(centerY - radius));
	const bottom = Math.min(target.height, Math.ceil(centerY + radius));
	const left = Math.max(0, Math.floor(centerX - radius));
	const right = Math.min(target.width, Math.ceil(centerX + radius));

	for (let y = top; y < bottom; y += 1) {
		const dy = y + 0.5 - centerY;

		for (let x = left; x < right; x += 1) {
			const dx = x + 0.5 - centerX;
			const closeness = 1 - Math.sqrt(dx * dx + dy * dy) / radius;

			if (closeness > 0) {
				plot(target, x, y, color, Math.floor((GLOW_REST + GLOW_FLARE * flare) * closeness * Math.sqrt(closeness)));
			}
		}
	}
}

/** The turning beam behavior. */
export const GLYPHZ_BEAM = Object.freeze<GlyphZBehavior<BeamConfiguration, BeamConfiguration>>({
	configure(config): BeamConfiguration {
		const value = checkKeys(config, ['color', 'glow', 'length', 'originX', 'originY', 'periodMs', 'spread']);
		const { cos, sin } = sinCosDegrees(readNumber(value, 'spread', { fallback: 3, maximum: 20, minimum: 0.5 }));

		return {
			color: readColor(value, 'color', '#ffd27a'),
			glow: readNumber(value, 'glow', { fallback: 0.05, maximum: 0.5, minimum: 0 }),
			length: readNumber(value, 'length', { fallback: 0.7, maximum: 2, minimum: 0.05 }),
			originX: readNumber(value, 'originX', { fallback: 0.5, maximum: 1, minimum: 0 }),
			originY: readNumber(value, 'originY', { fallback: 0.3, maximum: 1, minimum: 0 }),
			period: toTicks(readNumber(value, 'periodMs', { fallback: 8000, maximum: 60_000, minimum: 1000 })),
			slope: sin / cos,
		};
	},
	draw(configuration, target, { tick }): void {
		const { across, toward } = beamDirection(tick, configuration.period);

		drawWedge(target, configuration, across, toward < 0 ? AWAY_STRENGTH : 1);
		drawGlow(target, configuration, toward);
	},
	initialize(configuration): BeamConfiguration {
		return configuration;
	},
	type: 'glyphz.light.beam',
	version: 1,
});
