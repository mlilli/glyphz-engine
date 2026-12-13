/**
 * The built-in font as a glyph set: printable ASCII, 32 (space) to 126 (`~`), each an 8 × 8 bitmap
 * of the 5 × 7 GlyphZ font. Glyph index = character code − 32, so glyph 0 is the blank space.
 *
 * @packageDocumentation
 */

import { createGlyphSet, type GlyphZGlyphSet } from '../../glyphs/GlyphZGlyphSet.js';
import { GLYPHZ_FONT_CELL, isGlyphPixelLit } from '../../surfaces/glyphzFont.js';

/** The first character code in the set. */
export const FONT_FIRST_CODE = 32;

/** The font's printable ASCII glyphs. */
export const GLYPHZ_FONT_GLYPHS: GlyphZGlyphSet = createGlyphSet({
	count: 95,
	height: GLYPHZ_FONT_CELL,
	id: 'font-8x8',
	isSet: (glyph, x, y) => isGlyphPixelLit(glyph + FONT_FIRST_CODE, x, y),
	sampling: 'coverage',
	width: GLYPHZ_FONT_CELL,
});

/**
 * Glyph indices for the characters of a string.
 *
 * @param characters - Printable ASCII
 * @returns One index per character
 */
export function fontGlyphs(characters: string): number[] {
	return [...characters].map((character) => (character.codePointAt(0) as number) - FONT_FIRST_CODE);
}
