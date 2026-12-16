/**
 * Loads a manifest and its images on the host, from same-origin URLs only.
 *
 * @remarks
 * The runtime never fetches. The host resolves each image's `src` against the manifest's URL (or the
 * document, for a manifest passed as an object), refuses any other origin, and decodes images into `ImageBitmap`s that are transferred to the worker. Failures are
 * `ASSET_LOAD_FAILED`, except a manifest that is not valid JSON or fails validation, which is
 * `INVALID_MANIFEST`.
 *
 * @packageDocumentation
 */

import { type GlyphZAsset, GlyphZAssetError, GlyphZManifestError, type GlyphZSceneManifest, parseManifest } from '@glyphz/schema';

/**
 * Resolve a URL against a base and require the page's origin.
 *
 * @param url - Absolute or relative URL
 * @param base - What a relative URL resolves against
 * @param page - The page's base URL, whose origin is required; defaults to `base`
 * @returns The absolute URL
 * @throws GlyphZAssetError for a malformed or cross-origin URL
 */
export function resolveSameOrigin(url: URL | string, base: string, page: string = base): string {
	let resolved: URL;

	try {
		resolved = new URL(url, base);
	} catch (error) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `'${String(url)}' is not a valid URL.`, { cause: error });
	}
	if (resolved.origin !== new URL(page).origin) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `'${resolved.href}' is not on this page's origin; GlyphZ loads same-origin resources only.`);
	}

	return resolved.href;
}

/**
 * Fetch a same-origin resource.
 *
 * @param url - The absolute URL
 * @returns The successful response
 * @throws GlyphZAssetError when the request fails or answers with an error status
 */
async function fetchOk(url: string): Promise<Response> {
	let response: Response;

	try {
		response = await fetch(url, { credentials: 'same-origin' });
	} catch (error) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Could not fetch ${url}.`, { cause: error });
	}
	if (!response.ok) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `${url} answered HTTP ${String(response.status)}.`);
	}

	return response;
}

/**
 * Take a manifest object as-is, or fetch one from a URL, and validate it.
 *
 * @param source - A manifest object, or a `URL` to a JSON manifest
 * @param base - The document's base URL
 * @returns The validated manifest
 * @throws GlyphZAssetError when it cannot be fetched
 * @throws GlyphZManifestError when it is not JSON or not valid
 */
export async function loadManifest(source: unknown, base: string): Promise<GlyphZSceneManifest> {
	if (!(source instanceof URL)) {
		return parseManifest(source);
	}
	const response = await fetchOk(resolveSameOrigin(source, base));
	let document: unknown;

	try {
		document = await response.json();
	} catch (error) {
		throw new GlyphZManifestError('INVALID_MANIFEST', `${source.href} is not valid JSON.`, [], { cause: error });
	}

	return parseManifest(document);
}

/**
 * Fetch and decode every image asset the manifest declares, all at once.
 *
 * @param manifest - The validated manifest
 * @param overrides - URLs by asset id that replace the manifest's `src`
 * @param base - What relative URLs resolve against: the manifest's URL, or the document's
 * @param page - The page's base URL; every image must share its origin
 * @returns Decoded bitmaps by asset id, ready to transfer
 * @throws GlyphZAssetError for a cross-origin, unreachable or undecodable image
 */
export async function loadBitmaps(manifest: GlyphZSceneManifest, overrides: Readonly<Record<string, string>>, base: string, page: string): Promise<Record<string, ImageBitmap>> {
	const assets = manifest.assets ?? {};
	const ids = Object.keys(assets).sort();
	// Resolve every URL first, so a cross-origin image fails before any request goes out.
	const urls = ids.map((id) => resolveSameOrigin(overrides[id] ?? (assets[id] as GlyphZAsset).src, base, page));
	// Fetch and decode all images at once: one at a time, a scene's first frame waits on the sum of every download.
	const settled = await Promise.allSettled(urls.map(async (url, index) => decodeImage(ids[index] as string, url)));
	const failure = settled.find((result): result is PromiseRejectedResult => result.status === 'rejected');

	if (failure !== undefined) {
		for (const result of settled) {
			if (result.status === 'fulfilled') {
				result.value.close();
			}
		}
		throw failure.reason;
	}

	return Object.fromEntries(ids.map((id, index) => [id, (settled[index] as PromiseFulfilledResult<ImageBitmap>).value]));
}

/** Fetch one image and decode it off the main thread. */
async function decodeImage(id: string, url: string): Promise<ImageBitmap> {
	const blob = await (await fetchOk(url)).blob();

	try {
		return await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
	} catch (error) {
		throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Asset '${id}' could not be decoded.`, { cause: error });
	}
}
