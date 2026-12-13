import { createImage, type GlyphZImage } from '@glyphz/core';
import { GlyphZAssetError, GlyphZManifestError } from '@glyphz/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { GLYPHZ_MAX_IMAGE_PIXELS, readBitmap, resolveImages } from './GlyphZAssetLoader.js';

const manifest = (ids: readonly string[]): Record<string, unknown> => ({
	assets: Object.fromEntries(ids.map((id) => [id, { src: `${id}.png`, type: 'image' }])),
	id: 'assets',
	layers: ids.map((id) => ({ id, source: { asset: id, type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } })),
	metadata: { license: 'CC0-1.0', title: 'Assets' },
	rendering: { grid: { columns: 8 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
});

const sized = (width: number, height: number): GlyphZImage => ({ data: new Uint8ClampedArray(0), height, width });

const neverRead = (): GlyphZImage => {
	throw new Error('not expected');
};

describe('resolveImages', () => {
	it('passes pixels through and reads bitmaps', () => {
		const pixels = createImage(2, 2);
		const read = createImage(1, 1);
		const bitmap = { height: 1, width: 1 } as ImageBitmap;

		expect(resolveImages(manifest(['a', 'b']), { a: pixels, b: bitmap }, () => read)).toEqual({ a: pixels, b: read });
		expect(resolveImages(manifest([]), {}, neverRead)).toEqual({});
	});

	it('validates the manifest first', () => {
		expect(() => resolveImages({ schemaVersion: 1 }, {}, neverRead)).toThrow(GlyphZManifestError);
	});

	it('requires every declared asset', () => {
		expect(() => resolveImages(manifest(['a']), {}, neverRead)).toThrow("Asset 'a' was not provided");
	});

	it('enforces the per-image and per-scene pixel limits', () => {
		expect(() => resolveImages(manifest(['a']), { a: sized(4097, 4096) }, neverRead)).toThrow(`over the ${String(GLYPHZ_MAX_IMAGE_PIXELS)}-pixel limit`);
		const full = sized(4096, 4096);

		expect(() => resolveImages(manifest(['a', 'b', 'c']), { a: full, b: full, c: sized(1, 1) }, neverRead)).toThrow("in total at asset 'c'");
	});

	it('names the asset when a bitmap cannot be read', () => {
		const resolve = (): unknown =>
			resolveImages(manifest(['a']), { a: { height: 1, width: 1 } as ImageBitmap }, () => {
				throw new Error('detached');
			});

		expect(resolve).toThrow(GlyphZAssetError);
		expect(resolve).toThrow("Asset 'a' could not be read.");
	});
});

describe('readBitmap', () => {
	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it('draws the bitmap on an offscreen canvas, reads it back and closes it', () => {
		const pixels = createImage(3, 2);
		const calls: string[] = [];

		vi.stubGlobal(
			'OffscreenCanvas',
			class {
				readonly getContext = (): unknown => ({
					drawImage: () => calls.push('draw'),
					getImageData: () => pixels,
				});

				constructor(width: number, height: number) {
					calls.push(`canvas ${String(width)}×${String(height)}`);
				}
			},
		);
		const bitmap = { close: () => calls.push('close'), height: 2, width: 3 } as unknown as ImageBitmap;

		expect(readBitmap(bitmap)).toBe(pixels);
		expect(calls).toEqual(['canvas 3×2', 'draw', 'close']);
	});

	it('closes the bitmap even when reading fails', () => {
		const calls: string[] = [];

		vi.stubGlobal(
			'OffscreenCanvas',
			class {
				readonly getContext = (): unknown => {
					throw new Error('no context');
				};
			},
		);

		expect(() => readBitmap({ close: () => calls.push('close'), height: 1, width: 1 })).toThrow('no context');
		expect(calls).toEqual(['close']);
	});
});
