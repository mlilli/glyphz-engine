import { describe, expect, it } from 'vitest';

import { createImage, GlyphZSampleBuffer } from '../pixels/GlyphZImage.js';
import { addEmissive, blendLit } from './blendLit.js';
import { GLYPHZ_NEUTRAL_LIGHT, type GlyphZLight } from './GlyphZLight.js';

const sample = (buffer: GlyphZSampleBuffer, x: number, y: number): number[] => [...buffer.data.subarray((y * buffer.width + x) * 3, (y * buffer.width + x) * 3 + 3)].map((value) => Math.round(value));

const FULL = { bottom: 4, left: 0, right: 4, top: 0 };
const dim: GlyphZLight = { ...GLYPHZ_NEUTRAL_LIGHT, ambient: [0.5, 0.25, 1] };
/** Ambient light off, white light from above. */
const fromAbove: GlyphZLight = { ...GLYPHZ_NEUTRAL_LIGHT, ambient: [0, 0, 0], direction: { x: 0, y: -1 }, directional: [1, 1, 1] };

describe('blendLit', () => {
	it('multiplies a solid color by the ambient light', () => {
		const buffer = new GlyphZSampleBuffer(4, 4);

		blendLit(buffer, FULL, 0xc8_c8_64, 1, { light: dim });
		expect(sample(buffer, 2, 2)).toEqual([100, 50, 100]);
	});

	it('ramps directional light toward the side it comes from, and clamps at full brightness', () => {
		const buffer = new GlyphZSampleBuffer(4, 4);

		blendLit(buffer, FULL, 0xff_ff_ff, 1, { light: fromAbove });
		// Rows sit at v = -3/8, -1/8, 1/8, 3/8, so the ramp is 7/8, 5/8, 3/8, 1/8.
		expect([0, 1, 2, 3].map((row) => sample(buffer, 0, row)[0])).toEqual([223, 159, 96, 32]);
		blendLit(buffer, FULL, 0xff_ff_ff, 1, { light: { ...fromAbove, ambient: [3, 3, 3] } });
		expect(sample(buffer, 0, 3)).toEqual([255, 255, 255]);
	});

	it('blocks directional light under a shadow mask', () => {
		const buffer = new GlyphZSampleBuffer(4, 4);
		const shadow = createImage(4, 4);

		shadow.data[3] = 255;
		shadow.data[7] = 128;
		blendLit(buffer, FULL, 0xff_ff_ff, 1, { light: fromAbove, shadow });
		expect([sample(buffer, 0, 0)[0], sample(buffer, 1, 0)[0], sample(buffer, 2, 0)[0]]).toEqual([0, 111, 223]);
	});

	it('honors image alpha and opacity, skips transparent pixels and clips to the buffer', () => {
		const buffer = new GlyphZSampleBuffer(4, 4);
		const image = createImage(2, 2);

		buffer.fill(0x10_10_10);
		image.data.set([200, 100, 50, 255, 200, 100, 50, 0, 200, 100, 50, 255, 200, 100, 50, 255]);
		blendLit(buffer, { bottom: 5, left: 3, right: 5, top: 3 }, image, 0.5, { light: dim });
		expect(sample(buffer, 3, 3)).toEqual([58, 21, 33]);
		blendLit(buffer, { bottom: 1, left: -1, right: 1, top: -1 }, image, 1, { light: dim });
		expect(sample(buffer, 0, 0)).toEqual([100, 25, 50]);
		expect(sample(buffer, 1, 1)).toEqual([16, 16, 16]);
		blendLit(buffer, { bottom: 2, left: 1, right: 2, top: 1 }, createImage(1, 1), 1, { light: dim });
		expect(sample(buffer, 1, 1)).toEqual([16, 16, 16]);
	});
});

describe('addEmissive', () => {
	it('adds the mask color by its alpha and strength, clamped, and nothing at zero strength', () => {
		const buffer = new GlyphZSampleBuffer(2, 1);
		const mask = createImage(2, 1);

		buffer.fill(0x64_64_64);
		mask.data.set([0, 200, 255, 255, 255, 255, 255, 0]);
		addEmissive(buffer, { bottom: 1, left: 0, right: 2, top: 0 }, mask, 0);
		expect(sample(buffer, 0, 0)).toEqual([100, 100, 100]);
		addEmissive(buffer, { bottom: 1, left: 0, right: 2, top: 0 }, mask, 0.5);
		expect([sample(buffer, 0, 0), sample(buffer, 1, 0)]).toEqual([
			[100, 200, 228],
			[100, 100, 100],
		]);
		// Clipped: the buffer's first sample takes the mask's second, transparent pixel.
		addEmissive(buffer, { bottom: 1, left: -1, right: 1, top: 0 }, mask, 4);
		expect(sample(buffer, 0, 0)).toEqual([100, 200, 228]);
		addEmissive(buffer, { bottom: 1, left: 0, right: 2, top: 0 }, mask, 4);
		expect(sample(buffer, 0, 0)).toEqual([100, 255, 255]);
	});
});
