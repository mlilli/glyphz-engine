/**
 * `@glyphz/core/renderers/binary`: the binary/code presentation mode.
 *
 * @remarks
 * Cells are characters of the built-in font. Mapping `bits` (the default) writes a `0` or `1`
 * wherever the cell's strongest channel passes a threshold, so a vivid color counts as lit, and
 * leaves darker cells blank; which digit a
 * cell shows is fixed by its position, so the pattern does not shimmer. Mapping `hex` picks a
 * hexadecimal digit by brightness. Two samples per cell each way.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZRenderingStrategy, GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { bayerOffset } from '../../dithering/bayer.js';
import { FNV1A_OFFSET_BASIS, fnv1aUint32 } from '../../random/fnv1a.js';
import { assertSampleSize, cellMean, darkestIndex, type GlyphZMeanColor, strongest, writeCell } from '../shared/cellSampling.js';
import { fontGlyphs, GLYPHZ_FONT_GLYPHS } from '../shared/fontGlyphs.js';
import { createGlyphRamp, renderGlyphRamp } from '../shared/glyphMapping.js';

/** A cell's strongest channel, 0–255, below which `bits` leaves it blank. */
export const GLYPHZ_BINARY_THRESHOLD = 48;

/** Samples per cell along each axis. */
const SAMPLES = 2;

const [ZERO, ONE] = fontGlyphs('01') as [number, number];

const HEX = createGlyphRamp(GLYPHZ_FONT_GLYPHS, fontGlyphs(' 0123456789ABCDEF'));

/**
 * Render the `bits` mapping.
 *
 * @param source - The composed scene, two samples per cell each way
 * @param settings - Palette and dithering
 * @param target - The cells to write
 * @throws RangeError when `source` does not match the grid
 */
export function renderBinaryBits(source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer): void {
	assertSampleSize('renderBinaryBits', source, target, SAMPLES, SAMPLES);
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const background = palette.colors[darkestIndex(palette)] as number;
	const mean: GlyphZMeanColor = { blue: 0, green: 0, red: 0 };

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			cellMean(source, column, row, SAMPLES, SAMPLES, mean);
			const dither = intensity === 0 ? 0 : bayerOffset(column, row, intensity);
			const isDark = strongest(mean.red, mean.green, mean.blue) + dither < GLYPHZ_BINARY_THRESHOLD;
			const digit = (fnv1aUint32(fnv1aUint32(FNV1A_OFFSET_BASIS, column), row) & 1) === 1 ? ONE : ZERO;
			const foreground = palette.colors[palette.nearestIndex(mean.red + dither, mean.green + dither, mean.blue + dither)] as number;

			writeCell(target, row * target.columns + column, digit, isDark, foreground, background);
		}
	}
}

/** The binary rendering strategy. */
export const GLYPHZ_BINARY_STRATEGY: GlyphZRenderingStrategy = Object.freeze<GlyphZRenderingStrategy>({
	glyphs: GLYPHZ_FONT_GLYPHS,
	mappings: Object.freeze(['bits', 'hex'] as const),
	presentation: 'binary',
	render: (source, settings, target) => {
		if (settings.mapping === 'hex') {
			renderGlyphRamp('GLYPHZ_BINARY_STRATEGY', source, settings, target, HEX, SAMPLES, SAMPLES);
		} else {
			renderBinaryBits(source, settings, target);
		}
	},
	samplesPerCell: Object.freeze({ x: SAMPLES, y: SAMPLES }),
});
