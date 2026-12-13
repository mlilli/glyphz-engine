import type { GlyphZLightKeyframe } from '@glyphz/schema';

import { describe, expect, it } from 'vitest';

import { GLYPHZ_NEUTRAL_LIGHT, GlyphZLighting, hourAt, isNeutralLight } from './GlyphZLight.js';

const DAY: readonly GlyphZLightKeyframe[] = [
	{ ambient: { color: '#ffffff', intensity: 1 }, directional: { angle: 90, color: '#ffffff', intensity: 0.5 }, emissive: 0, hour: 12 },
	{ ambient: { color: '#000000', intensity: 0 }, hour: 18 },
];

const round = (values: readonly number[]): number[] => values.map((value) => Math.round(value * 1e9) / 1e9);

describe('GlyphZLighting', () => {
	const lighting = new GlyphZLighting(DAY);

	it('gives each keyframe its own light at its hour', () => {
		expect(lighting.lightAt(12)).toMatchObject({ ambient: [1, 1, 1], directional: [0.5, 0.5, 0.5], emissive: 0 });
		expect(round([lighting.lightAt(12).direction.x, lighting.lightAt(12).direction.y])).toEqual([1, 0]);
		expect(lighting.lightAt(18)).toMatchObject({ ambient: [0, 0, 0], directional: [0, 0, 0], emissive: 1 });
	});

	it('interpolates between keyframes, and across midnight from the last back to the first', () => {
		expect(lighting.lightAt(15).ambient).toEqual([0.5, 0.5, 0.5]);
		expect(lighting.lightAt(15).emissive).toBe(0.5);
		// From 18:00 to 12:00 the next day is 18 hours; 3:00 is half way.
		expect(lighting.lightAt(3).ambient).toEqual([0.5, 0.5, 0.5]);
		expect(lighting.lightAt(23).ambient).toEqual(round([5 / 18, 5 / 18, 5 / 18]).map((value) => expect.closeTo(value, 9) as number));
	});

	it('scales a color by its intensity, per channel', () => {
		const tinted = new GlyphZLighting([{ ambient: { color: '#ff8000', intensity: 2 }, hour: 0 }]);

		expect(round(tinted.lightAt(7).ambient)).toEqual([2, round([256 / 255])[0], 0]);
	});

	it('keeps one keyframe all day', () => {
		const single = new GlyphZLighting([{ ambient: { color: '#ffffff', intensity: 0.25 }, hour: 6 }]);

		expect([0, 6, 23.9].map((hour) => single.lightAt(hour).ambient)).toEqual([
			[0.25, 0.25, 0.25],
			[0.25, 0.25, 0.25],
			[0.25, 0.25, 0.25],
		]);
	});
});

describe('isNeutralLight', () => {
	it('is true only for white ambient light at intensity 1 with no directional light', () => {
		expect(isNeutralLight(GLYPHZ_NEUTRAL_LIGHT)).toBe(true);
		expect(isNeutralLight({ ...GLYPHZ_NEUTRAL_LIGHT, ambient: [1, 1, 0.9] })).toBe(false);
		expect(isNeutralLight({ ...GLYPHZ_NEUTRAL_LIGHT, directional: [0, 0.1, 0] })).toBe(false);
		expect(isNeutralLight({ ...GLYPHZ_NEUTRAL_LIGHT, emissive: 0 })).toBe(true);
	});
});

describe('hourAt', () => {
	const cycle = { dayLengthMs: 2000, startHour: 18, type: 'cycle' } as const;

	it('runs a cycle of scene time from its start hour, wrapping at midnight', () => {
		// 2000 ms is 120 ticks, so 5 ticks is one hour.
		expect([0, 5, 30, 60, 90, 120, 600].map((tick) => hourAt(cycle, tick, undefined, false))).toEqual([18, 19, 0, 6, 12, 18, 18]);
	});

	it('holds the start hour under reduced motion', () => {
		expect(hourAt(cycle, 30, undefined, true)).toBe(18);
	});

	it('returns a fixed hour, or the driving input with 24 as midnight', () => {
		expect(hourAt({ hour: 7.5, type: 'fixed' }, 99, undefined, false)).toBe(7.5);
		expect(hourAt({ input: 'worldHour', type: 'input' }, 0, 21, true)).toBe(21);
		expect(hourAt({ input: 'worldHour', type: 'input' }, 0, 24, false)).toBe(0);
	});
});
