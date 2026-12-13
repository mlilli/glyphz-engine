/**
 * Draws natively presented surfaces over a rendered frame.
 *
 * @remarks
 * A surface with `presentation: 'native'` skips the rendering strategy: its layer's rectangle is
 * mapped onto the frame's own pixels and the surface is resized to exactly that many pixels, so
 * small text stays legible at any density. Resized images are cached per layer until the size or
 * the surface content or the scene's dithering changes. A surface with a quad or screen effects is
 * drawn as a picture tube by {@link renderScreen}. Pure: it writes an `ImageData`-shaped target, so it runs anywhere.
 *
 * @packageDocumentation
 */

import { type GlyphZImage, type GlyphZOverlay, resampleImage } from '@glyphz/core';

import { renderScreen } from './renderScreen.js';

/** Resized overlay images by layer id, reused while the size and content version hold. */
export type GlyphZOverlayCache = Map<string, { readonly image: GlyphZImage; readonly key: string }>;

/**
 * Blend overlays into a frame, in order, clipped to its edges.
 *
 * @param target - The rendered frame, opaque RGBA
 * @param overlays - The scene's native surfaces this frame, normalized to the frame
 * @param cache - Resized images from earlier frames
 */
export function drawOverlays(target: GlyphZImage, overlays: readonly GlyphZOverlay[], cache: GlyphZOverlayCache): void {
	for (const overlay of overlays) {
		const left = Math.round(overlay.rect.x * target.width);
		const top = Math.round(overlay.rect.y * target.height);
		const width = Math.round(overlay.rect.width * target.width);
		const height = Math.round(overlay.rect.height * target.height);

		if (width <= 0 || height <= 0) {
			continue;
		}
		const isScreen = overlay.quad !== undefined || overlay.screen !== undefined;
		const dithering = overlay.dithering === undefined ? '' : `${overlay.dithering.algorithm}${String(overlay.dithering.intensity)}`;
		const key = `${String(width)}×${String(height)}#${String(overlay.version)}${dithering}`;
		let resized = cache.get(overlay.layerId);

		if (resized?.key !== key) {
			resized = { image: isScreen ? renderScreen(overlay, width, height) : resampleImage(overlay.image, width, height), key };
			cache.set(overlay.layerId, resized);
		}
		blendClipped(target, resized.image, left, top, overlay.opacity);
	}
}

/** Blend an image at a position by its alpha and the overlay's opacity, skipping the parts outside the target. */
function blendClipped(target: GlyphZImage, image: GlyphZImage, left: number, top: number, opacity: number): void {
	const firstColumn = Math.max(0, -left);
	const lastColumn = Math.min(image.width, target.width - left);

	for (let row = Math.max(0, -top); row < Math.min(image.height, target.height - top); row += 1) {
		for (let column = firstColumn; column < lastColumn; column += 1) {
			const from = (row * image.width + column) * 4;
			const alpha = ((image.data[from + 3] as number) / 255) * opacity;

			if (alpha === 0) {
				continue;
			}
			const to = ((top + row) * target.width + left + column) * 4;

			for (let channel = 0; channel < 3; channel += 1) {
				target.data[to + channel] = (image.data[from + channel] as number) * alpha + (target.data[to + channel] as number) * (1 - alpha);
			}
		}
	}
}
