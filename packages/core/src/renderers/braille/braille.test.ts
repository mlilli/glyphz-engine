import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { glyphCoverage } from '../../glyphs/GlyphZGlyphSet.js';
import { GLYPHZ_BRAILLE_GLYPHS, GLYPHZ_BRAILLE_STRATEGY } from './index.js';

describe('GLYPHZ_BRAILLE_STRATEGY', () => {
	it('declares the braille presentation, its mappings and 256 patterns', () => {
		expect(GLYPHZ_BRAILLE_STRATEGY).toMatchObject({ mappings: ['dots', 'contrast'], presentation: 'braille', samplesPerCell: { x: 2, y: 4 } });
		expect(GLYPHZ_BRAILLE_GLYPHS.count).toBe(256);
		expect(glyphCoverage(GLYPHZ_BRAILLE_GLYPHS, 0)).toBe(0);
		// Eight 3 × 2 dots on a 16 × 16 bitmap.
		expect(glyphCoverage(GLYPHZ_BRAILLE_GLYPHS, 0xff)).toBe(48 / 256);
	});

	it('numbers dots as Unicode does: 1–3 and 7 down the left, 4–6 and 8 down the right', () => {
		const cells = new GlyphZCellBuffer(2, 1);

		// Cell 0: only the top-left sample lit (dot 1). Cell 1: only the bottom-right sample lit (dot 8).
		GLYPHZ_BRAILLE_STRATEGY.render(
			samples(4, 4, (x, y) => ((x === 0 && y === 0) || (x === 3 && y === 3) ? 0xff_ff_ff : 0)),
			testSettings('dots'),
			cells,
		);
		expect(Array.from(cells.glyphIndices)).toEqual([0x01, 0x80]);
		expect(Array.from(cells.foregroundColors)).toEqual([0xff_ff_ff, 0xff_ff_ff]);
		expect(Array.from(cells.backgroundColors)).toEqual([0, 0]);
	});

	it('lights dots for vivid colors as well as pale ones', () => {
		const cells = new GlyphZCellBuffer(1, 1);

		// Pure blue and red have little luma, but a full channel.
		GLYPHZ_BRAILLE_STRATEGY.render(samples(2, 4, (_x, y) => (y < 2 ? 0x00_00_ff : 0xff_00_00)), testSettings('dots'), cells);
		expect(cells.glyphIndices[0]).toBe(0xff);
	});

	it('leaves a dim cell blank with dots, and splits it at its mean with contrast', () => {
		// The left column is below the dots threshold but brighter than the cell's mean.
		const dim = samples(2, 4, (x) => (x === 0 ? 0x5a_5a_5a : 0x00_00_00));
		const dots = new GlyphZCellBuffer(1, 1);
		const contrast = new GlyphZCellBuffer(1, 1);

		GLYPHZ_BRAILLE_STRATEGY.render(dim, testSettings('dots'), dots);
		GLYPHZ_BRAILLE_STRATEGY.render(dim, testSettings('contrast', 0.5), contrast);
		expect(dots.glyphIndices[0]).toBe(0);
		expect(contrast.glyphIndices[0]).toBe(0x01 | 0x02 | 0x04 | 0x40);
		expect([contrast.foregroundColors[0], contrast.backgroundColors[0]]).toEqual([0x80_80_80, 0]);
	});

	it('writes a flat contrast cell as one color, and rejects the wrong sample size', () => {
		const flat = new GlyphZCellBuffer(1, 1);

		GLYPHZ_BRAILLE_STRATEGY.render(samples(2, 4, () => 0x80_80_80), testSettings('contrast'), flat);
		expect([flat.glyphIndices[0], flat.backgroundColors[0]]).toEqual([0, 0x80_80_80]);
		expect(() => GLYPHZ_BRAILLE_STRATEGY.render(samples(2, 2, () => 0), testSettings('dots'), flat)).toThrow('renderBraille');
	});
});
