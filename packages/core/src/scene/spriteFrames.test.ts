import type { GlyphZSpriteSource } from '@glyphz/schema';

import { describe, expect, it } from 'vitest';

import { createImage } from '../pixels/GlyphZImage.js';
import { cellAt, sheetCells, spriteAnimation } from './spriteFrames.js';

const source = (overrides: Partial<GlyphZSpriteSource> = {}): GlyphZSpriteSource => ({ asset: 'sheet', type: 'sprite', ...overrides });

/** The cell shown at each of these ticks. */
const cells = (overrides: Partial<GlyphZSpriteSource>, ticks: readonly number[]): number[] => {
	const animation = spriteAnimation(source(overrides));

	return ticks.map((tick) => cellAt(animation, tick));
};

describe('sheetCells', () => {
	it('cuts a sheet left to right, then top to bottom', () => {
		expect(sheetCells(createImage(6, 4), source({ columns: 3, rows: 2 }), 'Sheet')).toEqual([
			{ bottom: 2, left: 0, right: 2, top: 0 },
			{ bottom: 2, left: 2, right: 4, top: 0 },
			{ bottom: 2, left: 4, right: 6, top: 0 },
			{ bottom: 4, left: 0, right: 2, top: 2 },
			{ bottom: 4, left: 2, right: 4, top: 2 },
			{ bottom: 4, left: 4, right: 6, top: 2 },
		]);
	});

	it('treats a sheet without a grid as one cell', () => {
		expect(sheetCells(createImage(5, 3), source(), 'Sheet')).toEqual([{ bottom: 3, left: 0, right: 5, top: 0 }]);
	});

	it.each([{ columns: 2 }, { rows: 2 }])('refuses a sheet that does not divide evenly (%j)', (grid) => {
		expect(() => sheetCells(createImage(5, 3), source(grid), 'Sheet')).toThrow('Sheet is 5×3 pixels, which does not divide into');
	});
});

describe('cellAt', () => {
	it('plays every cell in turn and loops by default', () => {
		// 100 ms is 6 ticks.
		expect(cells({ columns: 3, frameDurationMs: 100 }, [0, 5, 6, 11, 12, 17, 18])).toEqual([0, 0, 1, 1, 2, 2, 0]);
	});

	it('plays a chosen order, holding the last frame when it does not loop', () => {
		expect(cells({ columns: 4, frameDurationMs: 100, frames: [3, 1, 1], loop: false }, [0, 6, 12, 18, 6000])).toEqual([3, 1, 1, 1, 1]);
	});

	it('holds the first frame without a duration', () => {
		expect(cells({ columns: 4, frames: [2, 3] }, [0, 1000])).toEqual([2, 2]);
	});

	it('shows a bound position instead of the clock, rounded and kept in range', () => {
		const animation = spriteAnimation(source({ columns: 4, frameDurationMs: 100, frames: [3, 2, 1] }));

		expect([-1, 0, 0.4, 0.6, 2, 9].map((position) => cellAt(animation, 6, position))).toEqual([3, 3, 3, 2, 1, 1]);
	});
});
