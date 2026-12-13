import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { createGlyphSet, glyphCoverage } from '../../glyphs/GlyphZGlyphSet.js';
import { createGlyphZCustomStrategy, GLYPHZ_CUSTOM_STRATEGY, GLYPHZ_HALFTONE_GLYPHS } from './index.js';

describe('GLYPHZ_HALFTONE_GLYPHS', () => {
	it('grows from blank to solid', () => {
		const coverages = Array.from({ length: GLYPHZ_HALFTONE_GLYPHS.count }, (_, glyph) => glyphCoverage(GLYPHZ_HALFTONE_GLYPHS, glyph));

		expect(coverages[0]).toBe(0);
		expect(coverages.at(-1)).toBe(1);
		expect(coverages.every((coverage, index) => index === 0 || coverage > (coverages[index - 1] as number))).toBe(true);
	});
});

describe('GLYPHZ_CUSTOM_STRATEGY', () => {
	it('ramps halftones by brightness and matches them by shape', () => {
		expect(GLYPHZ_CUSTOM_STRATEGY).toMatchObject({ mappings: ['ramp', 'spatial'], presentation: 'custom', samplesPerCell: { x: 4, y: 4 } });
		const source = samples(8, 4, (x) => (x < 4 ? 0 : 0xff_ff_ff));

		for (const mapping of ['ramp', 'spatial']) {
			const cells = new GlyphZCellBuffer(2, 1);

			GLYPHZ_CUSTOM_STRATEGY.render(source, testSettings(mapping), cells);
			expect(Array.from(cells.glyphIndices)).toEqual([0, GLYPHZ_HALFTONE_GLYPHS.count - 1]);
		}
	});
});

describe('createGlyphZCustomStrategy', () => {
	const pair = createGlyphSet({ count: 3, height: 1, id: 'pair', isSet: (glyph, x) => x < glyph, sampling: 'coverage', width: 2 });

	it('uses only the listed glyphs', () => {
		const strategy = createGlyphZCustomStrategy({ candidates: [0, 2], glyphs: pair, ramp: [0, 1] });
		const ramp = new GlyphZCellBuffer(1, 1);
		const spatial = new GlyphZCellBuffer(1, 1);
		const white = samples(4, 4, () => 0xff_ff_ff);

		strategy.render(white, testSettings('ramp'), ramp);
		strategy.render(white, testSettings('spatial'), spatial);
		expect([ramp.glyphIndices[0], spatial.glyphIndices[0]]).toEqual([1, 2]);
		expect(strategy.glyphs).toBe(pair);
	});

	it('requires glyph 0 to be blank and listed glyphs to be in the set', () => {
		const solid = createGlyphSet({ count: 1, height: 1, id: 'solid', isSet: () => true, sampling: 'coverage', width: 1 });

		expect(() => createGlyphZCustomStrategy({ glyphs: solid })).toThrow("glyph 0 of 'solid' must be blank");
		expect(() => createGlyphZCustomStrategy({ glyphs: pair, ramp: [3] })).toThrow('createGlyphRamp');
	});
});
