import { describe, expect, it } from 'vitest';

import type { GlyphZStrategySettings } from '../GlyphZRenderingStrategy.js';

import { GlyphZCellBuffer } from '../../cells/GlyphZCellBuffer.js';
import { colorDistanceSquared, GLYPHZ_ANSI16_COLORS, GlyphZPalette } from '../../color/GlyphZPalette.js';
import { bayerOffset } from '../../dithering/bayer.js';
import { GlyphZSampleBuffer } from '../../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../../random/GlyphZRandom.js';
import { GLYPHZ_ANSI_STRATEGY, renderAnsiQuadrants } from './index.js';

const ANSI16 = new GlyphZPalette(GLYPHZ_ANSI16_COLORS);

const settings = (palette = ANSI16, intensity = 0): GlyphZStrategySettings => ({
	dithering: { algorithm: intensity === 0 ? 'none' : 'bayer', intensity },
	mapping: 'quadrant',
	palette,
});

/** Paint one cell's four quadrants (row-major) into a sample buffer. */
const paintCell = (buffer: GlyphZSampleBuffer, column: number, row: number, colors: readonly number[]): void => {
	colors.forEach((color, quadrant) => {
		const offset = ((row * 2 + (quadrant >>> 1)) * buffer.width + column * 2 + (quadrant & 1)) * 3;

		buffer.data[offset] = color >>> 16;
		buffer.data[offset + 1] = (color >>> 8) & 0xff;
		buffer.data[offset + 2] = color & 0xff;
	});
};

/** The colors a cell reconstructs, per quadrant. */
const reconstruct = (cells: GlyphZCellBuffer, cell: number): number[] =>
	[0, 1, 2, 3].map((quadrant) =>
		(((cells.glyphIndices[cell] as number) >>> quadrant) & 1) === 1 ? (cells.foregroundColors[cell] as number) : (cells.backgroundColors[cell] as number),
	);

/** Exhaustive reference: the least error over every mask and every pair of palette colors. */
const referenceError = (palette: GlyphZPalette, quadrants: readonly number[]): number => {
	let best = Number.POSITIVE_INFINITY;

	for (let mask = 0; mask < 16; mask += 1) {
		for (let foreground = 0; foreground < palette.colors.length; foreground += 1) {
			for (let background = 0; background < palette.colors.length; background += 1) {
				let error = 0;

				quadrants.forEach((color, quadrant) => {
					const index = ((mask >>> quadrant) & 1) === 1 ? foreground : background;

					error += colorDistanceSquared(
						color >>> 16,
						(color >>> 8) & 0xff,
						color & 0xff,
						palette.reds[index] as number,
						palette.greens[index] as number,
						palette.blues[index] as number,
					);
				});
				best = Math.min(best, error);
			}
		}
	}

	return best;
};

const errorOf = (quadrants: readonly number[], reconstructed: readonly number[]): number =>
	quadrants.reduce((sum, color, quadrant) => {
		const rebuilt = reconstructed[quadrant] as number;

		return sum + colorDistanceSquared(color >>> 16, (color >>> 8) & 0xff, color & 0xff, rebuilt >>> 16, (rebuilt >>> 8) & 0xff, rebuilt & 0xff);
	}, 0);

describe('GLYPHZ_ANSI_STRATEGY', () => {
	it('describes the quadrant mapping', () => {
		expect(GLYPHZ_ANSI_STRATEGY.presentation).toBe('ansi');
		expect(GLYPHZ_ANSI_STRATEGY.mappings).toEqual(['quadrant']);
		expect(GLYPHZ_ANSI_STRATEGY.samplesPerCell).toEqual({ x: 2, y: 2 });
		expect(GLYPHZ_ANSI_STRATEGY.render).toBe(renderAnsiQuadrants);
	});
});

describe('renderAnsiQuadrants', () => {
	// Every one of the 16 two-color quadrant patterns, white on blue, in one 16-cell row.
	it('reconstructs all 16 masks exactly, in canonical form', () => {
		const white = 0xff_ff_ff;
		const blue = 0x00_00_80;
		const source = new GlyphZSampleBuffer(32, 2);
		const cells = new GlyphZCellBuffer(16, 1);

		for (let mask = 0; mask < 16; mask += 1) {
			paintCell(
				source,
				mask,
				0,
				[0, 1, 2, 3].map((quadrant) => (((mask >>> quadrant) & 1) === 1 ? white : blue)),
			);
		}
		renderAnsiQuadrants(source, settings(), cells);
		for (let mask = 0; mask < 16; mask += 1) {
			const expected = [0, 1, 2, 3].map((quadrant) => (((mask >>> quadrant) & 1) === 1 ? white : blue));

			expect(reconstruct(cells, mask)).toEqual(expected);
			expect(cells.glyphIndices[mask]).toBeLessThan(8);
			expect(cells.flags[mask]).toBe(0);
		}
		// A solid cell is mask 0 with equal colors; a mask and its complement encode the same picture.
		expect([cells.glyphIndices[0], cells.foregroundColors[0], cells.backgroundColors[0]]).toEqual([0, blue, blue]);
		expect([cells.glyphIndices[15], cells.foregroundColors[15], cells.backgroundColors[15]]).toEqual([0, white, white]);
		expect([cells.glyphIndices[9], cells.foregroundColors[9], cells.backgroundColors[9]]).toEqual([6, blue, white]);
		expect([cells.glyphIndices[6], cells.foregroundColors[6], cells.backgroundColors[6]]).toEqual([6, white, blue]);
	});

	it('matches the exhaustive reference on two-color cells of any palette pair', () => {
		const source = new GlyphZSampleBuffer(2, 2);
		const cells = new GlyphZCellBuffer(1, 1);
		const random = new GlyphZRandom(7);

		for (let trial = 0; trial < 200; trial += 1) {
			const first = ANSI16.colors[random.nextInt(16)] as number;
			const second = ANSI16.colors[random.nextInt(16)] as number;
			const mask = random.nextInt(16);
			const quadrants = [0, 1, 2, 3].map((quadrant) => (((mask >>> quadrant) & 1) === 1 ? first : second));

			paintCell(source, 0, 0, quadrants);
			renderAnsiQuadrants(source, settings(), cells);
			expect(reconstruct(cells, 0)).toEqual(quadrants);
		}
	});

	it('stays close to the exhaustive reference on arbitrary colors', () => {
		const palette = new GlyphZPalette(['#000000', '#1d2b53', '#7e2553', '#008751', '#ab5236', '#5f574f', '#c2c3c7', '#fff1e8']);
		const source = new GlyphZSampleBuffer(2, 2);
		const cells = new GlyphZCellBuffer(1, 1);
		const random = new GlyphZRandom(11);
		let exact = 0;

		for (let trial = 0; trial < 300; trial += 1) {
			const quadrants = [0, 1, 2, 3].map(() => random.nextInt(0x1_00_00_00));

			paintCell(source, 0, 0, quadrants);
			renderAnsiQuadrants(source, settings(palette), cells);
			const reference = referenceError(palette, quadrants);
			const error = errorOf(quadrants, reconstruct(cells, 0));

			expect(error).toBeGreaterThanOrEqual(reference - 1e-6);
			expect(error).toBeLessThanOrEqual(reference * 2 + 1e-6);
			exact += error <= reference + 1e-6 ? 1 : 0;
		}
		// The mean-and-quantize search finds the optimum for most cells.
		expect(exact).toBeGreaterThan(200);
	});

	it('only ever uses palette colors', () => {
		const palette = new GlyphZPalette(['#102030', '#e0d0c0', '#40a040']);
		const source = new GlyphZSampleBuffer(8, 8);
		const cells = new GlyphZCellBuffer(4, 4);
		const random = new GlyphZRandom(3);

		source.data.forEach((_value, index) => {
			source.data[index] = random.nextInt(256);
		});
		renderAnsiQuadrants(source, settings(palette, 0.6), cells);
		const allowed = new Set(palette.colors);

		expect([...cells.foregroundColors, ...cells.backgroundColors].every((color) => allowed.has(color))).toBe(true);
	});

	it('dithers a flat mid-tone into a stable pattern anchored to the grid', () => {
		const palette = new GlyphZPalette(['#000000', '#ffffff']);
		const source = new GlyphZSampleBuffer(8, 8);
		const first = new GlyphZCellBuffer(4, 4);
		const second = new GlyphZCellBuffer(4, 4);

		source.fill(0x80_80_80);
		renderAnsiQuadrants(source, settings(palette, 1), first);
		renderAnsiQuadrants(source, settings(palette, 1), second);
		expect(second).toEqual(first);
		// Bayer thresholds split the flat tone into a mix of black and white quadrants.
		const quadrantColors = Array.from({ length: 16 }, (_unused, cell) => reconstruct(first, cell)).flat();
		const whites = quadrantColors.filter((color) => color === 0xff_ff_ff).length;

		expect(whites).toBeGreaterThan(16);
		expect(whites).toBeLessThan(48);
		// The pattern follows the 4×4 threshold tile: cells two apart repeat.
		expect(reconstruct(first, 0)).toEqual(reconstruct(first, 2));
		expect(reconstruct(first, 0)).toEqual(reconstruct(first, 8));

		// Without dithering the same tone is flat.
		const flat = new GlyphZCellBuffer(4, 4);

		renderAnsiQuadrants(source, settings(palette, 0), flat);
		expect(new Set(flat.backgroundColors).size).toBe(1);
		expect(flat.glyphIndices.every((mask) => mask === 0)).toBe(true);
		expect(bayerOffset(0, 0, 1)).toBeLessThan(0);
	});

	it('ignores the intensity when the algorithm is none', () => {
		const palette = new GlyphZPalette(['#000000', '#ffffff']);
		const source = new GlyphZSampleBuffer(2, 2);
		const cells = new GlyphZCellBuffer(1, 1);

		source.fill(0x80_80_80);
		renderAnsiQuadrants(source, { ...settings(palette), dithering: { algorithm: 'none', intensity: 1 } }, cells);
		expect(cells.glyphIndices[0]).toBe(0);
	});

	it('rejects a source of the wrong size', () => {
		expect(() => renderAnsiQuadrants(new GlyphZSampleBuffer(4, 2), settings(), new GlyphZCellBuffer(2, 2))).toThrow(
			'a 2×2 grid needs 4×4 samples, got 4×2',
		);
		expect(() => renderAnsiQuadrants(new GlyphZSampleBuffer(2, 4), settings(), new GlyphZCellBuffer(2, 2))).toThrow(RangeError);
	});
});
