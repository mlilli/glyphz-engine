/**
 * Mapping cells to glyphs from a glyph set, for the character presentations (ASCII, binary, custom).
 *
 * @remarks
 * Two mappings:
 *
 * - **Ramp.** A glyph per cell by brightness: the cell's mean luma picks a step on a ramp of glyphs
 *   ordered from least to most coverage. Dark cells get sparse glyphs, bright ones dense glyphs.
 * - **Spatial.** The glyph whose shape best matches the cell: each candidate's coverage over the
 *   cell's sample grid is compared with the samples' brightness, and the smallest sum of squared
 *   differences wins. Brightness is scaled so a uniformly white cell matches the densest candidate.
 *
 * Either way the glyph is drawn in the palette color nearest the cell's mean, on the palette's
 * darkest color, as text on a terminal is. Ordered dithering offsets brightness (and the color
 * search) by the Bayer threshold at the cell, or for spatial matching at each sample.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import type { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import type { GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { bayerOffset } from '../../dithering/bayer.js';
import { glyphCoverage, glyphCoverageGrid, type GlyphZGlyphSet } from '../../glyphs/GlyphZGlyphSet.js';
import { assertSampleSize, cellMean, darkestIndex, type GlyphZMeanColor, luma, writeCell } from './cellSampling.js';

/** A brightness ramp over a glyph set. */
export interface GlyphZGlyphRamp {
	/** Whether each step's glyph is blank. */
	readonly blank: Uint8Array;
	/** Glyph indices from least to most coverage. */
	readonly glyphs: Uint16Array;
}

/** Spatial-matching candidates over a glyph set. */
export interface GlyphZSpatialTable {
	/** Whether each candidate is blank. */
	readonly blank: Uint8Array;
	/** Candidate glyph indices. */
	readonly candidates: Uint16Array;
	/** Each candidate's coverage over the sample grid, `candidates × columns × rows`. */
	readonly coverage: Float64Array;
	/** Sample grid across. */
	readonly columns: number;
	/** Sample grid down. */
	readonly rows: number;
	/** The densest candidate's mean coverage: what a white sample maps to. */
	readonly scale: number;
}

/**
 * Check glyph indices are in a set.
 *
 * @param name - The caller, for the message
 * @param set - The glyph set
 * @param glyphs - Indices
 * @throws RangeError for an empty list or an index outside the set
 */
function assertGlyphs(name: string, set: GlyphZGlyphSet, glyphs: readonly number[]): void {
	if (glyphs.length === 0) {
		throw new RangeError(`${name}: needs at least one glyph.`);
	}
	for (const glyph of glyphs) {
		if (!Number.isInteger(glyph) || glyph < 0 || glyph >= set.count) {
			throw new RangeError(`${name}: glyph ${String(glyph)} is not in the '${set.id}' set of ${String(set.count)}.`);
		}
	}
}

/**
 * A ramp over some glyphs of a set, ordered by coverage; equal coverage keeps the given order.
 *
 * @param set - The glyph set
 * @param glyphs - Glyph indices to use
 * @returns The ramp
 * @throws RangeError for an empty list or an index outside the set
 */
export function createGlyphRamp(set: GlyphZGlyphSet, glyphs: readonly number[]): GlyphZGlyphRamp {
	assertGlyphs('createGlyphRamp', set, glyphs);
	const ordered = glyphs.map((glyph, order) => ({ coverage: glyphCoverage(set, glyph), glyph, order })).sort((a, b) => a.coverage - b.coverage || a.order - b.order);

	return Object.freeze({
		blank: Uint8Array.from(ordered, (entry) => (entry.coverage === 0 ? 1 : 0)),
		glyphs: Uint16Array.from(ordered, (entry) => entry.glyph),
	});
}

/**
 * Spatial-matching candidates over some glyphs of a set.
 *
 * @param set - The glyph set
 * @param glyphs - Candidate glyph indices; matching costs one comparison per candidate per sample
 * @param columns - Samples per cell across
 * @param rows - Samples per cell down
 * @returns The table
 * @throws RangeError for an empty list or an index outside the set
 */
export function createSpatialTable(set: GlyphZGlyphSet, glyphs: readonly number[], columns: number, rows: number): GlyphZSpatialTable {
	assertGlyphs('createSpatialTable', set, glyphs);
	const regions = columns * rows;
	const coverage = new Float64Array(glyphs.length * regions);
	let scale = 0;

	glyphs.forEach((glyph, candidate) => {
		coverage.set(glyphCoverageGrid(set, glyph, columns, rows), candidate * regions);
		scale = Math.max(scale, glyphCoverage(set, glyph));
	});

	return Object.freeze({
		blank: Uint8Array.from(glyphs, (glyph) => (glyphCoverage(set, glyph) === 0 ? 1 : 0)),
		candidates: Uint16Array.from(glyphs),
		columns,
		coverage,
		rows,
		scale,
	});
}

/**
 * Render cells by brightness ramp.
 *
 * @param name - The renderer, for messages
 * @param source - The composed scene
 * @param settings - Palette and dithering
 * @param target - The cells to write
 * @param ramp - The ramp
 * @param samplesX - Samples per cell across
 * @param samplesY - Samples per cell down
 * @throws RangeError when `source` does not match the grid
 */
export function renderGlyphRamp(
	name: string,
	source: GlyphZSampleBuffer,
	settings: GlyphZStrategySettings,
	target: GlyphZCellBuffer,
	ramp: GlyphZGlyphRamp,
	samplesX: number,
	samplesY: number,
): void {
	assertSampleSize(name, source, target, samplesX, samplesY);
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const background = palette.colors[darkestIndex(palette)] as number;
	const steps = ramp.glyphs.length - 1;
	const mean: GlyphZMeanColor = { blue: 0, green: 0, red: 0 };

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			cellMean(source, column, row, samplesX, samplesY, mean);
			const dither = intensity === 0 ? 0 : bayerOffset(column, row, intensity);
			const brightness = Math.min(255, Math.max(0, luma(mean.red, mean.green, mean.blue) + dither));
			const step = Math.round((brightness * steps) / 255);
			const foreground = palette.colors[palette.nearestIndex(mean.red + dither, mean.green + dither, mean.blue + dither)] as number;

			writeCell(target, row * target.columns + column, ramp.glyphs[step] as number, ramp.blank[step] === 1, foreground, background);
		}
	}
}

/**
 * Render cells by spatial matching.
 *
 * @param name - The renderer, for messages
 * @param source - The composed scene, `table.columns × table.rows` samples per cell
 * @param settings - Palette and dithering
 * @param target - The cells to write
 * @param table - The candidates
 * @throws RangeError when `source` does not match the grid
 */
export function renderGlyphSpatial(name: string, source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer, table: GlyphZSpatialTable): void {
	const { columns: samplesX, rows: samplesY } = table;

	assertSampleSize(name, source, target, samplesX, samplesY);
	const { palette } = settings;
	const intensity = settings.dithering.algorithm === 'bayer' ? settings.dithering.intensity : 0;
	const background = palette.colors[darkestIndex(palette)] as number;
	const regions = samplesX * samplesY;
	const levels = new Float64Array(regions);
	const mean: GlyphZMeanColor = { blue: 0, green: 0, red: 0 };

	for (let row = 0; row < target.rows; row += 1) {
		for (let column = 0; column < target.columns; column += 1) {
			for (let region = 0; region < regions; region += 1) {
				const x = column * samplesX + (region % samplesX);
				const y = row * samplesY + Math.floor(region / samplesX);
				const offset = (y * source.width + x) * 3;
				const dither = intensity === 0 ? 0 : bayerOffset(x, y, intensity);
				const level = luma(source.data[offset] as number, source.data[offset + 1] as number, source.data[offset + 2] as number) + dither;

				levels[region] = (Math.min(255, Math.max(0, level)) / 255) * table.scale;
			}
			let best = 0;
			let bestError = Number.POSITIVE_INFINITY;

			for (let candidate = 0; candidate < table.candidates.length; candidate += 1) {
				let error = 0;

				for (let region = 0; region < regions; region += 1) {
					const difference = (table.coverage[candidate * regions + region] as number) - (levels[region] as number);

					error += difference * difference;
				}
				if (error < bestError) {
					bestError = error;
					best = candidate;
				}
			}
			cellMean(source, column, row, samplesX, samplesY, mean);
			const dither = intensity === 0 ? 0 : bayerOffset(column, row, intensity);
			const foreground = palette.colors[palette.nearestIndex(mean.red + dither, mean.green + dither, mean.blue + dither)] as number;

			writeCell(target, row * target.columns + column, table.candidates[best] as number, table.blank[best] === 1, foreground, background);
		}
	}
}
