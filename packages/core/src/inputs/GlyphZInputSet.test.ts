import { type GlyphZInputDeclaration, GlyphZInputError } from '@glyphz/schema';
import { describe, expect, it } from 'vitest';

import { type GlyphZInputs, GlyphZInputSet } from './GlyphZInputSet.js';

const DECLARATIONS: Readonly<Record<string, GlyphZInputDeclaration>> = {
	cityPowered: { default: true, type: 'boolean' },
	label: { default: 'any', type: 'string' },
	mode: { default: 'day', enum: ['day', 'night'], type: 'string' },
	unbounded: { default: 0, type: 'number' },
	weather: { default: 0, maximum: 1, minimum: 0, type: 'number' },
};

describe('GlyphZInputSet', () => {
	it('starts from the declared defaults', () => {
		const inputs = new GlyphZInputSet(DECLARATIONS);

		expect(inputs.snapshot()).toEqual({ cityPowered: true, label: 'any', mode: 'day', unbounded: 0, weather: 0 });
		expect(Object.isFrozen(inputs.snapshot())).toBe(true);
		expect(inputs.valueOf('missing')).toBeUndefined();
		expect(new GlyphZInputSet().snapshot()).toEqual({});
	});

	it('checks and commits a valid patch', () => {
		const inputs = new GlyphZInputSet(DECLARATIONS);
		const entries = inputs.check({ cityPowered: false, label: 'x', mode: 'night', unbounded: -1e9, weather: 0.5 });

		expect([...entries.keys()]).toEqual(['cityPowered', 'label', 'mode', 'unbounded', 'weather']);
		expect(inputs.valueOf('cityPowered')).toBe(true);
		inputs.commit(entries);
		expect(inputs.valueOf('cityPowered')).toBe(false);
		expect(inputs.valueOf('weather')).toBe(0.5);
	});

	it.each<[string, GlyphZInputs, string]>([
		['an undeclared key', { nope: 1 }, "'nope' is not a declared input"],
		['a wrong boolean', { cityPowered: 'yes' }, "'cityPowered': expected a boolean, got \"yes\""],
		['a non-finite number', { weather: Number.NaN }, "'weather': expected a finite number, got NaN"],
		['a string for a number', { weather: '1' }, "'weather': expected a finite number"],
		['a number above the maximum', { weather: 2 }, "'weather': expected a number from 0 to 1, got 2"],
		['a number below the minimum', { weather: -1 }, 'expected a number from 0 to 1'],
		['a non-string', { label: 3 }, "'label': expected a string, got 3"],
		['a value outside the enum', { mode: 'dusk' }, "'mode': expected one of day, night"],
		['null', { cityPowered: null }, 'expected a boolean, got null'],
	])('rejects the whole patch for %s', (_label, patch, message) => {
		const inputs = new GlyphZInputSet(DECLARATIONS);

		expect(() => inputs.check({ mode: 'night', ...patch })).toThrow(GlyphZInputError);
		expect(() => inputs.check(patch)).toThrow(message);
		expect(inputs.valueOf('mode')).toBe('day');
	});

	it('reports every problem at once', () => {
		expect(() => new GlyphZInputSet(DECLARATIONS).check({ cityPowered: 1, nope: true })).toThrow(
			"Invalid inputs: 'cityPowered': expected a boolean, got 1; 'nope' is not a declared input.",
		);
	});

	it('states one-sided bounds', () => {
		const inputs = new GlyphZInputSet({ high: { default: 0, maximum: 5, type: 'number' }, low: { default: 0, minimum: 0, type: 'number' } });

		expect(() => inputs.check({ low: -1 })).toThrow('from 0 to ∞');
		expect(() => inputs.check({ high: 6 })).toThrow('from -∞ to 5');
	});

	it('drops undeclared keys in non-strict mode', () => {
		const inputs = new GlyphZInputSet(DECLARATIONS, false);

		expect([...inputs.check({ cityPowered: false, nope: 1 }).keys()]).toEqual(['cityPowered']);
	});

	it('resolves a snapshot, returning omitted inputs to their defaults', () => {
		const inputs = new GlyphZInputSet(DECLARATIONS);

		inputs.commit(inputs.check({ cityPowered: false, weather: 1 }));
		const resolved = inputs.resolveSnapshot({ weather: 0.25 });

		expect(Object.fromEntries(resolved)).toEqual({ cityPowered: true, label: 'any', mode: 'day', unbounded: 0, weather: 0.25 });
		expect(inputs.valueOf('cityPowered')).toBe(false);
		expect(() => inputs.resolveSnapshot({ weather: 5 })).toThrow(GlyphZInputError);
	});
});
