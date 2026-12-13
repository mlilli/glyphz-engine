import { describe, expect, it } from 'vitest';

import { GLYPHZ_FONT_CELL, isGlyphPixelLit } from './glyphzFont.js';

/** A glyph as rows of `#` and `.`, all eight columns of the cell. */
const picture = (character: string): string[] =>
	Array.from({ length: GLYPHZ_FONT_CELL }, (_, y) => Array.from({ length: GLYPHZ_FONT_CELL }, (_unused, x) => (isGlyphPixelLit(character.charCodeAt(0), x, y) ? '#' : '.')).join(''));

describe('glyphzFont', () => {
	it('draws a glyph one pixel in from the left, leaving a spacing column and row', () => {
		expect(picture('A')).toEqual(['..###...', '.#...#..', '.#...#..', '.#####..', '.#...#..', '.#...#..', '.#...#..', '........']);
	});

	it('has a glyph for every printable ASCII character except space', () => {
		const blank = (code: number): boolean => picture(String.fromCharCode(code)).every((row) => row === '........');

		expect(Array.from({ length: 95 }, (_, index) => 32 + index).filter(blank)).toEqual([32]);
	});

	it('leaves characters without a glyph blank', () => {
		for (const character of ['\t', '\u007f', 'é', '→']) {
			expect(picture(character).join('')).toBe('.'.repeat(64));
		}
	});
});
