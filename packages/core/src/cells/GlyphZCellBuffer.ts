/**
 * The logical frame: one glyph and two colors per character cell.
 *
 * @remarks
 * Every rendering strategy writes this buffer and every backend draws from it, so it is the unit of
 * the determinism guarantee: the same scene, seed and inputs give the same cells on every run and
 * on every engine. Arrays are contiguous and reused from frame to frame; nothing is allocated per
 * cell. Colors are packed `0xRRGGBB` values. `glyphs` says what shapes the glyph indices stand for.
 *
 * @packageDocumentation
 */

import { GLYPHZ_QUADRANT_GLYPHS, type GlyphZGlyphSet } from '../glyphs/GlyphZGlyphSet.js';
import { FNV1A_OFFSET_BASIS, fnv1aUint32 } from '../random/fnv1a.js';

/** Most columns or rows in one cell buffer. */
export const GLYPHZ_MAX_GRID_SIZE = 4096;

/** A reusable grid of cells. */
export class GlyphZCellBuffer {
	/** Background color per cell, row-major. */
	readonly backgroundColors: Uint32Array;

	/** Grid width in cells. */
	readonly columns: number;

	/** Strategy-specific flags per cell; 0 when unused. */
	readonly flags: Uint8Array;

	/** Foreground color per cell, row-major. */
	readonly foregroundColors: Uint32Array;

	/** Glyph per cell, row-major: an index into {@link GlyphZCellBuffer.glyphs}. For ANSI quadrants, the 4-bit quadrant mask. */
	readonly glyphIndices: Uint16Array;

	/** The glyph set the indices refer to; the scene sets it to its strategy's on every render. */
	glyphs: GlyphZGlyphSet = GLYPHZ_QUADRANT_GLYPHS;

	/** Grid height in cells. */
	readonly rows: number;

	/**
	 * @param columns - Grid width, 1 to {@link GLYPHZ_MAX_GRID_SIZE}
	 * @param rows - Grid height, 1 to {@link GLYPHZ_MAX_GRID_SIZE}
	 * @throws RangeError for a size outside that range
	 */
	constructor(columns: number, rows: number) {
		for (const [label, size] of [
			['columns', columns],
			['rows', rows],
		] as const) {
			if (!Number.isInteger(size) || size < 1 || size > GLYPHZ_MAX_GRID_SIZE) {
				throw new RangeError(`GlyphZCellBuffer: ${label} must be an integer from 1 to ${String(GLYPHZ_MAX_GRID_SIZE)}, got ${String(size)}.`);
			}
		}
		const cells = columns * rows;

		this.columns = columns;
		this.rows = rows;
		this.glyphIndices = new Uint16Array(cells);
		this.foregroundColors = new Uint32Array(cells);
		this.backgroundColors = new Uint32Array(cells);
		this.flags = new Uint8Array(cells);
	}
}

/**
 * Fingerprint a cell buffer: FNV-1a over its size and every cell's glyph, colors and flags.
 *
 * @remarks
 * For tests and diagnostics: two buffers with the same fingerprint almost certainly hold the same
 * frame. Values are hashed as numbers, so the result does not depend on byte order.
 *
 * @param buffer - The buffer
 * @returns Eight lowercase hex digits
 */
export function hashCellBuffer(buffer: GlyphZCellBuffer): string {
	let hash = fnv1aUint32(fnv1aUint32(FNV1A_OFFSET_BASIS, buffer.columns), buffer.rows);

	for (let cell = 0; cell < buffer.glyphIndices.length; cell += 1) {
		hash = fnv1aUint32(hash, buffer.glyphIndices[cell] as number);
		hash = fnv1aUint32(hash, buffer.foregroundColors[cell] as number);
		hash = fnv1aUint32(hash, buffer.backgroundColors[cell] as number);
		hash = fnv1aUint32(hash, buffer.flags[cell] as number);
	}

	return hash.toString(16).padStart(8, '0');
}
