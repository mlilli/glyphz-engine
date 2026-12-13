import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { GLYPHZ_SOLID_GLYPHS } from '../../glyphs/GlyphZGlyphSet.js';
import { GLYPHZ_PIXEL_STRATEGY } from './index.js';

describe('GLYPHZ_PIXEL_STRATEGY', () => {
	it('declares the pixel presentation with solid cells', () => {
		expect(GLYPHZ_PIXEL_STRATEGY).toMatchObject({ mappings: ['nearest'], presentation: 'pixel', samplesPerCell: { x: 2, y: 2 } });
		expect(GLYPHZ_PIXEL_STRATEGY.glyphs).toBe(GLYPHZ_SOLID_GLYPHS);
	});

	it('fills each cell with the palette color nearest its mean, and dithers between neighbors', () => {
		const cells = new GlyphZCellBuffer(2, 1);

		GLYPHZ_PIXEL_STRATEGY.render(samples(4, 2, (x) => (x < 2 ? 0xf0_10_10 : 0x70_70_70)), testSettings('nearest'), cells);
		expect(Array.from(cells.backgroundColors)).toEqual([0xff_00_00, 0x80_80_80]);
		expect(Array.from(cells.foregroundColors)).toEqual([0xff_00_00, 0x80_80_80]);
		const dithered = new GlyphZCellBuffer(4, 4);

		GLYPHZ_PIXEL_STRATEGY.render(samples(8, 8, () => 0x40_40_40), testSettings('nearest', 1), dithered);
		expect(new Set(dithered.backgroundColors)).toEqual(new Set([0, 0x80_80_80]));
		expect(() => GLYPHZ_PIXEL_STRATEGY.render(samples(1, 1, () => 0), testSettings('nearest'), cells)).toThrow('renderPixels');
	});
});
