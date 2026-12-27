import { describe, expect, it } from 'vitest';

import type { GlyphZTickContext } from '../registry/GlyphZBehaviorRegistry.js';

import { createImage, type GlyphZImage } from '../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../random/GlyphZRandom.js';
import { beamDirection, GLYPHZ_BEAM } from './beam.js';

const CONTEXT: GlyphZTickContext = { changed: () => false, id: 'beam', input: () => undefined, random: new GlyphZRandom(1), tick: 0 };

/** A quarter turn is 60 ticks, and the lamp sits on the corner shared by four pixels. */
const CONFIG = { glow: 0.05, originX: 0.5, originY: 0.5, periodMs: 4000 };

const drawAt = (tick: number, config: Record<string, number | string> = {}, target: GlyphZImage = createImage(200, 80)): GlyphZImage => {
	const state = GLYPHZ_BEAM.initialize(GLYPHZ_BEAM.configure({ ...CONFIG, ...config }), CONTEXT);

	GLYPHZ_BEAM.draw?.(state, target, { tick });

	return target;
};

const alphaAt = (image: GlyphZImage, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3] as number;

/** The brightness in a range of columns, over every row. */
const lightBetween = (image: GlyphZImage, from: number, to: number): number => {
	let sum = 0;

	for (let y = 0; y < image.height; y += 1) {
		for (let x = from; x < to; x += 1) {
			sum += alphaAt(image, x, y);
		}
	}

	return sum;
};

const leftOf = (image: GlyphZImage): number => lightBetween(image, 0, 85);
const rightOf = (image: GlyphZImage): number => lightBetween(image, 115, 200);

describe('beamDirection', () => {
	it('points right, at the viewer, left and away, once per period', () => {
		const turn = [0, 60, 120, 180, 240].map((tick) => {
			const { across, toward } = beamDirection(tick, 240);

			// Adding 0 turns −0 into 0.
			return [Math.round(across) + 0, Math.round(toward) + 0];
		});

		expect(turn).toEqual([
			[1, 0],
			[0, 1],
			[-1, 0],
			[0, -1],
			[1, 0],
		]);
	});
});

describe('glyphz.light.beam', () => {
	it('reads its config, with defaults', () => {
		expect(GLYPHZ_BEAM.configure(undefined)).toEqual({
			color: 0xff_d2_7a,
			glow: 0.05,
			length: 0.7,
			originX: 0.5,
			originY: 0.3,
			period: 480,
			slope: expect.closeTo(0.052_407_78, 8) as number,
		});
	});

	it.each([
		[{ periodMs: 10 }, "'periodMs' must be a number from 1000 to 60000"],
		[{ spread: 'wide' }, "'spread' must be a number from 0.5 to 20"],
		[{ color: 'amber' }, 'color'],
		[{ angle: 3 }, "unknown config key 'angle'"],
	])('rejects %j', (config, message) => {
		expect(() => GLYPHZ_BEAM.configure(config)).toThrow(message);
	});

	it('reaches right, then left half a turn later', () => {
		const start = drawAt(0);
		const half = drawAt(120);

		expect(rightOf(start)).toBeGreaterThan(0);
		expect(leftOf(start)).toBe(0);
		expect(leftOf(half)).toBe(rightOf(start));
		expect(rightOf(half)).toBe(0);
	});

	it('widens along its length and fades toward its end and its edges', () => {
		const image = drawAt(0, { glow: 0, length: 0.4, spread: 10 });
		const rowsLit = (x: number): number => Array.from({ length: 80 }, (_, y) => alphaAt(image, x, y)).filter((alpha) => alpha > 0).length;

		expect(rowsLit(150)).toBeGreaterThan(rowsLit(110));
		expect(alphaAt(image, 110, 40)).toBeGreaterThan(alphaAt(image, 150, 40));
		expect(alphaAt(image, 150, 40)).toBeGreaterThan(alphaAt(image, 150, 45));
		// 0.4 of 200 columns past the lamp at column 100.
		expect(alphaAt(image, 178, 40)).toBeGreaterThan(0);
		expect(alphaAt(image, 180, 40)).toBe(0);
	});

	it('shrinks to a brighter, wider glow as it faces the viewer', () => {
		const facing = drawAt(60);
		const aside = drawAt(0);

		expect(leftOf(facing) + rightOf(facing)).toBe(0);
		expect(alphaAt(facing, 99, 39)).toBeGreaterThan(alphaAt(aside, 99, 39));
		// The glow's radius goes from 4 pixels to 10.
		expect(alphaAt(aside, 100, 34)).toBe(0);
		expect(alphaAt(facing, 100, 34)).toBeGreaterThan(0);
	});

	it('is dimmer pointing away than pointing toward the viewer', () => {
		expect(leftOf(drawAt(150))).toBeLessThan(leftOf(drawAt(90)));
	});

	it('draws nothing facing the viewer with no glow', () => {
		expect(drawAt(60, { glow: 0 }).data.every((value) => value === 0)).toBe(true);
	});

	it('draws in its color, keeps brighter pixels, and clips at the layer edges', () => {
		const lit = createImage(200, 80);

		lit.data[(40 * 200 + 130) * 4 + 3] = 255;
		drawAt(0, { color: '#102030' }, lit);
		expect([...lit.data.subarray((40 * 200 + 120) * 4, (40 * 200 + 120) * 4 + 3)]).toEqual([0x10, 0x20, 0x30]);
		expect([...lit.data.subarray((40 * 200 + 130) * 4, (40 * 200 + 130) * 4 + 4)]).toEqual([0, 0, 0, 255]);
		expect(alphaAt(drawAt(0, { length: 2, originX: 1, originY: 0 }), 199, 0)).toBeGreaterThan(0);
	});
});
