import type { GlyphZSurface } from '@glyphz/schema';

import { describe, expect, it } from 'vitest';

import { createImage } from '../pixels/GlyphZImage.js';
import { GlyphZSurfaceDisplay } from './GlyphZSurfaceDisplay.js';

const SURFACE: GlyphZSurface = { colors: { background: '#000000', foreground: '#00ccff' }, height: 16, type: 'bitmap-text', width: 24 };

const rgb = (display: GlyphZSurfaceDisplay, x: number, y: number): number[] => {
	const offset = (y * display.image.width + x) * 4;

	return [...display.image.data.subarray(offset, offset + 4)];
};

/** Which 8 × 8 cells hold any lit pixel, as rows of `#` and `.`. */
const cells = (display: GlyphZSurfaceDisplay): string[] =>
	Array.from({ length: display.image.height / 8 }, (_, row) =>
		Array.from({ length: display.image.width / 8 }, (_unused, column) => {
			for (let y = row * 8; y < row * 8 + 8; y += 1) {
				for (let x = column * 8; x < column * 8 + 8; x += 1) {
					if (rgb(display, x, y)[2] !== 0) {
						return '#';
					}
				}
			}

			return '.';
		}).join(''),
	);

describe('GlyphZSurfaceDisplay', () => {
	it('starts blank in the background color, or with its initial content', () => {
		const blank = new GlyphZSurfaceDisplay(SURFACE, {});

		expect(cells(blank)).toEqual(['...', '...']);
		expect(rgb(blank, 0, 0)).toEqual([0, 0, 0, 255]);
		expect(blank.version).toBe(1);
		expect(cells(new GlyphZSurfaceDisplay({ ...SURFACE, initial: { lines: ['HI'], type: 'text' } }, {}))).toEqual(['##.', '...']);
	});

	it('draws text in the foreground color, showing the last lines and cutting long ones', () => {
		const display = new GlyphZSurfaceDisplay(SURFACE, {});

		display.show({ lines: ['A', 'B C', 'LONG'], type: 'text' });
		expect(cells(display)).toEqual(['#.#', '###']);
		expect(rgb(display, 1, 8)).toEqual([0, 204, 255, 255]);
		expect(display.version).toBe(2);
	});

	it('draws a cursor block after the last character, wrapping to a new line when it is full', () => {
		const display = new GlyphZSurfaceDisplay(SURFACE, {});

		display.show({ cursor: true, lines: ['A'], type: 'text' });
		expect(cells(display)).toEqual(['##.', '...']);
		expect(rgb(display, 8, 0)).toEqual([0, 204, 255, 255]);
		expect(rgb(display, 14, 6)).toEqual([0, 204, 255, 255]);
		expect(rgb(display, 15, 7)).toEqual([0, 0, 0, 255]);
		display.show({ cursor: true, lines: ['ABC'], type: 'text' });
		expect(cells(display)).toEqual(['###', '#..']);
		display.show({ cursor: true, lines: ['A', 'B', 'CDE'], type: 'text' });
		expect(cells(display)).toEqual(['###', '#..']);
		display.show({ cursor: true, lines: [], type: 'text' });
		expect(cells(display)).toEqual(['#..', '...']);
		display.show({ cursor: false, lines: ['A'], type: 'text' });
		expect(cells(display)).toEqual(['#..', '...']);
	});

	it('draws narrow 6-pixel cells, cursor included, and keeps its screen effects', () => {
		const display = new GlyphZSurfaceDisplay({ ...SURFACE, cellWidth: 6, presentation: 'native', screen: { curvature: 0.2 } }, {});

		display.show({ cursor: true, lines: ['I'], type: 'text' });
		expect(rgb(display, 3, 0)).toEqual([0, 204, 255, 255]);
		expect(rgb(display, 6, 0)).toEqual([0, 204, 255, 255]);
		expect(rgb(display, 11, 0)).toEqual([0, 0, 0, 255]);
		expect(display.screen).toEqual({ curvature: 0.2 });
		expect(new GlyphZSurfaceDisplay(SURFACE, {}).screen).toEqual({});
	});

	it('knows whether it is drawn natively', () => {
		expect(new GlyphZSurfaceDisplay(SURFACE, {}).isNative).toBe(false);
		expect(new GlyphZSurfaceDisplay({ ...SURFACE, presentation: 'native' }, {}).isNative).toBe(true);
		expect(new GlyphZSurfaceDisplay({ ...SURFACE, presentation: 'cells' }, {}).isNative).toBe(false);
	});

	it('fills an image over the background color', () => {
		const art = createImage(1, 1);

		art.data.set([255, 0, 0, 128]);
		const display = new GlyphZSurfaceDisplay({ ...SURFACE, colors: { background: '#0000ff', foreground: '#ffffff' }, initial: { assetId: 'art', type: 'image-asset' } }, { art });

		expect(rgb(display, 23, 15)).toEqual([128, 0, 127, 255]);
	});

	it('darkens every other row for scanlines', () => {
		const display = new GlyphZSurfaceDisplay({ ...SURFACE, colors: { background: '#808080', foreground: '#ffffff' }, scanlines: 0.5 }, {});

		expect([rgb(display, 0, 0), rgb(display, 0, 1)]).toEqual([
			[128, 128, 128, 255],
			[64, 64, 64, 255],
		]);
	});

	it('refuses an image that was not provided', () => {
		expect(() => new GlyphZSurfaceDisplay({ ...SURFACE, initial: { assetId: 'missing', type: 'image-asset' } }, {})).toThrow(expect.objectContaining({ code: 'ASSET_LOAD_FAILED' }));
	});
});
