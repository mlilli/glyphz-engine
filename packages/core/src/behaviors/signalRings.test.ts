import { describe, expect, it } from 'vitest';

import type { GlyphZInputScalar } from '../inputs/GlyphZInputSet.js';
import type { GlyphZTickContext } from '../registry/GlyphZBehaviorRegistry.js';

import { createImage, type GlyphZImage } from '../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../random/GlyphZRandom.js';
import { GLYPHZ_SIGNAL_RINGS, signalRingBrightness, type SignalRingsState } from './signalRings.js';

type Values = Record<string, GlyphZInputScalar>;

const context = (values: Values = {}, changed: readonly string[] = []): GlyphZTickContext => ({
	changed: (name) => changed.includes(name),
	id: 'signal',
	input: (name) => values[name],
	random: new GlyphZRandom(1),
	tick: 0,
});

const create = (config: Record<string, number | string>, values: Values = {}): SignalRingsState =>
	GLYPHZ_SIGNAL_RINGS.initialize(GLYPHZ_SIGNAL_RINGS.configure(config), context(values));

const step = (state: SignalRingsState, ticks: number, values: Values = {}, changed: readonly string[] = []): void => {
	for (let tick = 0; tick < ticks; tick += 1) {
		GLYPHZ_SIGNAL_RINGS.update?.(state, context(values, tick === 0 ? changed : []));
	}
};

const ages = (state: SignalRingsState): number[] => [...state.age].filter((age) => age >= 0).sort((a, b) => a - b);

const alphaAt = (image: GlyphZImage, x: number, y: number): number => image.data[(y * image.width + x) * 4 + 3] as number;

describe('glyphz.particles.signal-rings', () => {
	it('reads its config, with defaults', () => {
		expect(GLYPHZ_SIGNAL_RINGS.configure(undefined)).toEqual({
			activeInput: undefined,
			color: 0x00_cc_ff,
			lifetime: 108,
			originX: 0.5,
			originY: 0.5,
			period: 90,
			pulseInput: undefined,
			pulseRings: 3,
			pulseSpacing: 15,
			radius: 0.2,
			shape: 'arc',
			thickness: 0.01,
		});
		expect(() => GLYPHZ_SIGNAL_RINGS.configure({ activeInput: 'Not-a-name' })).toThrow("'activeInput' must be an input name");
		expect(() => GLYPHZ_SIGNAL_RINGS.configure({ shape: 'square' })).toThrow("'shape' must be one of arc, ring");
		expect(() => GLYPHZ_SIGNAL_RINGS.configure({ rings: 2 })).toThrow("unknown config key 'rings'");
	});

	it('declares the inputs it reads', () => {
		expect(GLYPHZ_SIGNAL_RINGS.reads?.(GLYPHZ_SIGNAL_RINGS.configure(undefined))).toEqual({});
		expect(GLYPHZ_SIGNAL_RINGS.reads?.(GLYPHZ_SIGNAL_RINGS.configure({ activeInput: 'on', pulseInput: 'pulse' }))).toEqual({ on: 'boolean', pulse: 'number' });
	});

	it('fades a ring from full brightness to nothing, faster toward the end', () => {
		expect([0, 50, 90, 100, 120].map((age) => signalRingBrightness(age, 100))).toEqual([255, 191, 48, 0, 0]);
	});

	it('runs steadily with no inputs, a ring every period, each expiring after its lifetime', () => {
		const state = create({ lifetimeMs: 1000, periodMs: 500 });

		expect(ages(state)).toEqual([0, 30]);
		step(state, 30);
		expect(ages(state)).toEqual([0, 30]);
		step(state, 10);
		expect(ages(state)).toEqual([10, 40]);
	});

	it('follows its active input: off starts empty, turning on sends a ring at once, turning off stops new ones', () => {
		const state = create({ activeInput: 'on', lifetimeMs: 1000, periodMs: 500 }, { on: false });

		expect(ages(state)).toEqual([]);
		step(state, 1, { on: true });
		expect(ages(state)).toEqual([0]);
		step(state, 30, { on: true });
		expect(ages(state)).toEqual([0, 30]);
		step(state, 61, { on: false });
		expect(ages(state)).toEqual([]);
	});

	it('sends a burst for each pulse change, and only pulses when only a pulse input is given', () => {
		const state = create({ pulseInput: 'pulse', pulseRings: 2, pulseSpacingMs: 100 }, { pulse: 0 });

		expect(ages(state)).toEqual([]);
		step(state, 20, { pulse: 0 });
		expect(ages(state)).toEqual([]);
		step(state, 7, { pulse: 1 }, ['pulse']);
		expect(ages(state)).toEqual([0, 6]);
		step(state, 120, { pulse: 1 });
		expect(ages(state)).toEqual([]);
	});

	it('reuses the oldest ring when every slot is busy', () => {
		const state = create({ lifetimeMs: 10_000, periodMs: 10_000, pulseInput: 'pulse', pulseRings: 1 });

		state.age.set([5, 9]);
		step(state, 1, {}, ['pulse']);
		expect([...state.age]).toEqual([6, 0]);
	});

	it('draws an upward arc or a full ring at the ring radius, keeping brighter pixels', () => {
		const config = { color: '#102030', lifetimeMs: 1000, originX: 0.5, originY: 0.5, periodMs: 10_000, radius: 0.5, thickness: 0.05 };
		const arc = create(config);
		const ring = create({ ...config, shape: 'ring' });

		arc.age.set([30]);
		ring.age.set([30]);
		const arcImage = createImage(40, 40);
		const ringImage = createImage(40, 40);

		GLYPHZ_SIGNAL_RINGS.draw?.(arc, arcImage, { tick: 0 });
		GLYPHZ_SIGNAL_RINGS.draw?.(ring, ringImage, { tick: 0 });
		// Half the lifetime: radius 10 of 40, brightness (1 − (30/60)²) · 255.
		expect(alphaAt(arcImage, 20, 10)).toBe(191);
		expect([...arcImage.data.subarray((10 * 40 + 20) * 4, (10 * 40 + 20) * 4 + 3)]).toEqual([0x10, 0x20, 0x30]);
		expect(alphaAt(arcImage, 20, 29)).toBe(0);
		expect(alphaAt(arcImage, 10, 20)).toBe(0);
		expect(alphaAt(arcImage, 20, 20)).toBe(0);
		expect(alphaAt(ringImage, 20, 29)).toBe(191);
		expect(alphaAt(ringImage, 10, 20)).toBe(191);

		const lit = createImage(40, 40);

		lit.data[(10 * 40 + 20) * 4 + 3] = 220;
		GLYPHZ_SIGNAL_RINGS.draw?.(arc, lit, { tick: 0 });
		expect(alphaAt(lit, 20, 10)).toBe(220);
	});

	it('draws a new ring as a dot and clips at the layer edges', () => {
		const state = create({ originX: 0.125, originY: 0.125, shape: 'ring', thickness: 0 });

		state.age.set([0, 60, -1, -1, -1]);
		const image = createImage(4, 4);

		GLYPHZ_SIGNAL_RINGS.draw?.(state, image, { tick: 0 });
		expect(alphaAt(image, 0, 0)).toBe(255);
		expect(alphaAt(image, 1, 1)).toBe(0);
	});
});
