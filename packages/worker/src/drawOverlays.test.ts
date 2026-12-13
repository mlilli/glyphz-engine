import { createImage, type GlyphZImage, type GlyphZOverlay } from '@glyphz/core';
import { describe, expect, it } from 'vitest';

import { drawOverlays, type GlyphZOverlayCache } from './drawOverlays.js';

/** An opaque image filled with one color. */
const filled = (width: number, height: number, rgb: readonly [number, number, number]): GlyphZImage => {
	const image = createImage(width, height);

	for (let offset = 0; offset < image.data.length; offset += 4) {
		image.data.set([...rgb, 255], offset);
	}

	return image;
};

const pixel = (image: GlyphZImage, x: number, y: number): number[] => [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];

const overlay = (image: GlyphZImage, rect: GlyphZOverlay['rect'], extra: Partial<GlyphZOverlay> = {}): GlyphZOverlay => ({ image, layerId: 'screen', opacity: 1, rect, version: 1, ...extra });

describe('drawOverlays', () => {
	it('resizes a surface to its rectangle in frame pixels and draws it opaque', () => {
		const frame = filled(10, 10, [0, 0, 0]);
		const surface = filled(2, 2, [255, 0, 0]);

		surface.data.set([0, 0, 255, 255], 4);
		drawOverlays(frame, [overlay(surface, { height: 0.4, width: 0.4, x: 0.2, y: 0.2 })], new Map());
		expect(pixel(frame, 1, 1)).toEqual([0, 0, 0, 255]);
		expect(pixel(frame, 2, 2)).toEqual([255, 0, 0, 255]);
		expect(pixel(frame, 5, 2)).toEqual([0, 0, 255, 255]);
		expect(pixel(frame, 6, 6)).toEqual([0, 0, 0, 255]);
	});

	it('blends by opacity and clips to the frame', () => {
		const frame = filled(4, 4, [0, 0, 0]);

		drawOverlays(frame, [overlay(filled(4, 4, [200, 100, 0]), { height: 1, width: 1, x: 0.5, y: -0.5 }, { opacity: 0.5 })], new Map());
		expect(pixel(frame, 2, 1)).toEqual([100, 50, 0, 255]);
		expect(pixel(frame, 1, 1)).toEqual([0, 0, 0, 255]);
		expect(pixel(frame, 3, 2)).toEqual([0, 0, 0, 255]);
	});

	it('skips empty rectangles and reuses resized images until the size or version changes', () => {
		const frame = filled(8, 8, [0, 0, 0]);
		const cache: GlyphZOverlayCache = new Map();
		const surface = filled(2, 2, [0, 255, 0]);

		drawOverlays(frame, [overlay(surface, { height: 0.01, width: 0.5, x: 0, y: 0 })], cache);
		expect(cache.size).toBe(0);
		drawOverlays(frame, [overlay(surface, { height: 0.5, width: 0.5, x: 0, y: 0 })], cache);
		const first = cache.get('screen');

		drawOverlays(frame, [overlay(surface, { height: 0.5, width: 0.5, x: 0, y: 0 })], cache);
		expect(cache.get('screen')).toBe(first);
		drawOverlays(frame, [overlay(surface, { height: 0.5, width: 0.5, x: 0, y: 0 }, { version: 2 })], cache);
		expect(cache.get('screen')).not.toBe(first);
		expect(pixel(frame, 3, 3)).toEqual([0, 255, 0, 255]);
	});

	it('draws a screen overlay as a picture tube, blending by its glass coverage', () => {
		const frame = filled(8, 8, [0, 0, 0]);
		const cache: GlyphZOverlayCache = new Map();
		const surface = filled(4, 4, [200, 200, 200]);
		const quad = [
			{ x: 0.5, y: 0 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
			{ x: 0.5, y: 1 },
		] as const;

		drawOverlays(frame, [overlay(surface, { height: 1, width: 1, x: 0, y: 0 }, { dithering: { algorithm: 'bayer', intensity: 0.5 }, quad, screen: {} })], cache);
		expect(pixel(frame, 1, 4)).toEqual([0, 0, 0, 255]);
		expect(pixel(frame, 6, 4)).toEqual([200, 200, 200, 255]);
		expect(cache.get('screen')?.key).toBe('8×8#1bayer0.5');
		drawOverlays(frame, [overlay(surface, { height: 1, width: 1, x: 0, y: 0 }, { quad })], cache);
		expect(cache.get('screen')?.key).toBe('8×8#1');
	});
});

