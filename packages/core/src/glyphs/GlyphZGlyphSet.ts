/**
 * Glyph sets: the shapes a cell's glyph index stands for.
 *
 * @remarks
 * A glyph set is a stack of small 1-bit bitmaps, one per glyph, all `width` by `height`. A set bit
 * is drawn in the cell's foreground color, a clear one in its background color. Backends scale a
 * glyph to the cell: `crisp` sets (ANSI quadrants) snap each pixel to one bit, so blocks stay
 * hard-edged; `coverage` sets (letters, dots) weigh every pixel by the share of it the glyph
 * covers, so a glyph keeps its weight when a cell is smaller than the bitmap.
 *
 * Strategies name the set their glyph indices refer to (`GlyphZRenderingStrategy.glyphs`), and the
 * scene stamps it on every cell buffer it renders, so a backend never has to know the presentation.
 *
 * @packageDocumentation
 */

/** How a backend scales a glyph's bitmap to a cell. */
export type GlyphZGlyphSampling = 'coverage' | 'crisp';

/** A set of 1-bit glyph bitmaps. */
export interface GlyphZGlyphSet {
	/** Bits, `count × height × width`, glyph by glyph, row-major; 1 is foreground. */
	readonly bits: Uint8Array;
	/** Number of glyphs. */
	readonly count: number;
	/** Bitmap height in bits. */
	readonly height: number;
	/** A name for diagnostics and caching. */
	readonly id: string;
	readonly sampling: GlyphZGlyphSampling;
	/** Bitmap width in bits. */
	readonly width: number;
}

/** What {@link createGlyphSet} needs. */
export interface GlyphZGlyphSetDefinition {
	readonly id: string;
	readonly count: number;
	readonly height: number;
	/** Whether bit (`x`, `y`) of glyph `glyph` is foreground. */
	readonly isSet: (glyph: number, x: number, y: number) => boolean;
	readonly sampling: GlyphZGlyphSampling;
	readonly width: number;
}

/** Largest bitmap side. */
const MAX_SIDE = 64;

/** Most glyphs in one set. */
const MAX_GLYPHS = 4096;

/**
 * Build a glyph set.
 *
 * @param definition - Size, sampling and a function that says which bits are set
 * @returns A frozen set
 * @throws RangeError for a side outside 1–64 or a count outside 1–4096
 */
export function createGlyphSet(definition: GlyphZGlyphSetDefinition): GlyphZGlyphSet {
	const { count, height, width } = definition;

	for (const [label, value, max] of [
		['width', width, MAX_SIDE],
		['height', height, MAX_SIDE],
		['count', count, MAX_GLYPHS],
	] as const) {
		if (!Number.isInteger(value) || value < 1 || value > max) {
			throw new RangeError(`createGlyphSet: ${label} must be an integer from 1 to ${String(max)}, got ${String(value)}.`);
		}
	}
	const bits = new Uint8Array(count * width * height);

	for (let glyph = 0; glyph < count; glyph += 1) {
		for (let y = 0; y < height; y += 1) {
			for (let x = 0; x < width; x += 1) {
				bits[(glyph * height + y) * width + x] = definition.isSet(glyph, x, y) ? 1 : 0;
			}
		}
	}

	return Object.freeze({ bits, count, height, id: definition.id, sampling: definition.sampling, width });
}

/**
 * The share of a glyph's bitmap that is set.
 *
 * @param set - The glyph set
 * @param glyph - A glyph index
 * @returns 0 (blank) to 1 (solid)
 */
export function glyphCoverage(set: GlyphZGlyphSet, glyph: number): number {
	const size = set.width * set.height;
	let lit = 0;

	for (let bit = glyph * size; bit < (glyph + 1) * size; bit += 1) {
		lit += set.bits[bit] as number;
	}

	return lit / size;
}

/**
 * A glyph's coverage over a coarse grid: the share of each of `columns × rows` equal regions that is set.
 *
 * @remarks
 * Regions are measured by area, so a bitmap side need not divide evenly by the grid. Used by
 * strategies that match a glyph's shape to a cell's samples.
 *
 * @param set - The glyph set
 * @param glyph - A glyph index
 * @param columns - Regions across
 * @param rows - Regions down
 * @returns `columns × rows` values from 0 to 1, row-major
 */
export function glyphCoverageGrid(set: GlyphZGlyphSet, glyph: number, columns: number, rows: number): Float64Array {
	const grid = new Float64Array(columns * rows);
	const base = glyph * set.width * set.height;

	for (let region = 0; region < grid.length; region += 1) {
		const column = region % columns;
		const row = Math.floor(region / columns);
		let covered = 0;

		for (let y = 0; y < set.height; y += 1) {
			const overlapY = overlap(y * rows, (y + 1) * rows, row * set.height, (row + 1) * set.height);

			for (let x = 0; x < set.width && overlapY > 0; x += 1) {
				if (set.bits[base + y * set.width + x] === 1) {
					covered += overlapY * overlap(x * columns, (x + 1) * columns, column * set.width, (column + 1) * set.width);
				}
			}
		}
		// Positions are scaled by the grid (x by columns, y by rows), so a region spans width × height scaled units.
		grid[region] = covered / (set.width * set.height);
	}

	return grid;
}

/**
 * Length of the overlap of two half-open ranges.
 *
 * @param start1 - Start of the first range
 * @param end1 - End of the first range
 * @param start2 - Start of the second range
 * @param end2 - End of the second range
 * @returns The overlap, 0 when they do not meet
 */
export function overlap(start1: number, end1: number, start2: number, end2: number): number {
	return Math.max(0, Math.min(end1, end2) - Math.max(start1, start2));
}

/** ANSI quadrant masks: 16 glyphs of 2 × 2 bits, glyph index = mask, bit `i` = quadrant `i` in row-major order. */
export const GLYPHZ_QUADRANT_GLYPHS: GlyphZGlyphSet = createGlyphSet({
	count: 16,
	height: 2,
	id: 'quadrant',
	isSet: (glyph, x, y) => ((glyph >>> (y * 2 + x)) & 1) === 1,
	sampling: 'crisp',
	width: 2,
});

/** One blank glyph: every cell is its background color. For presentations with one color per cell. */
export const GLYPHZ_SOLID_GLYPHS: GlyphZGlyphSet = createGlyphSet({
	count: 1,
	height: 1,
	id: 'solid',
	isSet: () => false,
	sampling: 'crisp',
	width: 1,
});
