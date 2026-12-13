import { describe, expect, it } from 'vitest';

import { bayerOffset, GLYPHZ_BAYER_4X4, GLYPHZ_DITHER_AMPLITUDE } from './bayer.js';

describe('bayerOffset', () => {
	it('uses every threshold once per 4×4 tile', () => {
		expect([...GLYPHZ_BAYER_4X4].sort((left, right) => left - right)).toEqual(Array.from({ length: 16 }, (_unused, index) => index));
	});

	it('is centered on zero and bounded by half the amplitude', () => {
		const offsets = Array.from({ length: 16 }, (_unused, index) => bayerOffset(index & 3, index >>> 2, 1));

		expect(offsets.reduce((sum, offset) => sum + offset, 0)).toBeCloseTo(0, 10);
		expect(Math.max(...offsets)).toBeLessThan(GLYPHZ_DITHER_AMPLITUDE / 2);
		expect(Math.min(...offsets)).toBeGreaterThan(-GLYPHZ_DITHER_AMPLITUDE / 2);
		expect(bayerOffset(0, 0, 1)).toBe(((0.5 / 16) - 0.5) * GLYPHZ_DITHER_AMPLITUDE);
	});

	it('is anchored to the grid: the same position always gets the same offset', () => {
		expect(bayerOffset(5, 9, 0.35)).toBe(bayerOffset(1, 1, 0.35));
		expect(bayerOffset(4, 4, 1)).toBe(bayerOffset(0, 0, 1));
		expect(bayerOffset(7, 2, 0.5)).toBe(bayerOffset(7, 2, 0.5));
	});

	it('scales with intensity and vanishes at zero', () => {
		expect(bayerOffset(2, 3, 0.5)).toBe(bayerOffset(2, 3, 1) / 2);
		expect(Math.abs(bayerOffset(2, 3, 0))).toBe(0);
	});
});
