/**
 * Blending a layer under the environment's light, and adding its emissive glow.
 *
 * @remarks
 * Without normal maps, directional light is approximated per layer: a ramp across the layer's
 * rectangle that is brightest on the side facing the light and gone on the far side. A shadow mask
 * blocks it where its alpha is high. Ambient light multiplies the layer's color; directional light
 * then adds in proportion to that color, so dark surfaces stay dark. Emissive light is added after
 * blending, on top of whatever is below, as a glow would be.
 *
 * @packageDocumentation
 */

import type { GlyphZImage, GlyphZRect, GlyphZSampleBuffer } from '../pixels/GlyphZImage.js';
import type { GlyphZLight } from './GlyphZLight.js';

/** What lights one layer. */
export interface GlyphZLayerLighting {
	readonly light: GlyphZLight;
	/** Alpha blocks directional light; its size equals the rectangle's. */
	readonly shadow?: GlyphZImage;
}

/** Where a layer's color comes from: an image the size of its rectangle, or one packed color. */
export type GlyphZLitSource = GlyphZImage | number;

const clamp255 = (value: number): number => (value > 255 ? 255 : value);

/**
 * Blend a layer over the sample buffer, lit, clipped to the buffer.
 *
 * @param target - The sample buffer
 * @param rect - Where, in samples; an image source's size must equal it
 * @param source - The layer's image, straight alpha, or a packed `0xRRGGBB` color
 * @param opacity - Coverage multiplier, 0–1
 * @param lighting - The light and an optional shadow mask
 */
export function blendLit(target: GlyphZSampleBuffer, rect: GlyphZRect, source: GlyphZLitSource, opacity: number, lighting: GlyphZLayerLighting): void {
	const { light, shadow } = lighting;
	const [ambientRed, ambientGreen, ambientBlue] = light.ambient;
	const [directRed, directGreen, directBlue] = light.directional;
	const width = rect.right - rect.left;
	const height = rect.bottom - rect.top;
	const left = Math.max(rect.left, 0);
	const right = Math.min(rect.right, target.width);
	const data = target.data;
	const solid = typeof source === 'number' ? source : undefined;
	const image = typeof source === 'number' ? undefined : source.data;

	for (let row = Math.max(rect.top, 0); row < Math.min(rect.bottom, target.height); row += 1) {
		const v = (row - rect.top + 0.5) / height - 0.5;

		for (let column = left; column < right; column += 1) {
			const pixel = (row - rect.top) * width + (column - rect.left);
			let red: number;
			let green: number;
			let blue: number;
			let alpha = opacity;

			if (image === undefined) {
				const color = solid as number;

				red = color >>> 16;
				green = (color >>> 8) & 0xff;
				blue = color & 0xff;
			} else {
				red = image[pixel * 4] as number;
				green = image[pixel * 4 + 1] as number;
				blue = image[pixel * 4 + 2] as number;
				alpha *= (image[pixel * 4 + 3] as number) / 255;
			}
			if (alpha <= 0) {
				continue;
			}
			const u = (column - rect.left + 0.5) / width - 0.5;
			const ramp = Math.min(Math.max(0.5 + u * light.direction.x + v * light.direction.y, 0), 1);
			const reach = shadow === undefined ? ramp : ramp * (1 - (shadow.data[pixel * 4 + 3] as number) / 255);
			const offset = (row * target.width + column) * 3;

			red = clamp255(red * (ambientRed + directRed * reach));
			green = clamp255(green * (ambientGreen + directGreen * reach));
			blue = clamp255(blue * (ambientBlue + directBlue * reach));
			data[offset] = (data[offset] as number) + (red - (data[offset] as number)) * alpha;
			data[offset + 1] = (data[offset + 1] as number) + (green - (data[offset + 1] as number)) * alpha;
			data[offset + 2] = (data[offset + 2] as number) + (blue - (data[offset + 2] as number)) * alpha;
		}
	}
}

/**
 * Add an emissive mask's glow to the sample buffer, clipped to the buffer.
 *
 * @param target - The sample buffer
 * @param rect - Where, in samples; the mask's size must equal it
 * @param mask - Color times alpha is the light
 * @param strength - Brightness multiplier, already including opacity
 */
export function addEmissive(target: GlyphZSampleBuffer, rect: GlyphZRect, mask: GlyphZImage, strength: number): void {
	if (strength <= 0) {
		return;
	}
	const left = Math.max(rect.left, 0);
	const right = Math.min(rect.right, target.width);
	const data = target.data;

	for (let row = Math.max(rect.top, 0); row < Math.min(rect.bottom, target.height); row += 1) {
		for (let column = left; column < right; column += 1) {
			const maskOffset = ((row - rect.top) * mask.width + (column - rect.left)) * 4;
			const glow = ((mask.data[maskOffset + 3] as number) / 255) * strength;

			if (glow > 0) {
				const offset = (row * target.width + column) * 3;

				data[offset] = clamp255((data[offset] as number) + (mask.data[maskOffset] as number) * glow);
				data[offset + 1] = clamp255((data[offset + 1] as number) + (mask.data[maskOffset + 1] as number) * glow);
				data[offset + 2] = clamp255((data[offset + 2] as number) + (mask.data[maskOffset + 2] as number) * glow);
			}
		}
	}
}
