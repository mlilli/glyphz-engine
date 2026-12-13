/**
 * Helpers the rendering strategies share: a cell's mean color, brightness, and the palette's darkest entry.
 *
 * @remarks
 * Brightness is Rec. 601 luma, `0.299 R + 0.587 G + 0.114 B`, on 0–255 values. Only `+`, `*` and
 * `/` are used, which IEEE 754 makes exact to the bit on every engine, so cells come out the same
 * everywhere.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZPalette } from '../../color/GlyphZPalette.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';

/** A mean color, written in place to avoid allocating per cell. */
export interface GlyphZMeanColor {
	blue: number;
	green: number;
	red: number;
}

/**
 * Brightness of a color.
 *
 * @param red - 0–255
 * @param green - 0–255
 * @param blue - 0–255
 * @returns Luma, 0–255
 */
export function luma(red: number, green: number, blue: number): number {
	return 0.299 * red + 0.587 * green + 0.114 * blue;
}

/**
 * A color's strongest channel: how lit it is regardless of hue, so a pure red or blue counts as fully
 * lit where luma would call it dim.
 *
 * @param red - Red, 0–255
 * @param green - Green, 0–255
 * @param blue - Blue, 0–255
 * @returns The largest of the three
 */
export function strongest(red: number, green: number, blue: number): number {
	return red > green ? (red > blue ? red : blue) : green > blue ? green : blue;
}

/**
 * The mean of one cell's samples.
 *
 * @param source - The composed scene
 * @param column - Cell column
 * @param row - Cell row
 * @param samplesX - Samples per cell across
 * @param samplesY - Samples per cell down
 * @param mean - Where to write the result
 */
export function cellMean(source: GlyphZSampleBuffer, column: number, row: number, samplesX: number, samplesY: number, mean: GlyphZMeanColor): void {
	let red = 0;
	let green = 0;
	let blue = 0;

	for (let y = row * samplesY; y < (row + 1) * samplesY; y += 1) {
		for (let x = column * samplesX; x < (column + 1) * samplesX; x += 1) {
			const offset = (y * source.width + x) * 3;

			red += source.data[offset] as number;
			green += source.data[offset + 1] as number;
			blue += source.data[offset + 2] as number;
		}
	}
	const count = samplesX * samplesY;

	mean.red = red / count;
	mean.green = green / count;
	mean.blue = blue / count;
}

/**
 * The palette index of the darkest color; the first on ties.
 *
 * @param palette - The palette
 * @returns An index
 */
export function darkestIndex(palette: GlyphZPalette): number {
	let best = 0;

	for (let index = 1; index < palette.colors.length; index += 1) {
		if (
			luma(palette.reds[index] as number, palette.greens[index] as number, palette.blues[index] as number) <
			luma(palette.reds[best] as number, palette.greens[best] as number, palette.blues[best] as number)
		) {
			best = index;
		}
	}

	return best;
}

/**
 * Check a source has exactly the samples a grid needs.
 *
 * @param name - The renderer, for the message
 * @param source - The composed scene
 * @param target - The cells
 * @param samplesX - Samples per cell across
 * @param samplesY - Samples per cell down
 * @throws RangeError when the sizes do not match
 */
export function assertSampleSize(name: string, source: GlyphZSampleBuffer, target: GlyphZCellBuffer, samplesX: number, samplesY: number): void {
	if (source.width !== target.columns * samplesX || source.height !== target.rows * samplesY) {
		throw new RangeError(
			`${name}: a ${String(target.columns)}×${String(target.rows)} grid needs ${String(target.columns * samplesX)}×${String(target.rows * samplesY)} samples, got ${String(source.width)}×${String(source.height)}.`,
		);
	}
}

/**
 * Write one cell, keeping the encoding canonical: a blank glyph, or a cell whose two colors are
 * equal, is glyph 0 with both colors the background.
 *
 * @param target - The cells
 * @param cell - Row-major cell index
 * @param glyph - Glyph index
 * @param isBlank - Whether the glyph draws nothing
 * @param foreground - Packed foreground color
 * @param background - Packed background color
 */
export function writeCell(target: GlyphZCellBuffer, cell: number, glyph: number, isBlank: boolean, foreground: number, background: number): void {
	const isFlat = isBlank || foreground === background;

	target.glyphIndices[cell] = isFlat ? 0 : glyph;
	target.foregroundColors[cell] = isFlat ? background : foreground;
	target.backgroundColors[cell] = background;
	target.flags[cell] = 0;
}
