import { describe, expect, it } from 'vitest';

import type { GlyphZTickContext } from '../registry/GlyphZBehaviorRegistry.js';

import { createImage } from '../pixels/GlyphZImage.js';
import { GlyphZRandom } from '../random/GlyphZRandom.js';
import { checkKeys, readColor, readNumber, readOption } from './config.js';
import { GLYPHZ_DRIFT, GLYPHZ_GRADIENT, GLYPHZ_STARFIELD } from './index.js';

const context = (seed = 1): GlyphZTickContext => ({ changed: () => false, id: 'instance', input: () => undefined, random: new GlyphZRandom(seed), tick: 0 });

describe('config readers', () => {
	it('rejects unknown keys and accepts an absent config', () => {
		expect(checkKeys(undefined, ['a'])).toEqual({});
		expect(() => checkKeys({ b: 1 }, ['a', 'c'])).toThrow("unknown config key 'b'; expected a, c");
	});

	it('reads colors, numbers and options with fallbacks', () => {
		expect(readColor({}, 'color', '#010203')).toBe(0x01_02_03);
		expect(() => readColor({ color: 3 }, 'color', '#000000')).toThrow("'color' must be a '#rrggbb' color");
		expect(() => readColor({ color: 'red' }, 'color', '#000000')).toThrow(RangeError);
		expect(readNumber({}, 'n', { fallback: 2, maximum: 3, minimum: 0 })).toBe(2);
		expect(readNumber({ n: 2.5 }, 'n', { fallback: 0, maximum: 3, minimum: 0 })).toBe(2.5);
		expect(readOption({}, 'mode', ['a', 'b'])).toBe('a');
		expect(readOption({ mode: 'b' }, 'mode', ['a', 'b'])).toBe('b');
		expect(() => readOption({ mode: 'c' }, 'mode', ['a', 'b'])).toThrow("'mode' must be one of a, b");
	});

	it.each([{ n: 'x' }, { n: Number.NaN }, { n: -1 }, { n: 4 }, { n: 1.5 }])('rejects %j as an integer from 0 to 3', (config) => {
		expect(() => readNumber(config, 'n', { fallback: 0, integer: true, maximum: 3, minimum: 0 })).toThrow("'n' must be an integer from 0 to 3");
	});

	it('describes a non-integer range as a number', () => {
		expect(() => readNumber({ n: 9 }, 'n', { fallback: 0, maximum: 3, minimum: 0 })).toThrow("'n' must be a number from 0 to 3");
	});
});

describe('glyphz.procedural.gradient', () => {
	it('defaults to a vertical black-to-white gradient', () => {
		const state = GLYPHZ_GRADIENT.initialize(GLYPHZ_GRADIENT.configure(undefined), context());
		const image = createImage(1, 3);

		GLYPHZ_GRADIENT.draw?.(state, image, { tick: 0 });
		expect([...image.data]).toEqual([0, 0, 0, 255, 128, 128, 128, 255, 255, 255, 255, 255]);
	});

	it('runs horizontally between configured colors', () => {
		const configuration = GLYPHZ_GRADIENT.configure({ direction: 'horizontal', from: '#ff0000', to: '#0000ff' });
		const image = createImage(2, 1);

		GLYPHZ_GRADIENT.draw?.(GLYPHZ_GRADIENT.initialize(configuration, context()), image, { tick: 0 });
		expect([...image.data]).toEqual([255, 0, 0, 255, 0, 0, 255, 255]);
	});

	it('fills a one-sample layer with the start color', () => {
		const image = createImage(1, 1);

		GLYPHZ_GRADIENT.draw?.(GLYPHZ_GRADIENT.configure({ from: '#123456' }), image, { tick: 0 });
		expect([...image.data]).toEqual([0x12, 0x34, 0x56, 255]);
	});

	it('rejects a bad config', () => {
		expect(() => GLYPHZ_GRADIENT.configure({ direction: 'diagonal' })).toThrow(RangeError);
		expect(() => GLYPHZ_GRADIENT.configure({ speed: 1 })).toThrow('unknown config key');
	});
});

describe('glyphz.procedural.starfield', () => {
	it('places the same stars for the same stream', () => {
		const configuration = GLYPHZ_STARFIELD.configure({ count: 32 });
		const first = GLYPHZ_STARFIELD.initialize(configuration, context(5));
		const second = GLYPHZ_STARFIELD.initialize(configuration, context(5));
		const other = GLYPHZ_STARFIELD.initialize(configuration, context(6));

		expect(second).toEqual(first);
		expect(other.x).not.toEqual(first.x);
		expect(first.brightness.every((value) => value >= 128)).toBe(true);
	});

	it('twinkles the configured number of stars per tick, from its own stream', () => {
		const configuration = GLYPHZ_STARFIELD.configure({ count: 8, twinkle: 3 });
		const tick = { ...context(9), tick: 0 };
		const state = GLYPHZ_STARFIELD.initialize(configuration, tick);
		const before = [...state.brightness];

		GLYPHZ_STARFIELD.update?.(state, tick);
		expect([...state.brightness]).not.toEqual(before);
		const still = GLYPHZ_STARFIELD.initialize(GLYPHZ_STARFIELD.configure({ count: 8, twinkle: 0 }), tick);
		const frozen = [...still.brightness];

		GLYPHZ_STARFIELD.update?.(still, tick);
		expect([...still.brightness]).toEqual(frozen);
	});

	it('draws each star at its fixed-point position, brightest on overlap', () => {
		const state = {
			brightness: Uint8Array.of(100, 200, 50),
			color: 0x10_20_30,
			twinkle: 0,
			x: Uint16Array.of(0, 0, 0x80_00),
			y: Uint16Array.of(0, 0, 0xff_ff),
		};
		const image = createImage(2, 2);

		GLYPHZ_STARFIELD.draw?.(state, image, { tick: 0 });
		expect([...image.data.slice(0, 4)]).toEqual([0x10, 0x20, 0x30, 200]);
		expect([...image.data.slice(12, 16)]).toEqual([0x10, 0x20, 0x30, 50]);
		expect(image.data[7]).toBe(0);

		const dim = { ...state, brightness: Uint8Array.of(200, 100, 50) };
		const second = createImage(2, 2);

		GLYPHZ_STARFIELD.draw?.(dim, second, { tick: 0 });
		expect(second.data[3]).toBe(200);
	});

	it('rejects a bad config', () => {
		expect(() => GLYPHZ_STARFIELD.configure({ count: 0 })).toThrow("'count' must be an integer from 1 to 4096");
		expect(() => GLYPHZ_STARFIELD.configure({ twinkle: 65 })).toThrow(RangeError);
	});
});

describe('glyphz.motion.drift', () => {
	it('moves by a whole number of millionths per tick', () => {
		const state = GLYPHZ_DRIFT.initialize(GLYPHZ_DRIFT.configure({ velocityX: 0.06, velocityY: -0.12 }), context());
		const tick = { ...context(), tick: 0 };

		expect(GLYPHZ_DRIFT.evaluate?.(state, { tick: 0 })).toEqual({ offsetX: 0, offsetY: 0 });
		for (let step = 0; step < 60; step += 1) {
			GLYPHZ_DRIFT.update?.(state, tick);
		}
		expect(GLYPHZ_DRIFT.evaluate?.(state, { tick: 60 })).toEqual({ offsetX: 0.06, offsetY: -0.12 });
	});

	it('defaults to standing still and rejects a bad config', () => {
		expect(GLYPHZ_DRIFT.configure(undefined)).toEqual({ stepX: 0, stepY: 0 });
		expect(() => GLYPHZ_DRIFT.configure({ velocityX: 11 })).toThrow("'velocityX' must be a number from -10 to 10");
	});
});
