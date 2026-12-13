/**
 * Draws a cell buffer into RGBA pixels.
 *
 * @remarks
 * Each cell is a `cellSize`-pixel square showing its glyph from the buffer's glyph set
 * (`GlyphZCellBuffer.glyphs`): foreground where the glyph is set, background elsewhere. No font is
 * involved, so there are no gaps between cells.
 *
 * How a glyph's bitmap meets the cell depends on the set's sampling. `crisp` sets snap each pixel
 * to one bit, so ANSI quadrants stay hard-edged with no antialiasing; with an odd `cellSize` the
 * left column and top row of quadrants get the smaller half. `coverage` sets blend each pixel by
 * the share of it the glyph covers, so letters and dots keep their weight in cells smaller than
 * their bitmaps. Both use integer and IEEE arithmetic only, so a frame is the same on every engine.
 *
 * Pure: it writes an `ImageData`-shaped target and touches no canvas, so it runs anywhere.
 *
 * @packageDocumentation
 */

import { type GlyphZCellBuffer, type GlyphZGlyphSet, type GlyphZImage } from '@glyphz/core';

/** Smallest and largest cell size. */
const MIN_CELL_SIZE = 2;
const MAX_CELL_SIZE = 64;

/** Each glyph's pixel coverage at one cell size, 0–255, `count × cellSize × cellSize`. */
interface GlyphTable {
	readonly cellSize: number;
	readonly coverage: Uint8Array;
}

/** The last table built for each glyph set. */
const tables = new WeakMap<GlyphZGlyphSet, GlyphTable>();

/**
 * The pixel size of a cell buffer drawn at `cellSize`.
 *
 * @param buffer - The cells
 * @param cellSize - Pixels per cell side
 * @returns Width and height in pixels
 */
export function rasterSize(buffer: GlyphZCellBuffer, cellSize: number): { readonly height: number; readonly width: number } {
	return { height: buffer.rows * cellSize, width: buffer.columns * cellSize };
}

/**
 * Length of the overlap of two half-open ranges.
 *
 * @param start1 - Start of the first
 * @param end1 - End of the first
 * @param start2 - Start of the second
 * @param end2 - End of the second
 * @returns The overlap; 0 when they do not meet
 */
function overlap(start1: number, end1: number, start2: number, end2: number): number {
	return Math.max(0, Math.min(end1, end2) - Math.max(start1, start2));
}

/**
 * Build a glyph set's coverage table for one cell size.
 *
 * @param set - The glyph set
 * @param cellSize - Pixels per cell side
 * @returns The table
 */
function buildTable(set: GlyphZGlyphSet, cellSize: number): GlyphTable {
	const { count, height, width } = set;
	const coverage = new Uint8Array(count * cellSize * cellSize);

	for (let glyph = 0; glyph < count; glyph += 1) {
		const bits = glyph * width * height;

		for (let y = 0; y < cellSize; y += 1) {
			for (let x = 0; x < cellSize; x += 1) {
				let value = 0;

				if (set.sampling === 'crisp') {
					// Snap to one bit; the smaller share of an uneven split goes to the left and top.
					const bitX = Math.floor(((x + 1) * width - 1) / cellSize);
					const bitY = Math.floor(((y + 1) * height - 1) / cellSize);

					value = set.bits[bits + bitY * width + bitX] === 1 ? 255 : 0;
				} else {
					// Pixel x spans [x × width, (x + 1) × width) and bit b spans [b × cellSize, (b + 1) × cellSize) in the same units.
					let covered = 0;

					for (let bitY = 0; bitY < height; bitY += 1) {
						const spanY = overlap(y * height, (y + 1) * height, bitY * cellSize, (bitY + 1) * cellSize);

						for (let bitX = 0; bitX < width && spanY > 0; bitX += 1) {
							if (set.bits[bits + bitY * width + bitX] === 1) {
								covered += spanY * overlap(x * width, (x + 1) * width, bitX * cellSize, (bitX + 1) * cellSize);
							}
						}
					}
					value = Math.round((covered * 255) / (width * height));
				}
				coverage[(glyph * cellSize + y) * cellSize + x] = value;
			}
		}
	}

	return { cellSize, coverage };
}

/**
 * A glyph set's coverage table for a cell size, from cache when the size is unchanged.
 *
 * @param set - The glyph set
 * @param cellSize - Pixels per cell side
 * @returns The table's coverage values
 */
function coverageFor(set: GlyphZGlyphSet, cellSize: number): Uint8Array {
	let table = tables.get(set);

	if (table?.cellSize !== cellSize) {
		table = buildTable(set, cellSize);
		tables.set(set, table);
	}

	return table.coverage;
}

/**
 * Draw cells into an RGBA image.
 *
 * @param buffer - The cells, glyphs from `buffer.glyphs`
 * @param cellSize - Pixels per cell side, an integer from 2 to 64
 * @param target - The image to fill, exactly {@link rasterSize} pixels; every pixel is written opaque
 * @throws RangeError for a cell size outside that range or a target of the wrong size
 */
export function rasterizeCells(buffer: GlyphZCellBuffer, cellSize: number, target: GlyphZImage): void {
	if (!Number.isInteger(cellSize) || cellSize < MIN_CELL_SIZE || cellSize > MAX_CELL_SIZE) {
		throw new RangeError(`rasterizeCells: cellSize must be an integer from ${String(MIN_CELL_SIZE)} to ${String(MAX_CELL_SIZE)}, got ${String(cellSize)}.`);
	}
	const size = rasterSize(buffer, cellSize);

	if (target.width !== size.width || target.height !== size.height) {
		throw new RangeError(
			`rasterizeCells: a ${String(buffer.columns)}×${String(buffer.rows)} grid at ${String(cellSize)} px needs ${String(size.width)}×${String(size.height)} pixels, got ${String(target.width)}×${String(target.height)}.`,
		);
	}
	const coverage = coverageFor(buffer.glyphs, cellSize);
	const { data } = target;

	for (let row = 0; row < buffer.rows; row += 1) {
		for (let pixelRow = 0; pixelRow < cellSize; pixelRow += 1) {
			const lineStart = (row * cellSize + pixelRow) * target.width;

			for (let column = 0; column < buffer.columns; column += 1) {
				const cell = row * buffer.columns + column;
				const foreground = buffer.foregroundColors[cell] as number;
				const background = buffer.backgroundColors[cell] as number;
				const glyphRow = ((buffer.glyphIndices[cell] as number) * cellSize + pixelRow) * cellSize;
				let offset = (lineStart + column * cellSize) * 4;

				for (let pixel = 0; pixel < cellSize; pixel += 1) {
					const weight = coverage[glyphRow + pixel] as number;
					const color = weight === 255 ? foreground : background;

					if (weight === 0 || weight === 255) {
						data[offset] = color >>> 16;
						data[offset + 1] = (color >>> 8) & 0xff;
						data[offset + 2] = color & 0xff;
					} else {
						const rest = 255 - weight;

						data[offset] = Math.floor(((background >>> 16) * rest + (foreground >>> 16) * weight + 127) / 255);
						data[offset + 1] = Math.floor((((background >>> 8) & 0xff) * rest + ((foreground >>> 8) & 0xff) * weight + 127) / 255);
						data[offset + 2] = Math.floor(((background & 0xff) * rest + (foreground & 0xff) * weight + 127) / 255);
					}
					data[offset + 3] = 255;
					offset += 4;
				}
			}
		}
	}
}
