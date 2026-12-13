import { describe, expect, it } from 'vitest';

import type { GlyphZTickContext } from '../registry/GlyphZBehaviorRegistry.js';

import { createImage } from '../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../random/GlyphZRandom.js';
import { codeBitBrightness, type CodeBitsState, GLYPHZ_CODE_BITS } from './codeBits.js';

const tickContext = (seed = 1): GlyphZTickContext => ({ changed: () => false, id: 'bits', input: () => undefined, random: new GlyphZRandom(seed), tick: 0 });

/** Run a fresh instance for some ticks. */
const run = (config: Record<string, number | string>, ticks: number, seed = 1): CodeBitsState => {
	const context = tickContext(seed);
	const state = GLYPHZ_CODE_BITS.initialize(GLYPHZ_CODE_BITS.configure(config), context);

	for (let tick = 0; tick < ticks; tick += 1) {
		GLYPHZ_CODE_BITS.update?.(state, { ...context, tick });
	}

	return state;
};

const live = (state: CodeBitsState): number => [...state.age].filter((age) => age >= 0).length;

describe('glyphz.particles.code-bits', () => {
	it('reads its config, with defaults', () => {
		expect(GLYPHZ_CODE_BITS.configure(undefined)).toEqual({ color: 0x00_cc_ff, count: 24, lifetime: 90, rise: 0.05, size: 0.05, spawnChance: 200 });
		expect(() => GLYPHZ_CODE_BITS.configure({ lifetimeMs: 100 })).toThrow("'lifetimeMs' must be a number from 200 to 10000");
		expect(() => GLYPHZ_CODE_BITS.configure({ speed: 1 })).toThrow("unknown config key 'speed'");
	});

	it('fades each digit in over the first quarter of its life and out over the last', () => {
		expect([0, 4, 9, 20, 35, 39].map((age) => codeBitBrightness(age, 40))).toEqual([25, 127, 255, 255, 127, 25]);
		expect(codeBitBrightness(0, 1)).toBe(255);
	});

	it('spawns the same digits for the same stream, about perSecond a second, never more than count', () => {
		const first = run({ perSecond: 30 }, 600, 7);

		expect(run({ perSecond: 30 }, 600, 7)).toEqual(first);
		expect(run({ perSecond: 30 }, 600, 8).x).not.toEqual(first.x);
		expect(live(run({ count: 4, lifetimeMs: 10_000, perSecond: 60 }, 600))).toBe(4);
		expect(live(run({ perSecond: 0 }, 600))).toBe(0);
		// 30 a second for 1.5 s each would be about 45 alive; the pool of 24 stays nearly full.
		expect(live(first)).toBeGreaterThanOrEqual(20);
		expect(live(first)).toBeLessThanOrEqual(24);
	});

	it('frees a digit once its lifetime is over', () => {
		const state = run({ count: 1, lifetimeMs: 200, perSecond: 60 }, 1);

		expect([...state.age]).toEqual([0]);
		for (let tick = 0; tick < 12; tick += 1) {
			GLYPHZ_CODE_BITS.update?.(state, { ...tickContext(99), tick });
		}
		// 200 ms is 12 ticks: the digit expired, and the always-spawning stream started a new one.
		expect([...state.age]).toEqual([0]);
	});

	it('draws a digit scaled to the layer, rising as it ages, clipped at the edges', () => {
		const state = GLYPHZ_CODE_BITS.initialize(GLYPHZ_CODE_BITS.configure({ color: '#102030', count: 3, lifetimeMs: 1000, rise: 0.5, size: 0.5 }), tickContext());
		const image = createImage(8, 20);
		const lit = (): string[] => Array.from({ length: 20 }, (_, y) => Array.from({ length: 8 }, (_unused, x) => ((image.data[(y * 8 + x) * 4 + 3] as number) > 0 ? '#' : '.')).join(''));

		state.age.set([30, -1, 59]);
		state.digit.set([1, 0, 0]);
		state.x.set([0, 0, 0xe0_00]);
		state.y.set([0x80_00, 0, 0]);
		GLYPHZ_CODE_BITS.draw?.(state, image, { tick: 0 });
		// Size 0.5 of 20 rows is 10 rows: scale 2. The 1, at age 30 of 60, lifts 0.5 × 20 × 0.5 = 5 rows
		// from row 10. The 0, at age 59, has risen 9 rows above the top: only its bottom row's first
		// pixel shows, at the right edge.
		expect(lit()).toEqual([
			'.......#',
			'........',
			'........',
			'........',
			'........',
			'..##....',
			'..##....',
			'####....',
			'####....',
			'..##....',
			'..##....',
			'..##....',
			'..##....',
			'######..',
			'######..',
			'........',
			'........',
			'........',
			'........',
			'........',
		]);
		expect([...image.data.subarray(((7 * 8) + 0) * 4, ((7 * 8) + 0) * 4 + 4)]).toEqual([0x10, 0x20, 0x30, 255]);
		// A brighter pixel already there stays.
		image.data.set([1, 2, 3, 255], (14 * 8 + 0) * 4);
		GLYPHZ_CODE_BITS.draw?.(state, image, { tick: 0 });
		expect([...image.data.subarray((14 * 8 + 0) * 4, (14 * 8 + 0) * 4 + 4)]).toEqual([1, 2, 3, 255]);
	});
});
