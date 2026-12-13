import { describe, expect, it } from 'vitest';

import type { GlyphZInputScalar } from '../inputs/GlyphZInputSet.js';
import type { GlyphZTickContext } from '../registry/GlyphZBehaviorRegistry.js';

import { createImage, type GlyphZImage } from '../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../random/GlyphZRandom.js';
import { GLYPHZ_SNOW, type SnowState } from './snow.js';

type Values = Record<string, GlyphZInputScalar>;

const context = (random: GlyphZRandom, values: Values = {}): GlyphZTickContext => ({
	changed: () => false,
	id: 'snow',
	input: (name) => values[name],
	random,
	tick: 0,
});

/** A fresh instance, and a way to run it for some ticks with given input values. */
const create = (config: Record<string, boolean | number | string>, values: Values = {}, seed = 3): { run: (ticks: number, next?: Values) => void; state: SnowState } => {
	const random = new GlyphZRandom(seed);
	const state = GLYPHZ_SNOW.initialize(GLYPHZ_SNOW.configure(config), context(random, values));

	return {
		run: (ticks, next = values): void => {
			for (let tick = 0; tick < ticks; tick += 1) {
				GLYPHZ_SNOW.update?.(state, context(random, next));
			}
		},
		state,
	};
};

const shown = (state: SnowState): number => state.shown.reduce((sum, flag) => sum + flag, 0);

const alphaAt = (image: GlyphZImage, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3] as number;

describe('glyphz.particles.snow', () => {
	it('reads its config, with defaults', () => {
		expect(GLYPHZ_SNOW.configure(undefined)).toEqual({
			color: 0xee_f5_f9,
			count: 300,
			dither: false,
			haze: 0.2,
			hazeColor: 0x8a_9a_a8,
			intensityInput: undefined,
			size: 0.006,
			speed: 131,
			sway: 0.004,
			wind: 22,
		});
		expect(() => GLYPHZ_SNOW.configure({ count: 0 })).toThrow("'count' must be an integer from 1 to 2048");
		expect(() => GLYPHZ_SNOW.configure({ intensityInput: 3 })).toThrow("'intensityInput' must be an input name");
		expect(() => GLYPHZ_SNOW.configure({ flakes: 3 })).toThrow("unknown config key 'flakes'");
		expect(GLYPHZ_SNOW.configure({ dither: true }).dither).toBe(true);
		expect(() => GLYPHZ_SNOW.configure({ dither: 1 })).toThrow("'dither' must be true or false");
	});

	it('declares the input it reads', () => {
		expect(GLYPHZ_SNOW.reads?.(GLYPHZ_SNOW.configure(undefined))).toEqual({});
		expect(GLYPHZ_SNOW.reads?.(GLYPHZ_SNOW.configure({ intensityInput: 'weather' }))).toEqual({ weather: 'number' });
	});

	it('starts spread through the layer, showing flakes and haze in proportion to the intensity', () => {
		const full = create({ count: 100 });
		const half = create({ count: 100, intensityInput: 'weather' }, { weather: 0.5 });
		const over = create({ count: 100, intensityInput: 'weather' }, { weather: 3 });
		const missing = create({ count: 100, intensityInput: 'weather' });

		expect(shown(full.state)).toBe(100);
		expect(full.state.haze).toBeCloseTo(0.2);
		expect(shown(half.state)).toBe(50);
		expect(half.state.haze).toBeCloseTo(0.1);
		expect(shown(over.state)).toBe(100);
		expect(shown(missing.state)).toBe(0);
		expect(Math.min(...full.state.y)).toBeGreaterThanOrEqual(0);
		expect(new Set(full.state.depth)).toEqual(new Set([0, 1, 2, 3]));
	});

	it('falls the same way for the same stream', () => {
		const first = create({ count: 20 });
		const second = create({ count: 20 });
		const other = create({ count: 20 }, {}, 4);

		first.run(300);
		second.run(300);
		other.run(300);
		expect(second.state).toEqual(first.state);
		expect(other.state.x).not.toEqual(first.state.x);
	});

	it('thickens by falling: flakes take up a new intensity only when they start again at the top', () => {
		const snow = create({ count: 40, intensityInput: 'weather' }, { weather: 0 });

		snow.run(1, { weather: 1 });
		expect(shown(snow.state)).toBeLessThan(40);
		// The slowest flakes fall 45% × 85% of 131 a tick: under 1200 ticks to cross the layer.
		snow.run(1600, { weather: 1 });
		expect(shown(snow.state)).toBe(40);
		expect(snow.state.haze).toBeCloseTo(0.2);
		expect(Math.max(...snow.state.y)).toBeLessThan(0x1_00_00);
		snow.run(1600, { weather: 0 });
		expect(shown(snow.state)).toBe(0);
	});

	it('drifts with the wind, wrapping at either side', () => {
		const left = create({ count: 50, speed: 0, wind: -1 });
		const right = create({ count: 50, speed: 0, wind: 1 });

		left.run(100);
		right.run(100);
		for (const x of [...left.state.x, ...right.state.x]) {
			expect(x).toBeGreaterThanOrEqual(0);
			expect(x).toBeLessThan(0x1_00_00);
		}
	});

	it('draws the haze, then shown flakes sized and brightened by depth, swinging and wrapping', () => {
		const snow = create({ color: '#ffffff', count: 4, hazeColor: '#102030', size: 0.05, sway: 0 });
		const { state } = snow;

		// The last flake is far and dim, on top of the first: the brighter one stays.
		state.depth.set([3, 0, 3, 0]);
		state.shown.set([1, 1, 0, 1]);
		state.x.set([0, 0x80_00, 0x40_00, 0]);
		state.y.set([0, 0x80_00, 0x40_00, 0]);
		const image = createImage(40, 40);

		GLYPHZ_SNOW.draw?.(state, image, { tick: 0 });
		// Haze: 0.2 of 255 everywhere a flake isn't.
		expect(alphaAt(image, 30, 5)).toBe(51);
		expect([...image.data.subarray((5 * 40 + 30) * 4, (5 * 40 + 30) * 4 + 3)]).toEqual([0x10, 0x20, 0x30]);
		// The nearest flake: 2 × 2 at full depth brightness; the farthest: 1 × 1, dimmer.
		expect([alphaAt(image, 0, 0), alphaAt(image, 1, 1), alphaAt(image, 2, 2)]).toEqual([255, 255, 51]);
		expect([alphaAt(image, 20, 20), alphaAt(image, 21, 21)]).toEqual([120, 51]);
		// A hidden flake is not drawn.
		expect(alphaAt(image, 10, 10)).toBe(51);
	});

	it('draws dithered flakes as soft discs broken into the Bayer pattern, anchored to the layer', () => {
		const snow = create({ color: '#ffffff', count: 2, dither: true, haze: 0, size: 0.05, sway: 0 });
		const { state } = snow;

		// One nearest flake, 8 × 8 at the top left; one farthest, 2 × 2 further in.
		state.depth.set([3, 0]);
		state.shown.set([1, 1]);
		state.x.set([0, 0x80_00]);
		state.y.set([0, 0x80_00]);
		const image = createImage(160, 160);

		GLYPHZ_SNOW.draw?.(state, image, { tick: 0 });
		const lit = (left: number, top: number, side: number): number[] =>
			Array.from({ length: side * side }, (_, index) => alphaAt(image, left + (index % side), top + Math.floor(index / side)));
		const nearest = lit(0, 0, 8);

		// Lit in the middle, never at the corners, and only partly near the edge.
		expect(alphaAt(image, 3, 3)).toBe(255);
		expect([alphaAt(image, 0, 0), alphaAt(image, 7, 7)]).toEqual([0, 0]);
		expect(nearest.filter((alpha) => alpha > 0).length).toBeGreaterThan(8);
		expect(nearest.filter((alpha) => alpha > 0).length).toBeLessThan(40);
		// The far flake is dimmer, and its 2 × 2 square keeps only the pixels its pattern allows.
		expect(lit(80, 80, 2).filter((alpha) => alpha > 0).every((alpha) => alpha === 120)).toBe(true);
	});

	it('swings flakes past an edge back onto the other side, skips flakes above the top, and draws no haze at zero', () => {
		const snow = create({ count: 2, haze: 0, sway: 0.1 });
		const { state } = snow;

		state.depth.set([0, 0]);
		state.shown.set([1, 1]);
		state.phase.set([0, 0]);
		state.x.set([0, 0]);
		state.y.set([0x80_00, -10]);
		const image = createImage(20, 20);

		// At tick 0 the triangle wave is −1: a swing of −2 samples from x = 0 lands at x = 18.
		GLYPHZ_SNOW.draw?.(state, image, { tick: 0 });
		expect(alphaAt(image, 18, 10)).toBe(120);
		expect(alphaAt(image, 0, 0)).toBe(0);
		// A quarter of the way through the swing it is 0; three quarters, 0 again on the way back.
		const later = createImage(20, 20);

		GLYPHZ_SNOW.draw?.(state, later, { tick: 60 });
		expect(alphaAt(later, 0, 10)).toBe(120);
		const back = createImage(20, 20);

		GLYPHZ_SNOW.draw?.(state, back, { tick: 180 });
		expect(alphaAt(back, 0, 10)).toBe(120);
	});
});
