/**
 * Test helpers for the rendering strategies: filled sample buffers and settings.
 *
 * @packageDocumentation
 */

import type { GlyphZStrategySettings } from '../src/renderers/GlyphZRenderingStrategy.js';

import { GlyphZPalette } from '../src/color/GlyphZPalette.js';
import { GlyphZSampleBuffer } from '../src/pixels/GlyphZImage.js';

/** Black, gray, white, red. */
export const TEST_PALETTE = new GlyphZPalette(['#000000', '#808080', '#ffffff', '#ff0000']);

/**
 * Settings for a strategy under test.
 *
 * @param mapping - The mapping
 * @param intensity - Bayer dithering intensity; 0 for none
 * @returns The settings
 */
export function testSettings(mapping: string, intensity = 0): GlyphZStrategySettings {
	return { dithering: { algorithm: intensity === 0 ? 'none' : 'bayer', intensity }, mapping, palette: TEST_PALETTE };
}

/**
 * A sample buffer whose every sample comes from `color(x, y)`.
 *
 * @param width - Samples across
 * @param height - Samples down
 * @param color - Packed `0xRRGGBB` per sample
 * @returns The buffer
 */
export function samples(width: number, height: number, color: (x: number, y: number) => number): GlyphZSampleBuffer {
	const buffer = new GlyphZSampleBuffer(width, height);

	for (let y = 0; y < height; y += 1) {
		for (let x = 0; x < width; x += 1) {
			const value = color(x, y);
			const offset = (y * width + x) * 3;

			buffer.data[offset] = value >>> 16;
			buffer.data[offset + 1] = (value >>> 8) & 0xff;
			buffer.data[offset + 2] = value & 0xff;
		}
	}

	return buffer;
}
