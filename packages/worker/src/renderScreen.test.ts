import { createImage, type GlyphZImage, type GlyphZOverlay } from '@glyphz/core';
import { describe, expect, it } from 'vitest';

import { invertMatrix, renderScreen, squareToQuad } from './renderScreen.js';

/** An opaque image filled with one gray level. */
const gray = (width: number, height: number, level: number): GlyphZImage => {
	const image = createImage(width, height);

	for (let offset = 0; offset < image.data.length; offset += 4) {
		image.data.set([level, level, level, 255], offset);
	}

	return image;
};

const at = (image: GlyphZImage, x: number, y: number): number[] => [...image.data.subarray((y * image.width + x) * 4, (y * image.width + x) * 4 + 4)];

const apply = (matrix: readonly number[], u: number, v: number): number[] => {
	const [a, b, c, d, e, f, g, h, i] = matrix as [number, number, number, number, number, number, number, number, number];
	const w = g * u + h * v + i;

	return [(a * u + b * v + c) / w, (d * u + e * v + f) / w];
};

const screen = (overlay: Partial<GlyphZOverlay>, size = 40, image = gray(10, 10, 200)): GlyphZImage => renderScreen({ image, ...overlay }, size, size);

describe('squareToQuad and invertMatrix', () => {
	it('map the unit square onto a parallelogram and a perspective quad, and back', () => {
		const parallelogram = squareToQuad([
			[10, 0],
			[30, 0],
			[40, 20],
			[20, 20],
		]);
		const perspective = squareToQuad([
			[0, 2],
			[40, 0],
			[38, 40],
			[1, 37],
		]);

		expect(apply(parallelogram, 1, 1)).toEqual([40, 20]);
		for (const [u, v, x, y] of [
			[0, 0, 0, 2],
			[1, 0, 40, 0],
			[1, 1, 38, 40],
			[0, 1, 1, 37],
		] as const) {
			const [px, py] = apply(perspective, u, v) as [number, number];

			expect(px).toBeCloseTo(x);
			expect(py).toBeCloseTo(y);
			const [bu, bv] = apply(invertMatrix(perspective), x, y) as [number, number];

			expect(bu).toBeCloseTo(u);
			expect(bv).toBeCloseTo(v);
		}
	});
});

describe('renderScreen', () => {
	it('fills the whole output with the picture when there are no effects', () => {
		const image = screen({ screen: {} });

		expect(at(image, 0, 0)).toEqual([200, 200, 200, 255]);
		expect(at(image, 39, 39)).toEqual([200, 200, 200, 255]);
	});

	it('draws only inside the quad, with rounded corners', () => {
		const quad = [
			{ x: 0.25, y: 0.25 },
			{ x: 0.75, y: 0.25 },
			{ x: 0.75, y: 0.75 },
			{ x: 0.25, y: 0.75 },
		] as const;

		expect(at(screen({ quad }), 5, 5)[3]).toBe(0);
		expect(at(screen({ quad }), 20, 20)[3]).toBe(255);
		expect(at(screen({ screen: { cornerRadius: 0.5 } }), 0, 0)[3]).toBe(0);
		expect(at(screen({ screen: { cornerRadius: 0.5 } }), 20, 20)[3]).toBe(255);
	});

	it('bulges the picture so its corners fall on dark glass', () => {
		const curved = screen({ screen: { curvature: 1 } });

		expect(at(curved, 0, 0)).toEqual([6, 6, 6, 255]);
		expect(at(curved, 20, 20)).toEqual([200, 200, 200, 255]);
	});

	it('darkens between pixel rows where pixels are large, keeping the average brightness', () => {
		const large = screen({ screen: { scanlines: 0.5 } }, 40, gray(4, 4, 150));
		const column = Array.from({ length: 40 }, (_, y) => at(large, 5, y)[0] as number);
		const mean = column.reduce((sum, value) => sum + value, 0) / column.length;

		expect(at(large, 5, 5)[0]).toBeGreaterThan(at(large, 5, 0)[0] as number);
		expect(mean).toBeGreaterThan(140);
		expect(mean).toBeLessThan(165);
	});

	it('dims nothing where pixels are too small to show as pixels', () => {
		const small = screen({ screen: { scanlines: 1 } }, 40, gray(40, 40, 200));

		expect(at(small, 5, 5)[0]).toBe(200);
		expect(at(small, 6, 6)[0]).toBe(200);
	});

	it('darkens toward the edges and brightens a glare at the top left', () => {
		const vignetted = screen({ screen: { vignette: 1 } });
		const shiny = screen({ screen: { glare: 1 } });

		expect(at(vignetted, 0, 20)[0]).toBeLessThan(at(vignetted, 20, 20)[0] as number);
		expect(at(shiny, 11, 8)[0]).toBeGreaterThan(at(shiny, 35, 35)[0] as number);
	});

	it("dithers in surface pixels with the scene's Bayer strength, and not without it", () => {
		const mid = gray(8, 8, 128);
		const dithered = screen({ dithering: { algorithm: 'bayer', intensity: 1 }, screen: { ditherLevels: 2 } }, 8, mid);
		const values = new Set(Array.from({ length: 8 }, (_, x) => at(dithered, x, 0)[0]));

		expect(values).toEqual(new Set([0, 255]));
		expect(at(screen({ dithering: { algorithm: 'none', intensity: 1 }, screen: { ditherLevels: 2 } }, 8, mid), 0, 0)[0]).toBe(128);
		expect(at(screen({ screen: { ditherLevels: 2 } }, 8, mid), 0, 0)[0]).toBe(128);
	});
});
