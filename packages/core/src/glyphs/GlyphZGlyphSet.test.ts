import { describe, expect, it } from 'vitest';

import { createGlyphSet, glyphCoverage, glyphCoverageGrid, GLYPHZ_QUADRANT_GLYPHS, GLYPHZ_SOLID_GLYPHS, overlap } from './GlyphZGlyphSet.js';

/** A 3 × 3 set: glyph 0 blank, glyph 1 the top-left bit, glyph 2 solid. */
const THREE = createGlyphSet({ count: 3, height: 3, id: 'three', isSet: (glyph, x, y) => glyph === 2 || (glyph === 1 && x === 0 && y === 0), sampling: 'coverage', width: 3 });

describe('createGlyphSet', () => {
	it('lays out bits glyph by glyph, row-major, and freezes the set', () => {
		expect(Array.from(THREE.bits.subarray(9, 18))).toEqual([1, 0, 0, 0, 0, 0, 0, 0, 0]);
		expect(THREE).toMatchObject({ count: 3, height: 3, id: 'three', sampling: 'coverage', width: 3 });
		expect(Object.isFrozen(THREE)).toBe(true);
	});

	it.each([
		['width', { width: 0 }],
		['height', { height: 65 }],
		['count', { count: 4097 }],
		['width', { width: 1.5 }],
	])('rejects a bad %s', (label, change) => {
		expect(() => createGlyphSet({ count: 1, height: 1, id: 'x', isSet: () => false, sampling: 'crisp', width: 1, ...change })).toThrow(`${label} must be an integer`);
	});
});

describe('glyphCoverage and glyphCoverageGrid', () => {
	it('measures the share of a glyph that is set', () => {
		expect([0, 1, 2].map((glyph) => glyphCoverage(THREE, glyph))).toEqual([0, 1 / 9, 1]);
	});

	it('measures regions by area when the grid does not divide the bitmap evenly', () => {
		// The top-left bit is a third of the bitmap across and down; a 2 × 2 grid's first region holds 1.5 × 1.5 bits of it.
		expect(Array.from(glyphCoverageGrid(THREE, 1, 2, 2))).toEqual([1 / 2.25, 0, 0, 0]);
		expect(Array.from(glyphCoverageGrid(THREE, 2, 2, 2))).toEqual([1, 1, 1, 1]);
	});

	it('measures overlaps of half-open ranges', () => {
		expect([overlap(0, 4, 2, 6), overlap(0, 2, 2, 4), overlap(3, 4, 0, 10)]).toEqual([2, 0, 1]);
	});
});

describe('built-in glyph sets', () => {
	it('makes quadrant glyph i the 2 × 2 mask i, crisp', () => {
		expect(GLYPHZ_QUADRANT_GLYPHS).toMatchObject({ count: 16, height: 2, sampling: 'crisp', width: 2 });
		expect(Array.from(GLYPHZ_QUADRANT_GLYPHS.bits.subarray(9 * 4, 10 * 4))).toEqual([1, 0, 0, 1]);
	});

	it('has one blank solid glyph', () => {
		expect(GLYPHZ_SOLID_GLYPHS).toMatchObject({ count: 1, height: 1, width: 1 });
		expect(glyphCoverage(GLYPHZ_SOLID_GLYPHS, 0)).toBe(0);
	});
});
