import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { glyphCoverage } from '../../glyphs/GlyphZGlyphSet.js';
import { fontGlyphs, GLYPHZ_ASCII_RAMP, GLYPHZ_ASCII_STRATEGY, GLYPHZ_FONT_GLYPHS } from './index.js';

const glyphOf = (character: string): number => fontGlyphs(character)[0] as number;

describe('GLYPHZ_ASCII_STRATEGY', () => {
	it('declares the ascii presentation, its mappings and the font', () => {
		expect(GLYPHZ_ASCII_STRATEGY).toMatchObject({ mappings: ['ramp', 'spatial'], presentation: 'ascii', samplesPerCell: { x: 4, y: 4 } });
		expect(GLYPHZ_ASCII_STRATEGY.glyphs).toBe(GLYPHZ_FONT_GLYPHS);
		expect(GLYPHZ_FONT_GLYPHS.count).toBe(95);
	});

	it('ramps from a blank space on black to the densest character on white, in the nearest color on the darkest', () => {
		const cells = new GlyphZCellBuffer(3, 1);
		const colors = [0x00_00_00, 0x80_80_80, 0xff_ff_ff];

		GLYPHZ_ASCII_STRATEGY.render(
			samples(12, 4, (x) => colors[Math.floor(x / 4)] as number),
			testSettings('ramp'),
			cells,
		);
		expect(cells.glyphIndices[0]).toBe(0);
		const densest = Math.max(...[...GLYPHZ_ASCII_RAMP].map((character) => glyphCoverage(GLYPHZ_FONT_GLYPHS, glyphOf(character))));

		expect(glyphCoverage(GLYPHZ_FONT_GLYPHS, cells.glyphIndices[2] as number)).toBe(densest);
		expect(Array.from(cells.foregroundColors)).toEqual([0, 0x80_80_80, 0xff_ff_ff]);
		expect(Array.from(cells.backgroundColors)).toEqual([0, 0, 0]);
	});

	it('matches shapes: a left-half-lit cell gets a different character than a uniformly lit one', () => {
		const cells = new GlyphZCellBuffer(2, 1);

		GLYPHZ_ASCII_STRATEGY.render(
			samples(8, 4, (x) => (x < 4 ? 0xff_ff_ff : x < 6 ? 0xff_ff_ff : 0)),
			testSettings('spatial'),
			cells,
		);
		expect(cells.glyphIndices[0]).not.toBe(cells.glyphIndices[1]);
		expect(cells.glyphIndices[1]).not.toBe(0);
	});

	it('dithers both mappings deterministically, and rejects the wrong sample size', () => {
		const render = (mapping: string): number[] => {
			const cells = new GlyphZCellBuffer(4, 4);

			GLYPHZ_ASCII_STRATEGY.render(samples(16, 16, () => 0x60_60_60), testSettings(mapping, 1), cells);

			return Array.from(cells.glyphIndices);
		};

		expect(new Set(render('ramp')).size).toBeGreaterThan(1);
		expect(render('spatial')).toEqual(render('spatial'));
		expect(() => GLYPHZ_ASCII_STRATEGY.render(samples(4, 4, () => 0), testSettings('ramp'), new GlyphZCellBuffer(2, 1))).toThrow('needs 8×4 samples');
	});
});
