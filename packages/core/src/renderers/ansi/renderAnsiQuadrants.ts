/**
 * ANSI quadrant rendering.
 *
 * @remarks
 * Each cell is split into four quadrants (top-left, top-right, bottom-left, bottom-right), and the
 * cell's glyph is the 4-bit mask of quadrants drawn in the foreground color: bit `i` is quadrant
 * `i` in row-major order, so `0b1001` is the top-left/bottom-right diagonal. Each cell gets one
 * foreground and one background color from the palette.
 *
 * For every cell the renderer tries the eight distinct ways to split four quadrants into two
 * groups (a mask and its complement split them the same way), takes each group's mean color,
 * quantizes it to the nearest palette entry, and keeps the split whose reconstruction has the
 * smallest perceptual error: the sum over the four quadrants of the squared distance between the
 * source color and the color the cell shows there. Ties keep the lower mask, so a mask always
 * has its bottom-right bit clear, and a cell whose two colors are equal is written as mask 0. That
 * makes the output canonical: one picture, one encoding.
 *
 * Ordered dithering, when enabled, offsets each quadrant's sample by the Bayer threshold at its
 * position before the search.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { colorDistanceSquared, type GlyphZPalette } from '../../color/GlyphZPalette.js';
import { bayerOffset } from '../../dithering/bayer.js';

/** Quadrants per cell. */
const QUADRANTS = 4;

/** Masks searched: 0–7, the bottom-right quadrant always in the background group. */
const DISTINCT_SPLITS = 8;

/** One cell's four quadrant samples and the best split found so far. */
interface CellSearch {
	backgroundIndex: number;
	bestError: number;
	readonly blues: Float64Array;
	foregroundIndex: number;
	readonly greens: Float64Array;
	mask: number;
	readonly reds: Float64Array;
}

/**
 * The nearest palette index to the mean of the quadrants selected by `mask` (or its complement).
 *
 * @param search - The cell's samples
 * @param palette - The palette
 * @param mask - The split
 * @param isForeground - `true` for the quadrants whose bit is set, `false` for the rest
 * @returns A palette index; callers never pass an empty group (bit 3 is always clear, and mask 0 has no foreground)
 */
function groupIndex(search: CellSearch, palette: GlyphZPalette, mask: number, isForeground: boolean): number {
	let red = 0;
	let green = 0;
	let blue = 0;
	let count = 0;

	for (let quadrant = 0; quadrant < QUADRANTS; quadrant += 1) {
		if (((mask >>> quadrant) & 1) === (isForeground ? 1 : 0)) {
			red += search.reds[quadrant] as number;
			green += search.greens[quadrant] as number;
			blue += search.blues[quadrant] as number;
			count += 1;
		}
	}

	return palette.nearestIndex(red / count, green / count, blue / count);
}

/**
 * Score one split and keep it if it beats the best so far.
 *
 * @param search - The cell's samples and best split
 * @param palette - The palette
 * @param mask - The split, 0–7
 */
function trySplit(search: CellSearch, palette: GlyphZPalette, mask: number): void {
	const backgroundIndex = groupIndex(search, palette, mask, false);
	const foregroundIndex = mask === 0 ? backgroundIndex : groupIndex(search, palette, mask, true);
	let error = 0;

	for (let quadrant = 0; quadrant < QUADRANTS; quadrant += 1) {
		const index = ((mask >>> quadrant) & 1) === 1 ? foregroundIndex : backgroundIndex;

		error += colorDistanceSquared(
			search.reds[quadrant] as number,
			search.greens[quadrant] as number,
			search.blues[quadrant] as number,
			palette.reds[index] as number,
			palette.greens[index] as number,
			palette.blues[index] as number,
		);
	}
	if (error < search.bestError) {
		search.bestError = error;
		search.mask = mask;
		search.foregroundIndex = foregroundIndex;
		search.backgroundIndex = backgroundIndex;
	}
}

/**
 * Render ANSI quadrant cells.
 *
 * @param source - The composed scene, two samples per cell along each axis
 * @param settings - Palette and dithering
 * @param target - The cells to write
 * @throws RangeError when `source` is not exactly twice the grid's size along each axis
 */
export function renderAnsiQuadrants(source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer): void {
	if (source.width !== target.columns * 2 || source.height !== target.rows * 2) {
		throw new RangeError(
			`renderAnsiQuadrants: a ${String(target.columns)}×${String(target.rows)} grid needs ${String(target.columns * 2)}×${String(target.rows * 2)} samples, got ${String(source.width)}×${String(source.height)}.`,
		);
	}
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const search: CellSearch = {
		backgroundIndex: 0,
		bestError: 0,
		blues: new Float64Array(QUADRANTS),
		foregroundIndex: 0,
		greens: new Float64Array(QUADRANTS),
		mask: 0,
		reds: new Float64Array(QUADRANTS),
	};

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			for (let quadrant = 0; quadrant < QUADRANTS; quadrant += 1) {
				const sampleX = column * 2 + (quadrant & 1);
				const sampleY = row * 2 + (quadrant >>> 1);
				const offset = (sampleY * source.width + sampleX) * 3;
				const dither = intensity === 0 ? 0 : bayerOffset(sampleX, sampleY, intensity);

				search.reds[quadrant] = (source.data[offset] as number) + dither;
				search.greens[quadrant] = (source.data[offset + 1] as number) + dither;
				search.blues[quadrant] = (source.data[offset + 2] as number) + dither;
			}
			search.bestError = Number.POSITIVE_INFINITY;
			for (let mask = 0; mask < DISTINCT_SPLITS; mask += 1) {
				trySplit(search, palette, mask);
			}
			const cell = row * target.columns + column;
			const foreground = palette.colors[search.foregroundIndex] as number;
			const background = palette.colors[search.backgroundIndex] as number;

			target.glyphIndices[cell] = foreground === background ? 0 : search.mask;
			target.foregroundColors[cell] = foreground;
			target.backgroundColors[cell] = background;
			target.flags[cell] = 0;
		}
	}
}
