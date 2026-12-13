/**
 * `@glyphz/core/renderers/unfiltered`: the unfiltered presentation mode.
 *
 * @remarks
 * Each cell is one solid square in the scene's own color, the mean of its 2 × 2 samples rounded to
 * whole 0–255 values. No palette, no dithering: the reference the other modes are judged against.
 * Mapping `native`.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZRenderingStrategy } from '../GlyphZRenderingStrategy.js';

import { GLYPHZ_SOLID_GLYPHS } from '../../glyphs/GlyphZGlyphSet.js';
import { assertSampleSize, cellMean, type GlyphZMeanColor, writeCell } from '../shared/cellSampling.js';

/**
 * Render unfiltered cells.
 *
 * @param source - The composed scene, two samples per cell each way
 * @param _settings - Unused: unfiltered takes no palette or dithering
 * @param target - The cells to write
 * @throws RangeError when `source` does not match the grid
 */
export function renderUnfiltered(source: GlyphZSampleBuffer, _settings: unknown, target: GlyphZCellBuffer): void {
	assertSampleSize('renderUnfiltered', source, target, 2, 2);
	const mean: GlyphZMeanColor = { blue: 0, green: 0, red: 0 };

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			cellMean(source, column, row, 2, 2, mean);
			const color = (Math.round(mean.red) << 16) | (Math.round(mean.green) << 8) | Math.round(mean.blue);

			writeCell(target, row * target.columns + column, 0, true, color, color);
		}
	}
}

/** The unfiltered rendering strategy. */
export const GLYPHZ_UNFILTERED_STRATEGY: GlyphZRenderingStrategy = Object.freeze({
	glyphs: GLYPHZ_SOLID_GLYPHS,
	mappings: Object.freeze(['native'] as const),
	presentation: 'unfiltered',
	render: renderUnfiltered,
	samplesPerCell: Object.freeze({ x: 2, y: 2 }),
});
