/**
 * `@glyphz/core/renderers/pixel`: the pixel-art presentation mode.
 *
 * @remarks
 * Each cell is one solid square in the palette color nearest the mean of its 2 × 2 samples; with
 * ordered dithering, that search is offset by the Bayer threshold at the cell. Mapping `nearest`.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZRenderingStrategy, GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { bayerOffset } from '../../dithering/bayer.js';
import { GLYPHZ_SOLID_GLYPHS } from '../../glyphs/GlyphZGlyphSet.js';
import { assertSampleSize, cellMean, type GlyphZMeanColor, writeCell } from '../shared/cellSampling.js';

/**
 * Render pixel-art cells.
 *
 * @param source - The composed scene, two samples per cell each way
 * @param settings - Palette and dithering
 * @param target - The cells to write
 * @throws RangeError when `source` does not match the grid
 */
export function renderPixels(source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer): void {
	assertSampleSize('renderPixels', source, target, 2, 2);
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const mean: GlyphZMeanColor = { blue: 0, green: 0, red: 0 };

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			cellMean(source, column, row, 2, 2, mean);
			const dither = intensity === 0 ? 0 : bayerOffset(column, row, intensity);
			const color = palette.colors[palette.nearestIndex(mean.red + dither, mean.green + dither, mean.blue + dither)] as number;

			writeCell(target, row * target.columns + column, 0, true, color, color);
		}
	}
}

/** The pixel-art rendering strategy. */
export const GLYPHZ_PIXEL_STRATEGY: GlyphZRenderingStrategy = Object.freeze({
	glyphs: GLYPHZ_SOLID_GLYPHS,
	mappings: Object.freeze(['nearest'] as const),
	presentation: 'pixel',
	render: renderPixels,
	samplesPerCell: Object.freeze({ x: 2, y: 2 }),
});
