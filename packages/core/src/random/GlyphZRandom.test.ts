import { describe, expect, it } from 'vitest';

import { FNV1A_OFFSET_BASIS, fnv1aString, fnv1aUint32 } from './fnv1a.js';
import { deriveStreamSeed, GlyphZRandom } from './GlyphZRandom.js';

const draw = (random: GlyphZRandom, count: number): number[] => Array.from({ length: count }, () => random.nextUint32());

describe('fnv1a', () => {
	it.each([
		['', 0x81_1c_9d_c5],
		['a', 0xe4_0c_29_2c],
		['foobar', 0xbf_9c_f9_68],
	])('matches the published FNV-1a vector for %j', (text, expected) => {
		expect(fnv1aString(FNV1A_OFFSET_BASIS, text)).toBe(expected);
	});

	it('hashes text as UTF-8 bytes', () => {
		// 'é' is C3 A9, '€' is E2 82 AC, '😀' is F0 9F 98 80 in UTF-8.
		const byBytes = (bytes: readonly number[]): number =>
			bytes.reduce((hash, byte) => Math.imul(hash ^ byte, 0x01_00_01_93) >>> 0, FNV1A_OFFSET_BASIS);

		expect(fnv1aString(FNV1A_OFFSET_BASIS, 'é')).toBe(byBytes([0xc3, 0xa9]));
		expect(fnv1aString(FNV1A_OFFSET_BASIS, '€')).toBe(byBytes([0xe2, 0x82, 0xac]));
		expect(fnv1aString(FNV1A_OFFSET_BASIS, '😀')).toBe(byBytes([0xf0, 0x9f, 0x98, 0x80]));
		expect(fnv1aString(FNV1A_OFFSET_BASIS, '\uD800')).toBe(byBytes([0xef, 0xbf, 0xbd]));
	});

	it('hashes a 32-bit value least significant byte first', () => {
		const byBytes = [0x78, 0x56, 0x34, 0x12].reduce((hash, byte) => Math.imul(hash ^ byte, 0x01_00_01_93) >>> 0, FNV1A_OFFSET_BASIS);

		expect(fnv1aUint32(FNV1A_OFFSET_BASIS, 0x12_34_56_78)).toBe(byBytes);
	});
});

describe('GlyphZRandom', () => {
	// Known answers, identical to the Mulberry32 used for Filter EngineZ's seeded fixtures. Frozen.
	it.each([
		[0, [1_144_304_738, 1_416_247, 958_946_056, 627_933_444, 2_007_157_716]],
		[1, [2_693_262_067, 11_749_833, 2_265_367_787, 4_213_581_821, 4_159_151_403]],
		[1982, [3_758_806_089, 599_199_251, 3_275_837_645, 1_378_578_875, 3_738_236_504]],
		[4_294_967_295, [3_850_105_811, 813_802_916, 3_073_704_848, 4_054_706_436, 3_630_262_831]],
	])('produces the frozen Mulberry32 sequence for seed %i', (seed, expected) => {
		expect(draw(new GlyphZRandom(seed), 5)).toEqual(expected);
	});

	it('resumes a sequence exactly from a saved state', () => {
		const random = new GlyphZRandom(42);

		draw(random, 3);
		const saved = random.state;
		const continued = draw(random, 4);

		random.state = saved;
		expect(draw(random, 4)).toEqual(continued);
		expect(draw(new GlyphZRandom(saved), 4)).toEqual(continued);
	});

	it('scales draws to floats and bounded integers', () => {
		const random = new GlyphZRandom(1982);

		expect(random.nextFloat()).toBe(3_758_806_089 / 4_294_967_296);
		expect(random.nextInt(10)).toBe(Math.floor((599_199_251 / 4_294_967_296) * 10));
		expect(random.nextInt(1)).toBe(0);
		expect(random.nextInt(4_294_967_296)).toBe(1_378_578_875);
	});

	it.each([-1, 1.5, 4_294_967_296, Number.NaN])('rejects the seed %d', (seed) => {
		expect(() => new GlyphZRandom(seed)).toThrow(RangeError);
		expect(() => {
			new GlyphZRandom(0).state = seed;
		}).toThrow(RangeError);
		expect(() => deriveStreamSeed(seed, 'stream')).toThrow('The scene seed must be an integer');
	});

	it.each([0, 0.5, 4_294_967_297, Number.POSITIVE_INFINITY])('rejects the bound %d', (bound) => {
		expect(() => new GlyphZRandom(1).nextInt(bound)).toThrow(RangeError);
	});
});

describe('deriveStreamSeed', () => {
	it('is FNV-1a over the seed bytes then the id', () => {
		expect(deriveStreamSeed(1982, 'cloud-bank')).toBe(fnv1aString(fnv1aUint32(FNV1A_OFFSET_BASIS, 1982), 'cloud-bank'));
	});

	it('gives independent streams per id and per scene seed', () => {
		const seeds = new Set([
			deriveStreamSeed(1982, 'a'),
			deriveStreamSeed(1982, 'b'),
			deriveStreamSeed(1983, 'a'),
			deriveStreamSeed(1982, 'ab'),
		]);

		expect(seeds.size).toBe(4);
	});

	it('produces the frozen stream seeds', () => {
		expect([deriveStreamSeed(0, ''), deriveStreamSeed(1982, 'cloud-bank'), deriveStreamSeed(4_294_967_295, 'stars')]).toMatchInlineSnapshot(`
			[
			  1268118805,
			  708193560,
			  3708938722,
			]
		`);
	});
});
