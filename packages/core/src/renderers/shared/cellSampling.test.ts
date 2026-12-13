import { describe, expect, it } from 'vitest';

import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { GlyphZPalette } from '../../color/GlyphZPalette.js';
import { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import { assertSampleSize, cellMean, darkestIndex, luma, strongest, writeCell } from './cellSampling.js';

describe('cellSampling', () => {
	it('weighs brightness by Rec. 601 luma', () => {
		expect(luma(255, 255, 255)).toBeCloseTo(255, 10);
		expect(luma(0, 255, 0)).toBeCloseTo(149.685, 10);
	});

	it('finds the strongest channel', () => {
		expect([strongest(1, 2, 3), strongest(3, 2, 1), strongest(1, 3, 2), strongest(2, 1, 3)]).toEqual([3, 3, 3, 3]);
	});

	it("averages one cell's samples", () => {
		const source = new GlyphZSampleBuffer(4, 2);

		source.data.set([10, 20, 30, 30, 40, 50], 6);
		source.data.set([50, 60, 70, 70, 80, 90], 18);
		const mean = { blue: 0, green: 0, red: 0 };

		cellMean(source, 1, 0, 2, 2, mean);
		expect(mean).toEqual({ blue: 60, green: 50, red: 40 });
	});

	it('finds the darkest palette color, the first on ties', () => {
		expect(darkestIndex(new GlyphZPalette(['#ffffff', '#101010', '#202020']))).toBe(1);
		expect(darkestIndex(new GlyphZPalette(['#000000', '#000000']))).toBe(0);
	});

	it('rejects a source of the wrong size', () => {
		expect(() => assertSampleSize('test', new GlyphZSampleBuffer(3, 2), new GlyphZCellBuffer(2, 1), 2, 2)).toThrow('test: a 2×1 grid needs 4×2 samples, got 3×2.');
	});

	it('writes blank or single-color cells canonically as glyph 0 in the background color', () => {
		const cells = new GlyphZCellBuffer(3, 1);

		cells.flags[0] = 7;
		writeCell(cells, 0, 5, false, 0xff_ff_ff, 0);
		writeCell(cells, 1, 5, true, 0xff_ff_ff, 0x11_11_11);
		writeCell(cells, 2, 5, false, 0x22_22_22, 0x22_22_22);
		expect(Array.from(cells.glyphIndices)).toEqual([5, 0, 0]);
		expect(Array.from(cells.foregroundColors)).toEqual([0xff_ff_ff, 0x11_11_11, 0x22_22_22]);
		expect(cells.flags[0]).toBe(0);
	});
});
