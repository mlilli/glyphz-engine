/**
 * Ordered (Bayer) dithering.
 *
 * @remarks
 * The threshold pattern is anchored to the sample grid, not to time, so a still image never
 * shimmers from frame to frame. The offset is in absolute 0–255 channel units, so a given
 * intensity looks the same at any resolution and with any palette.
 *
 * @packageDocumentation
 */

/** The 4×4 Bayer threshold matrix, row-major, values 0–15. */
export const GLYPHZ_BAYER_4X4: readonly number[] = Object.freeze([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5]);

/** The largest offset, in channel units, at intensity 1: half of it each way. */
export const GLYPHZ_DITHER_AMPLITUDE = 64;

/**
 * The ordered-dither offset for a sample.
 *
 * @param x - The sample's column in the grid
 * @param y - The sample's row in the grid
 * @param intensity - Dither strength, 0–1
 * @returns An offset to add to each channel, between `-amplitude / 2` and `amplitude / 2` scaled by intensity
 */
export function bayerOffset(x: number, y: number, intensity: number): number {
	const threshold = GLYPHZ_BAYER_4X4[((y & 3) << 2) | (x & 3)] as number;

	return ((threshold + 0.5) / 16 - 0.5) * GLYPHZ_DITHER_AMPLITUDE * intensity;
}
