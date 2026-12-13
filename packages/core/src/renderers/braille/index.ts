/**
 * `@glyphz/core/renderers/braille`: the Braille presentation mode.
 *
 * @remarks
 * Each cell is a Braille pattern: eight dots, two across and four down, one per sample. Glyph
 * indices follow Unicode's Braille Patterns block (glyph index + U+2800 is the character): dots
 * 1–3 and 7 are the left column from the top, dots 4–6 and 8 the right.
 *
 * Mapping `dots` (the default) lights a dot where its sample's strongest channel passes a fixed
 * threshold, so vivid colors light as well as pale ones, offset by the Bayer threshold at the sample when dithering, and draws the lit dots in the palette
 * color nearest their mean, on the palette's darkest color. Mapping `contrast` splits the eight
 * samples at their mean brightness and draws each group in the palette color nearest its own mean,
 * which keeps more of the scene's color where it is dark.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZRenderingStrategy, GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { bayerOffset } from '../../dithering/bayer.js';
import { createGlyphSet, type GlyphZGlyphSet } from '../../glyphs/GlyphZGlyphSet.js';
import { assertSampleSize, darkestIndex, luma, strongest, writeCell } from '../shared/cellSampling.js';

/** A sample's strongest channel, 0–255, above which `dots` lights its dot. */
export const GLYPHZ_BRAILLE_THRESHOLD = 96;

/** Dots per cell. */
const DOTS = 8;

/** The pattern bit for each sample, row-major over the 2 × 4 samples. */
const DOT_BITS: readonly number[] = Object.freeze([0x01, 0x08, 0x02, 0x10, 0x04, 0x20, 0x40, 0x80]);

/** Bitmap side; dots are 3 × 2 bits on a 16 × 16 cell, so they stay apart when the cell is small. */
const SIDE = 16;

/** The 256 Braille patterns. */
export const GLYPHZ_BRAILLE_GLYPHS: GlyphZGlyphSet = createGlyphSet({
	count: 256,
	height: SIDE,
	id: 'braille',
	isSet: (glyph, x, y) => {
		const column = x >= 3 && x <= 5 ? 0 : x >= 11 && x <= 13 ? 1 : -1;
		const row = Math.floor(y / 4);
		const isDotRow = y % 4 === 1 || y % 4 === 2;

		return column !== -1 && isDotRow && (glyph & (DOT_BITS[row * 2 + column] as number)) !== 0;
	},
	sampling: 'coverage',
	width: SIDE,
});

/**
 * Render Braille cells.
 *
 * @param source - The composed scene, two samples per cell across and four down
 * @param settings - Palette, mapping (`dots` or `contrast`) and dithering
 * @param target - The cells to write
 * @throws RangeError when `source` does not match the grid
 */
export function renderBraille(source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer): void {
	assertSampleSize('renderBraille', source, target, 2, 4);
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const isContrast = settings.mapping === 'contrast';
	const darkest = palette.colors[darkestIndex(palette)] as number;
	const reds = new Float64Array(DOTS);
	const greens = new Float64Array(DOTS);
	const blues = new Float64Array(DOTS);
	const levels = new Float64Array(DOTS);

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			let total = 0;

			for (let dot = 0; dot < DOTS; dot += 1) {
				const x = column * 2 + (dot & 1);
				const y = row * 4 + (dot >>> 1);
				const offset = (y * source.width + x) * 3;
				const dither = intensity === 0 ? 0 : bayerOffset(x, y, intensity);

				reds[dot] = (source.data[offset] as number) + dither;
				greens[dot] = (source.data[offset + 1] as number) + dither;
				blues[dot] = (source.data[offset + 2] as number) + dither;
				levels[dot] = (isContrast ? luma : strongest)(reds[dot] as number, greens[dot] as number, blues[dot] as number);
				total += levels[dot] as number;
			}
			const threshold = isContrast ? total / DOTS : GLYPHZ_BRAILLE_THRESHOLD;
			let glyph = 0;
			const sums = [0, 0, 0, 0, 0, 0];
			let lit = 0;

			for (let dot = 0; dot < DOTS; dot += 1) {
				const isLit = (levels[dot] as number) > threshold;
				const group = isLit ? 0 : 3;

				if (isLit) {
					glyph |= DOT_BITS[dot] as number;
					lit += 1;
				}
				sums[group] = (sums[group] as number) + (reds[dot] as number);
				sums[group + 1] = (sums[group + 1] as number) + (greens[dot] as number);
				sums[group + 2] = (sums[group + 2] as number) + (blues[dot] as number);
			}
			// No sample can be brighter than the mean of all eight, so `contrast` always leaves at least one dot unlit.
			const unlit = DOTS - lit;
			const foreground = lit === 0 ? darkest : (palette.colors[palette.nearestIndex((sums[0] as number) / lit, (sums[1] as number) / lit, (sums[2] as number) / lit)] as number);
			const background = isContrast ? (palette.colors[palette.nearestIndex((sums[3] as number) / unlit, (sums[4] as number) / unlit, (sums[5] as number) / unlit)] as number) : darkest;

			writeCell(target, row * target.columns + column, glyph, glyph === 0, foreground, background);
		}
	}
}

/** The Braille rendering strategy. */
export const GLYPHZ_BRAILLE_STRATEGY: GlyphZRenderingStrategy = Object.freeze({
	glyphs: GLYPHZ_BRAILLE_GLYPHS,
	mappings: Object.freeze(['dots', 'contrast'] as const),
	presentation: 'braille',
	render: renderBraille,
	samplesPerCell: Object.freeze({ x: 2, y: 4 }),
});
