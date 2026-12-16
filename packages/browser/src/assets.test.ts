import { parseManifest } from '@glyphz/schema';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { loadBitmaps, loadManifest, resolveSameOrigin } from './assets.js';

const BASE = document.baseURI;
const PIXELS = new URL('../test-support/pixels.png', import.meta.url).href;
const NOT_JSON = new URL('../test-support/not-json.txt', import.meta.url).href;
const MISSING = new URL('../test-support/missing.png', import.meta.url).href;
/** Where the test manifests notionally live, so relative `src` values find the fixtures. */
const HERE = new URL('../test-support/scene.json', import.meta.url).href;

const MANIFEST = {
	assets: { pixels: { src: 'pixels.png', type: 'image' } },
	id: 'assets',
	layers: [{ id: 'pixels', source: { asset: 'pixels', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } }],
	metadata: { license: 'CC0-1.0', title: 'Assets' },
	rendering: { grid: { columns: 8 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
};

afterEach(() => {
	vi.unstubAllGlobals();
	vi.restoreAllMocks();
});

describe('resolveSameOrigin', () => {
	it('resolves relative URLs against the page', () => {
		expect(resolveSameOrigin('/scene.json', BASE)).toBe(new URL('/scene.json', BASE).href);
		expect(resolveSameOrigin(new URL(PIXELS), BASE)).toBe(PIXELS);
	});

	it.each([
		['another origin', 'https://example.com/art.png', 'is not on this page'],
		['a malformed URL', 'http://[', 'is not a valid URL'],
	])('refuses %s', (_label, url, message) => {
		expect(() => resolveSameOrigin(url, BASE)).toThrow(expect.objectContaining({ code: 'ASSET_LOAD_FAILED', message: expect.stringContaining(message) as string }));
	});
});

describe('loadManifest', () => {
	it('validates a manifest object', async () => {
		expect((await loadManifest(MANIFEST, BASE)).id).toBe('assets');
		await expect(loadManifest({}, BASE)).rejects.toMatchObject({ code: 'INVALID_MANIFEST' });
	});

	it('fetches and validates a manifest URL', async () => {
		vi.stubGlobal('fetch', async () => Promise.resolve(new Response(JSON.stringify(MANIFEST))));
		expect((await loadManifest(new URL('/scene.json', BASE), BASE)).id).toBe('assets');
	});

	it('reports a manifest that is not JSON as invalid', async () => {
		await expect(loadManifest(new URL(NOT_JSON), BASE)).rejects.toMatchObject({ code: 'INVALID_MANIFEST' });
	});

	it('reports a missing or unreachable manifest as an asset failure', async () => {
		await expect(loadManifest(new URL(MISSING.replace('.png', '.json')), BASE)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED', message: expect.stringContaining('HTTP 404') as string });
		vi.stubGlobal('fetch', async () => Promise.reject(new TypeError('offline')));
		await expect(loadManifest(new URL('/scene.json', BASE), BASE)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED', message: expect.stringContaining('Could not fetch') as string });
	});

	it('refuses a manifest on another origin', async () => {
		await expect(loadManifest(new URL('https://example.com/scene.json'), BASE)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED' });
	});
});

describe('loadBitmaps', () => {
	const manifest = parseManifest(MANIFEST);

	it('decodes each declared image from its src', async () => {
		const bitmaps = await loadBitmaps(manifest, {}, HERE, BASE);

		expect(Object.keys(bitmaps)).toEqual(['pixels']);
		expect(bitmaps['pixels']).toMatchObject({ height: 2, width: 2 });
		bitmaps['pixels']?.close();
	});

	it('resolves a relative src against the manifest, and lets the host override it', async () => {
		const relative = manifest;

		expect(await loadBitmaps(relative, {}, HERE, BASE)).toHaveProperty('pixels');
		await expect(loadBitmaps(relative, {}, BASE, BASE)).rejects.toMatchObject({ message: expect.stringContaining('HTTP 404') as string });
		expect(await loadBitmaps(relative, { pixels: PIXELS }, BASE, BASE)).toHaveProperty('pixels');
	});

	it('loads nothing for a scene without assets', async () => {
		expect(await loadBitmaps(parseManifest({ ...MANIFEST, assets: undefined, layers: [] }), {}, BASE, BASE)).toEqual({});
	});

	it.each([
		['a missing file', { pixels: MISSING }, 'HTTP 404'],
		['a file that is not an image', { pixels: NOT_JSON }, 'could not be decoded'],
		['another origin', { pixels: 'https://example.com/a.png' }, 'is not on this page'],
	])('fails on %s', async (_label, overrides, message) => {
		await expect(loadBitmaps(manifest, overrides, HERE, BASE)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED', message: expect.stringContaining(message) as string });
	});

	it('requests every image before any of them arrives', async () => {
		const two = parseManifest({
			...MANIFEST,
			assets: { a: { src: 'pixels.png', type: 'image' }, b: { src: 'pixels.png', type: 'image' } },
			layers: [
				{ id: 'a', source: { asset: 'a', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
				{ id: 'b', source: { asset: 'b', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
			],
		});
		const realFetch = globalThis.fetch;
		let requests = 0;
		let requestsWhenFirstAnswered: number | undefined;

		vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
			requests += 1;
			// Hold every answer briefly; loading one at a time would have sent only one request by then.
			await new Promise((resolve) => {
				setTimeout(resolve, 50);
			});
			requestsWhenFirstAnswered ??= requests;

			return realFetch(...args);
		});

		expect(Object.keys(await loadBitmaps(two, {}, HERE, BASE))).toEqual(['a', 'b']);
		expect(requestsWhenFirstAnswered).toBe(2);
	});

	it('closes the bitmaps it already decoded when a later one fails', async () => {
		const two = parseManifest({
			...MANIFEST,
			assets: { a: { src: 'pixels.png', type: 'image' }, b: { src: 'missing.png', type: 'image' } },
			layers: [
				{ id: 'a', source: { asset: 'a', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
				{ id: 'b', source: { asset: 'b', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
			],
		});
		const close = vi.spyOn(ImageBitmap.prototype, 'close');

		await expect(loadBitmaps(two, {}, HERE, BASE)).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED' });
		expect(close).toHaveBeenCalledOnce();
	});
});
