import { describe, expect, it } from 'vitest';

import { hourSpan, opacityAtHour } from './hourKeys.js';

describe('hourSpan', () => {
	const KEYS = [{ hour: 6 }, { hour: 12 }, { hour: 18 }];

	it('finds the entries around an hour and how far between them it is', () => {
		expect(hourSpan(KEYS, 9)).toEqual({ amount: 0.5, next: { hour: 12 }, previous: { hour: 6 } });
		expect(hourSpan(KEYS, 12)).toEqual({ amount: 0, next: { hour: 18 }, previous: { hour: 12 } });
	});

	it('crosses midnight from the last entry to the first', () => {
		expect(hourSpan(KEYS, 0)).toEqual({ amount: 0.5, next: { hour: 6 }, previous: { hour: 18 } });
		expect(hourSpan(KEYS, 21)).toEqual({ amount: 0.25, next: { hour: 6 }, previous: { hour: 18 } });
	});

	it('holds a single entry all day', () => {
		expect(hourSpan([{ hour: 6 }], 3)).toEqual({ amount: 0.875, next: { hour: 6 }, previous: { hour: 6 } });
	});
});

describe('opacityAtHour', () => {
	it('interpolates opacity, across midnight too', () => {
		const keys = [
			{ hour: 6, opacity: 0 },
			{ hour: 12, opacity: 1 },
		];

		expect(opacityAtHour(keys, 9)).toBe(0.5);
		expect(opacityAtHour(keys, 12)).toBe(1);
		expect(opacityAtHour(keys, 21)).toBe(0.5);
		expect(opacityAtHour([{ hour: 6, opacity: 0.4 }], 20)).toBe(0.4);
	});
});
