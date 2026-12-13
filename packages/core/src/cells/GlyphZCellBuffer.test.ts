import { describe, expect, it } from 'vitest';

import { GLYPHZ_MAX_GRID_SIZE, GlyphZCellBuffer, hashCellBuffer } from './GlyphZCellBuffer.js';

describe('GlyphZCellBuffer', () => {
	it('allocates one entry per cell', () => {
		const buffer = new GlyphZCellBuffer(4, 3);

		expect([buffer.columns, buffer.rows]).toEqual([4, 3]);
		for (const array of [buffer.glyphIndices, buffer.foregroundColors, buffer.backgroundColors, buffer.flags]) {
			expect(array).toHaveLength(12);
		}
	});

	it.each([
		[0, 1],
		[1, 0],
		[1.5, 1],
		[GLYPHZ_MAX_GRID_SIZE + 1, 1],
		[1, GLYPHZ_MAX_GRID_SIZE + 1],
	])('rejects a %i×%i grid', (columns, rows) => {
		expect(() => new GlyphZCellBuffer(columns, rows)).toThrow(RangeError);
	});
});

describe('hashCellBuffer', () => {
	it('is stable and sensitive to every array and the shape', () => {
		const buffer = new GlyphZCellBuffer(2, 2);
		const empty = hashCellBuffer(buffer);

		expect(empty).toMatch(/^[\da-f]{8}$/u);
		expect(hashCellBuffer(new GlyphZCellBuffer(2, 2))).toBe(empty);
		expect(hashCellBuffer(new GlyphZCellBuffer(4, 1))).not.toBe(empty);

		const seen = new Set([empty]);

		for (const array of [buffer.glyphIndices, buffer.foregroundColors, buffer.backgroundColors, buffer.flags]) {
			array[3] = 1;
			seen.add(hashCellBuffer(buffer));
		}
		expect(seen.size).toBe(5);
	});
});
