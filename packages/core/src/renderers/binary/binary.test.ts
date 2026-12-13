import { describe, expect, it } from 'vitest';

import { samples, testSettings } from '../../../test-support/strategies.js';
import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { fontGlyphs } from '../shared/fontGlyphs.js';
import { GLYPHZ_BINARY_STRATEGY, GLYPHZ_BINARY_THRESHOLD } from './index.js';

describe('GLYPHZ_BINARY_STRATEGY', () => {
	it('declares the binary presentation and its mappings', () => {
		expect(GLYPHZ_BINARY_STRATEGY).toMatchObject({ mappings: ['bits', 'hex'], presentation: 'binary', samplesPerCell: { x: 2, y: 2 } });
		expect(GLYPHZ_BINARY_THRESHOLD).toBe(48);
	});

	it('writes zeros and ones, fixed by position, where the scene is lit, and blanks where it is dark', () => {
		const cells = new GlyphZCellBuffer(8, 2);

		GLYPHZ_BINARY_STRATEGY.render(samples(16, 4, (_x, y) => (y < 2 ? 0xff_ff_ff : 0x10_10_10)), testSettings('bits'), cells);
		const lit = Array.from(cells.glyphIndices.subarray(0, 8));

		expect(new Set(lit)).toEqual(new Set(fontGlyphs('01')));
		expect(Array.from(cells.glyphIndices.subarray(8))).toEqual(Array.from({ length: 8 }, () => 0));
		const again = new GlyphZCellBuffer(8, 2);

		GLYPHZ_BINARY_STRATEGY.render(samples(16, 4, () => 0xff_ff_ff), testSettings('bits', 0.5), again);
		expect(Array.from(again.glyphIndices.subarray(0, 8))).toEqual(lit);
	});

	it('counts a vivid but dark-looking color as lit', () => {
		const cells = new GlyphZCellBuffer(1, 1);

		GLYPHZ_BINARY_STRATEGY.render(samples(2, 2, () => 0x00_00_ff), testSettings('bits'), cells);
		expect(cells.glyphIndices[0]).not.toBe(0);
	});

	it('picks hexadecimal digits by brightness', () => {
		const cells = new GlyphZCellBuffer(2, 1);

		GLYPHZ_BINARY_STRATEGY.render(samples(4, 2, (x) => (x < 2 ? 0 : 0xff_ff_ff)), testSettings('hex'), cells);
		expect(cells.glyphIndices[0]).toBe(0);
		expect(fontGlyphs('0123456789ABCDEF')).toContain(cells.glyphIndices[1]);
		expect(() => GLYPHZ_BINARY_STRATEGY.render(samples(3, 2, () => 0), testSettings('bits'), cells)).toThrow('renderBinaryBits');
	});
});
