import { describe, expect, it } from 'vitest';

import { GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS, GlyphZTickAccumulator } from './GlyphZTickAccumulator.js';

describe('GlyphZTickAccumulator', () => {
	it('emits 60 ticks per second of elapsed time, carrying the remainder', () => {
		const accumulator = new GlyphZTickAccumulator();
		let total = 0;

		for (let frame = 0; frame < 600; frame += 1) {
			total += accumulator.accumulate(1000 / 60);
		}
		expect(total).toBeGreaterThanOrEqual(599);
		expect(total).toBeLessThanOrEqual(600);
		expect(accumulator.accumulate(5)).toBe(0);
		expect(accumulator.accumulate(12)).toBe(1);
	});

	it('scales ticks by speed', () => {
		const slow = new GlyphZTickAccumulator({ speed: 0.8 });

		expect(slow.accumulate(250)).toBe(12);
		const fast = new GlyphZTickAccumulator({ maxCatchUpTicks: 1000, speed: 2 });

		expect(fast.accumulate(1000)).toBe(120);
	});

	it('bounds catch-up after a stall and drops the backlog', () => {
		const accumulator = new GlyphZTickAccumulator();

		expect(accumulator.accumulate(10_000)).toBe(GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS);
		expect(accumulator.accumulate(0)).toBe(0);
		expect(accumulator.accumulate(1000 / 60)).toBe(1);
	});

	it('drops a partial tick on reset', () => {
		const accumulator = new GlyphZTickAccumulator();

		expect(accumulator.accumulate(15)).toBe(0);
		accumulator.reset();
		expect(accumulator.accumulate(5)).toBe(0);
		expect(accumulator.accumulate(12)).toBe(1);
	});

	it.each([-1, Number.NaN, Number.POSITIVE_INFINITY])('rejects the elapsed time %d', (elapsed) => {
		expect(() => new GlyphZTickAccumulator().accumulate(elapsed)).toThrow(RangeError);
	});

	it.each([0, -1, Number.NaN])('rejects the speed %d', (speed) => {
		expect(() => new GlyphZTickAccumulator({ speed })).toThrow('speed must be a positive number');
	});

	it.each([0, 1.5])('rejects the catch-up bound %d', (maxCatchUpTicks) => {
		expect(() => new GlyphZTickAccumulator({ maxCatchUpTicks })).toThrow('maxCatchUpTicks must be a positive integer');
	});
});
