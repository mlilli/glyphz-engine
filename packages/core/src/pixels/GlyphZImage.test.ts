import { describe, expect, it } from 'vitest';

import { blendImage, blendSolid, createImage, type GlyphZImage, GlyphZSampleBuffer, resampleImage } from './GlyphZImage.js';

/** An image from rows of `[r, g, b, a]` pixels. */
const imageOf = (rows: readonly (readonly (readonly number[])[])[]): GlyphZImage => {
	const image = createImage((rows[0] as readonly unknown[]).length, rows.length);

	image.data.set(rows.flat(2));

	return image;
};

const sample = (buffer: GlyphZSampleBuffer, column: number, row: number): number[] => {
	const offset = (row * buffer.width + column) * 3;

	return [...buffer.data.slice(offset, offset + 3)];
};

describe('createImage', () => {
	it('creates a transparent RGBA image', () => {
		const image = createImage(3, 2);

		expect([image.width, image.height, image.data.length]).toEqual([3, 2, 24]);
		expect(image.data.every((value) => value === 0)).toBe(true);
	});

	it.each([
		[0, 1],
		[1, 0],
		[1.5, 2],
	])('rejects %d×%d', (width, height) => {
		expect(() => createImage(width, height)).toThrow(RangeError);
	});
});

describe('GlyphZSampleBuffer', () => {
	it('fills with a packed color', () => {
		const buffer = new GlyphZSampleBuffer(2, 1);

		buffer.fill(0x10_20_30);
		expect([...buffer.data]).toEqual([16, 32, 48, 16, 32, 48]);
	});
});

describe('blendSolid', () => {
	it('blends over the rectangle and clips to the buffer', () => {
		const buffer = new GlyphZSampleBuffer(3, 2);

		blendSolid(buffer, { bottom: 5, left: -2, right: 2, top: 1 }, 0xff_80_00, 0.5);
		expect(sample(buffer, 0, 1)).toEqual([127.5, 64, 0]);
		expect(sample(buffer, 1, 1)).toEqual([127.5, 64, 0]);
		expect(sample(buffer, 2, 1)).toEqual([0, 0, 0]);
		expect(sample(buffer, 0, 0)).toEqual([0, 0, 0]);
	});
});

describe('blendImage', () => {
	it('blends straight alpha times opacity, skipping transparent pixels, clipped', () => {
		const buffer = new GlyphZSampleBuffer(2, 2);

		buffer.fill(0x64_64_64);
		const image = imageOf([
			[
				[200, 0, 0, 255],
				[0, 200, 0, 0],
			],
			[
				[0, 0, 200, 51],
				[9, 9, 9, 255],
			],
		]);

		blendImage(buffer, { bottom: 3, left: 0, right: 2, top: 1 }, image, 1);
		expect(sample(buffer, 0, 0)).toEqual([100, 100, 100]);
		expect(sample(buffer, 0, 1)).toEqual([200, 0, 0]);
		expect(sample(buffer, 1, 1)).toEqual([100, 100, 100]);

		const faded = new GlyphZSampleBuffer(1, 1);

		blendImage(faded, { bottom: 1, left: -1, right: 1, top: 0 }, imageOf([[[0, 0, 0, 255], [200, 100, 50, 255]]]), 0.5);
		expect(sample(faded, 0, 0)).toEqual([100, 50, 25]);
	});
});

describe('resampleImage', () => {
	it('keeps an image unchanged at its own size', () => {
		const image = imageOf([[[1, 2, 3, 255], [4, 5, 6, 128]]]);

		expect([...resampleImage(image, 2, 1).data]).toEqual([...image.data]);
	});

	it('averages areas when shrinking, weighting by alpha', () => {
		const image = imageOf([
			[
				[200, 0, 0, 255],
				[0, 0, 200, 255],
				[0, 200, 0, 0],
				[0, 200, 0, 0],
			],
		]);

		expect([...resampleImage(image, 2, 1).data]).toEqual([100, 0, 100, 255, 0, 0, 0, 0]);
	});

	it('splits pixels by fractional coverage', () => {
		const image = imageOf([[[0, 0, 0, 255], [90, 90, 90, 255], [180, 180, 180, 255]]]);

		expect([...resampleImage(image, 2, 1).data]).toEqual([30, 30, 30, 255, 150, 150, 150, 255]);
	});

	it('resizes only a region, ignoring the pixels around it', () => {
		const image = imageOf([
			[[1, 1, 1, 255], [2, 2, 2, 255], [3, 3, 3, 255]],
			[[4, 4, 4, 255], [10, 20, 30, 255], [30, 40, 50, 255]],
		]);

		expect([...resampleImage(image, 1, 1, { bottom: 2, left: 1, right: 3, top: 1 }).data]).toEqual([20, 30, 40, 255]);
	});

	it('repeats pixels when enlarging', () => {
		const image = imageOf([[[10, 20, 30, 255]], [[40, 50, 60, 255]]]);
		const larger = resampleImage(image, 2, 4);

		expect([...larger.data.slice(0, 8)]).toEqual([10, 20, 30, 255, 10, 20, 30, 255]);
		expect([...larger.data.slice(24, 32)]).toEqual([40, 50, 60, 255, 40, 50, 60, 255]);
	});

	it('never reads past the edge when the scale is inexact', () => {
		const image = createImage(7, 3);

		image.data.fill(255);
		const resized = resampleImage(image, 3, 7);

		expect(resized.data.every((value) => value === 255)).toBe(true);
	});
});
