import { describe, expect, it } from 'vitest';

import { colorDistanceSquared, formatColor, GLYPHZ_ANSI16_COLORS, GlyphZPalette, parseColor } from './GlyphZPalette.js';

describe('parseColor and formatColor', () => {
	it('round-trips #rrggbb', () => {
		expect(parseColor('#1a2B3c')).toBe(0x1a_2b_3c);
		expect(formatColor(0x1a_2b_3c)).toBe('#1a2b3c');
		expect(formatColor(0)).toBe('#000000');
	});

	it.each(['1a2b3c', '#123', '#12345g', '#1234567'])('rejects %j', (text) => {
		expect(() => parseColor(text)).toThrow(RangeError);
	});
});

describe('colorDistanceSquared', () => {
	it('is zero for equal colors and symmetric', () => {
		expect(colorDistanceSquared(10, 20, 30, 10, 20, 30)).toBe(0);
		expect(colorDistanceSquared(255, 0, 0, 0, 0, 255)).toBe(colorDistanceSquared(0, 0, 255, 255, 0, 0));
	});

	it('weighs green most, then red and blue by the red mean', () => {
		const green = colorDistanceSquared(0, 0, 0, 0, 10, 0);
		const red = colorDistanceSquared(0, 0, 0, 10, 0, 0);
		const blue = colorDistanceSquared(0, 0, 0, 0, 0, 10);

		expect(green).toBe(400);
		expect(red).toBeCloseTo((2 + 5 / 256) * 100, 10);
		expect(blue).toBeCloseTo((2 + 255 / 256) * 100, 10);
	});
});

describe('GlyphZPalette', () => {
	it('stores packed colors and channels', () => {
		const palette = new GlyphZPalette(['#102030', '#ffffff']);

		expect([...palette.colors]).toEqual([0x10_20_30, 0xff_ff_ff]);
		expect([...palette.reds]).toEqual([0x10, 0xff]);
		expect([...palette.greens]).toEqual([0x20, 0xff]);
		expect([...palette.blues]).toEqual([0x30, 0xff]);
	});

	it('finds each palette color exactly', () => {
		const palette = new GlyphZPalette(GLYPHZ_ANSI16_COLORS);

		GLYPHZ_ANSI16_COLORS.forEach((color, index) => {
			const packed = parseColor(color);

			expect(palette.nearestIndex(packed >>> 16, (packed >>> 8) & 0xff, packed & 0xff)).toBe(index);
		});
	});

	it.each([
		[[250, 10, 10], 9],
		[[100, 100, 100], 8],
		[[200, 200, 210], 7],
		[[20, 20, 20], 0],
		[[300, -20, 300], 13],
	])('quantizes %j to ANSI index %i', ([red, green, blue], expected) => {
		expect(new GlyphZPalette(GLYPHZ_ANSI16_COLORS).nearestIndex(red as number, green as number, blue as number)).toBe(expected);
	});

	it('breaks ties toward the lower index', () => {
		expect(new GlyphZPalette(['#000000', '#000000']).nearestIndex(0, 0, 0)).toBe(0);
		expect(new GlyphZPalette(['#000000', '#202020']).nearestIndex(16, 16, 16)).toBe(0);
	});

	it('rejects an empty or malformed palette', () => {
		expect(() => new GlyphZPalette([])).toThrow('at least one color');
		expect(() => new GlyphZPalette(['red'])).toThrow(RangeError);
	});
});

describe('GlyphZPalette brightness matching', () => {
	const amber = ['#080300', '#3a1f04', '#7a4508', '#c27410', '#f0a52e', '#ffe9b8'];

	it('defaults to nearest matching', () => {
		expect(new GlyphZPalette(['#000000']).matching).toBe('nearest');
		expect(new GlyphZPalette(['#000000'], 'brightness').matching).toBe('brightness');
	});

	it('takes the darkest color for black, the lightest for white, and spreads the tones between', () => {
		const palette = new GlyphZPalette(amber, 'brightness');

		expect(palette.nearestIndex(0, 0, 0)).toBe(0);
		expect(palette.nearestIndex(255, 255, 255)).toBe(5);
		expect([0, 51, 102, 153, 204].map((gray) => palette.nearestIndex(gray, gray, gray))).toEqual([0, 1, 2, 3, 4]);
	});

	it('matches by brightness alone, so hue never decides', () => {
		const palette = new GlyphZPalette(amber, 'brightness');

		// Pure blue is dark and pure green bright, whatever the palette's hue.
		expect(palette.nearestIndex(0, 0, 255)).toBe(1);
		expect(palette.nearestIndex(0, 255, 0)).toBe(3);
		expect(palette.nearestIndex(255, 0, 0)).toBe(palette.nearestIndex(76, 76, 76));
	});

	it('ranks colors by brightness whatever their order, keeping palette order for ties', () => {
		const reversed = new GlyphZPalette([...amber].reverse(), 'brightness');

		expect(reversed.nearestIndex(0, 0, 0)).toBe(5);
		expect(reversed.nearestIndex(255, 255, 255)).toBe(0);

		const ties = new GlyphZPalette(['#808080', '#000000', '#808080'], 'brightness');

		expect([0, 128, 255].map((gray) => ties.nearestIndex(gray, gray, gray))).toEqual([1, 0, 2]);
	});

	it('clamps samples outside 0–255 and works with a single color', () => {
		const palette = new GlyphZPalette(amber, 'brightness');

		expect(palette.nearestIndex(-40, -40, -40)).toBe(0);
		expect(palette.nearestIndex(400, 400, 400)).toBe(5);
		expect(new GlyphZPalette(['#336699'], 'brightness').nearestIndex(200, 10, 90)).toBe(0);
	});
});

