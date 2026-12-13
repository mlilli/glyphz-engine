import { createGlyphSet, createImage, GLYPHZ_SOLID_GLYPHS, GlyphZCellBuffer } from '@glyphz/core';
import { describe, expect, it } from 'vitest';

import { rasterizeCells, rasterSize } from './rasterizeCells.js';

const WHITE = 0xff_ff_ff;
const NAVY = 0x00_00_80;

/** The packed color at a pixel. */
const pixel = (image: ReturnType<typeof createImage>, x: number, y: number): number => {
	const offset = (y * image.width + x) * 4;

	return ((image.data[offset] as number) << 16) | ((image.data[offset + 1] as number) << 8) | (image.data[offset + 2] as number);
};

/** One row of 16 cells, cell i holding mask i, white on navy. */
const allMasks = (): GlyphZCellBuffer => {
	const buffer = new GlyphZCellBuffer(16, 1);

	for (let mask = 0; mask < 16; mask += 1) {
		buffer.glyphIndices[mask] = mask;
		buffer.foregroundColors[mask] = WHITE;
		buffer.backgroundColors[mask] = NAVY;
	}

	return buffer;
};

describe('rasterSize', () => {
	it('multiplies the grid by the cell size', () => {
		expect(rasterSize(new GlyphZCellBuffer(80, 33), 6)).toEqual({ height: 198, width: 480 });
	});
});

describe('rasterizeCells', () => {
	it.each([2, 3, 8, 9])('draws all 16 ANSI masks with exact quadrant edges at %i px', (cellSize) => {
		const buffer = allMasks();
		const image = createImage(16 * cellSize, cellSize);
		const leftWidth = cellSize >>> 1;

		rasterizeCells(buffer, cellSize, image);
		for (let mask = 0; mask < 16; mask += 1) {
			for (let y = 0; y < cellSize; y += 1) {
				for (let x = 0; x < cellSize; x += 1) {
					const quadrant = (y < leftWidth ? 0 : 2) + (x < leftWidth ? 0 : 1);
					const expected = ((mask >>> quadrant) & 1) === 1 ? WHITE : NAVY;

					expect(pixel(image, mask * cellSize + x, y)).toBe(expected);
				}
			}
		}
		expect(image.data.filter((_value, index) => index % 4 === 3).every((alpha) => alpha === 255)).toBe(true);
	});

	it('places cells by row and column', () => {
		const buffer = new GlyphZCellBuffer(2, 2);

		buffer.backgroundColors.set([0x11_11_11, 0x22_22_22, 0x33_33_33, 0x44_44_44]);
		const image = createImage(4, 4);

		rasterizeCells(buffer, 2, image);
		expect([pixel(image, 0, 0), pixel(image, 3, 0), pixel(image, 0, 3), pixel(image, 3, 3)]).toEqual([0x11_11_11, 0x22_22_22, 0x33_33_33, 0x44_44_44]);
	});

	it.each([1, 65, 2.5, Number.NaN])('rejects a cell size of %d', (cellSize) => {
		expect(() => rasterizeCells(new GlyphZCellBuffer(1, 1), cellSize, createImage(2, 2))).toThrow('cellSize must be an integer from 2 to 64');
	});

	it('rejects a target of the wrong size', () => {
		expect(() => rasterizeCells(new GlyphZCellBuffer(2, 1), 4, createImage(8, 3))).toThrow('a 2×1 grid at 4 px needs 8×4 pixels, got 8×3');
		expect(() => rasterizeCells(new GlyphZCellBuffer(2, 1), 4, createImage(7, 4))).toThrow(RangeError);
	});

	it('draws a solid glyph set as background only', () => {
		const buffer = new GlyphZCellBuffer(1, 1);

		buffer.glyphs = GLYPHZ_SOLID_GLYPHS;
		buffer.foregroundColors[0] = WHITE;
		buffer.backgroundColors[0] = NAVY;
		const image = createImage(3, 3);

		rasterizeCells(buffer, 3, image);
		expect(pixel(image, 1, 1)).toBe(NAVY);
	});

	it("blends a coverage set's pixels by the share of each the glyph covers, and rebuilds for a new cell size", () => {
		const corner = createGlyphSet({ count: 2, height: 2, id: 'corner', isSet: (glyph, x, y) => glyph === 1 && x === 0 && y === 0, sampling: 'coverage', width: 2 });
		const buffer = new GlyphZCellBuffer(1, 1);

		buffer.glyphs = corner;
		buffer.glyphIndices[0] = 1;
		buffer.foregroundColors[0] = WHITE;
		buffer.backgroundColors[0] = 0;
		const small = createImage(3, 3);

		rasterizeCells(buffer, 3, small);
		// Pixel (1, 1) spans the corner bit's edge: a quarter of it is covered, so it is a quarter white.
		expect([pixel(small, 0, 0), pixel(small, 1, 1), pixel(small, 2, 2), pixel(small, 1, 0)]).toEqual([WHITE, 0x40_40_40, 0, 0x80_80_80]);
		const exact = createImage(4, 4);

		rasterizeCells(buffer, 4, exact);
		expect([pixel(exact, 1, 1), pixel(exact, 2, 2)]).toEqual([WHITE, 0]);
		rasterizeCells(buffer, 4, exact);
		expect(pixel(exact, 0, 0)).toBe(WHITE);
	});
});
