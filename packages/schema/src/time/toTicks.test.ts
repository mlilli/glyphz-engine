import { describe, expect, it } from 'vitest';

import { GLYPHZ_TICKS_PER_SECOND, toTicks } from './toTicks.js';

describe('toTicks', () => {
	it.each([
		[0, 0],
		[1, 1],
		[16, 1],
		[17, 2],
		[50, 3],
		[1000, 60],
		[1001, 61],
		[3000, 180],
		[150_000, 9000],
		[3_600_000, 216_000],
	])('%i ms → %i ticks', (milliseconds, ticks) => {
		expect(toTicks(milliseconds)).toBe(ticks);
	});

	it('runs at 60 ticks per second', () => {
		expect(GLYPHZ_TICKS_PER_SECOND).toBe(60);
	});

	it.each([-1, Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])('rejects %s', (milliseconds) => {
		expect(() => toTicks(milliseconds)).toThrow(RangeError);
	});

	it('rejects a duration too long to convert exactly', () => {
		expect(() => toTicks(Number.MAX_SAFE_INTEGER)).toThrow(/too long/u);
	});
});
