import { describe, expect, it } from 'vitest';

import { sinCosDegrees } from './degrees.js';

describe('sinCosDegrees', () => {
	it('is exact at the quarter turns, whatever the winding', () => {
		expect([0, 90, 180, 270, 360, -90, 450].map((angle) => sinCosDegrees(angle))).toEqual([
			{ cos: 1, sin: 0 },
			{ cos: -0, sin: 1 },
			{ cos: -1, sin: -0 },
			{ cos: 0, sin: -1 },
			{ cos: 1, sin: 0 },
			{ cos: 0, sin: -1 },
			{ cos: -0, sin: 1 },
		]);
	});

	it('agrees with Math.sin and Math.cos to 1e-12 everywhere', () => {
		for (let angle = -720; angle <= 720; angle += 0.37) {
			const { cos, sin } = sinCosDegrees(angle);
			const radians = (angle * Math.PI) / 180;

			expect(Math.abs(sin - Math.sin(radians))).toBeLessThan(1e-12);
			expect(Math.abs(cos - Math.cos(radians))).toBeLessThan(1e-12);
		}
	});
});
