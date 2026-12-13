/**
 * Checks and converts a scene's decoded images, within limits.
 *
 * @remarks
 * The runtime never fetches: the host loads every image asset from a URL it controls and passes the
 * decoded result in INITIALIZE, as an `ImageBitmap` (transferred to a worker) or as RGBA pixels.
 * This module checks that every declared asset arrived, reads bitmaps into pixels and enforces the
 * pixel limits. Every failure is an `ASSET_LOAD_FAILED` error naming the asset.
 *
 * @packageDocumentation
 */

import type { GlyphZImage } from '@glyphz/core';

import { GlyphZAssetError, parseManifest } from '@glyphz/schema';

/** The most decoded pixels one image may have (4096 × 4096). */
export const GLYPHZ_MAX_IMAGE_PIXELS = 4096 * 4096;

/** The most decoded pixels all of a scene's images may have together. */
export const GLYPHZ_MAX_SCENE_IMAGE_PIXELS = 2 * GLYPHZ_MAX_IMAGE_PIXELS;

/** A decoded image as the host sends it: an `ImageBitmap`, or RGBA pixels. */
export type GlyphZProvidedImage = GlyphZImage | ImageBitmap;

/** Reads an `ImageBitmap` into RGBA pixels and releases it. */
export type GlyphZBitmapReader = (bitmap: ImageBitmap) => GlyphZImage;

/**
 * Read a bitmap's pixels through an `OffscreenCanvas`, then close it.
 *
 * @param bitmap - A decoded image
 * @returns Its RGBA pixels
 */
export function readBitmap(bitmap: ImageBitmap): GlyphZImage {
	try {
		const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
		const context = canvas.getContext('2d') as OffscreenCanvasRenderingContext2D;

		context.drawImage(bitmap, 0, 0);

		return context.getImageData(0, 0, bitmap.width, bitmap.height);
	} finally {
		bitmap.close();
	}
}

/**
 * Check and convert the images for a manifest's assets.
 *
 * @param manifest - The scene manifest, validated here first
 * @param provided - Decoded images by asset id
 * @param reader - Turns a bitmap into pixels
 * @returns RGBA images by asset id
 * @throws GlyphZManifestError for an invalid manifest
 * @throws GlyphZAssetError (`ASSET_LOAD_FAILED`) for a missing image, an unreadable one, or one over the limits
 */
export function resolveImages(manifest: unknown, provided: Readonly<Record<string, GlyphZProvidedImage>>, reader: GlyphZBitmapReader): Readonly<Record<string, GlyphZImage>> {
	const images: Record<string, GlyphZImage> = {};
	let total = 0;

	for (const id of Object.keys(parseManifest(manifest).assets ?? {}).sort()) {
		const source = provided[id];

		if (source === undefined) {
			throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Asset '${id}' was not provided; the host must load every asset.`);
		}
		const pixels = source.width * source.height;

		if (pixels > GLYPHZ_MAX_IMAGE_PIXELS) {
			throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Asset '${id}' is ${String(source.width)}×${String(source.height)}, over the ${String(GLYPHZ_MAX_IMAGE_PIXELS)}-pixel limit.`);
		}
		total += pixels;
		if (total > GLYPHZ_MAX_SCENE_IMAGE_PIXELS) {
			throw new GlyphZAssetError('ASSET_LOAD_FAILED', `The scene's images exceed ${String(GLYPHZ_MAX_SCENE_IMAGE_PIXELS)} pixels in total at asset '${id}'.`);
		}
		images[id] = 'data' in source ? source : readImage(id, source, reader);
	}

	return images;
}

/**
 * Read one bitmap, naming the asset on failure.
 *
 * @param id - The asset id
 * @param bitmap - The bitmap
 * @param reader - The reader
 * @returns The pixels
 */
function readImage(id: string, bitmap: ImageBitmap, reader: GlyphZBitmapReader): GlyphZImage {
	try {
		return reader(bitmap);
	} catch (error) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Asset '${id}' could not be read.`, { cause: error });
	}
}
