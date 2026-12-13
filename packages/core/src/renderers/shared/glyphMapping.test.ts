import { describe, expect, it } from 'vitest';

import { createGlyphSet } from '../../glyphs/GlyphZGlyphSet.js';
import { createGlyphRamp, createSpatialTable } from './glyphMapping.js';

/** Glyph i sets its first i bits of 4: coverage 0, ¼, ½, ¾, 1. */
const STEPS = createGlyphSet({ count: 5, height: 2, id: 'steps', isSet: (glyph, x, y) => y * 2 + x < glyph, sampling: 'coverage', width: 2 });

describe('createGlyphRamp', () => {
	it('orders glyphs by coverage, keeping the given order on ties, and marks blank steps', () => {
		const ramp = createGlyphRamp(STEPS, [4, 2, 0, 2]);

		expect(Array.from(ramp.glyphs)).toEqual([0, 2, 2, 4]);
		expect(Array.from(ramp.blank)).toEqual([1, 0, 0, 0]);
	});

	it('rejects an empty list and glyphs outside the set', () => {
		expect(() => createGlyphRamp(STEPS, [])).toThrow('createGlyphRamp: needs at least one glyph.');
		expect(() => createGlyphRamp(STEPS, [5])).toThrow("glyph 5 is not in the 'steps' set of 5");
		expect(() => createGlyphRamp(STEPS, [1.5])).toThrow(RangeError);
	});
});

describe('createSpatialTable', () => {
	it("measures each candidate over the sample grid and scales white to the densest candidate's coverage", () => {
		const table = createSpatialTable(STEPS, [0, 3], 2, 2);

		expect(Array.from(table.coverage)).toEqual([0, 0, 0, 0, 1, 1, 1, 0]);
		expect(table.scale).toBe(0.75);
		expect(Array.from(table.blank)).toEqual([1, 0]);
		expect(() => createSpatialTable(STEPS, [-1], 2, 2)).toThrow('createSpatialTable');
	});
});
