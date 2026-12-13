/**
 * The seeded random-number generator every GlyphZ behavior draws from.
 *
 * @remarks
 * Mulberry32 with its whole state in one unsigned 32-bit integer, so a stream can be read, saved and
 * restored exactly. Each behavior gets its own stream, seeded by {@link deriveStreamSeed} from the
 * scene seed and the behavior's stable id: adding, removing or reordering other behaviors never
 * shifts its sequence.
 *
 * The algorithm, the stream derivation and their known-answer tests are frozen. Changing any of
 * them changes every scene's output and is a breaking change.
 *
 * @packageDocumentation
 */

import { FNV1A_OFFSET_BASIS, fnv1aString, fnv1aUint32 } from './fnv1a.js';

const MULBERRY32_INCREMENT = 0x6d_2b_79_f5;
const UINT32_RANGE = 0x1_00_00_00_00;

/**
 * Check that a seed is an integer in the unsigned 32-bit range.
 *
 * @param seed - The candidate seed
 * @param label - What the seed is, for the error message
 * @returns The seed
 * @throws RangeError when the seed is not an integer from 0 to 4294967295
 */
export function assertSeed(seed: number, label: string): number {
	if (!Number.isInteger(seed) || seed < 0 || seed >= UINT32_RANGE) {
		throw new RangeError(`${label} must be an integer from 0 to 4294967295, got ${String(seed)}.`);
	}

	return seed;
}

/**
 * Derive a behavior's stream seed: FNV-1a over the scene seed (four bytes, least significant first)
 * followed by the behavior id as UTF-8.
 *
 * @param sceneSeed - The scene seed, an unsigned 32-bit integer
 * @param streamId - The behavior's stable id
 * @returns The stream's seed
 * @throws RangeError for a seed outside the unsigned 32-bit range
 *
 * @example
 *   const random = new GlyphZRandom(deriveStreamSeed(1982, 'cloud-bank'));
 */
export function deriveStreamSeed(sceneSeed: number, streamId: string): number {
	return fnv1aString(fnv1aUint32(FNV1A_OFFSET_BASIS, assertSeed(sceneSeed, 'The scene seed')), streamId);
}

/** A Mulberry32 stream whose complete state is {@link GlyphZRandom.state}. */
export class GlyphZRandom {
	private _state: number;

	/**
	 * @param seed - The initial state, an unsigned 32-bit integer
	 * @throws RangeError for a seed outside the unsigned 32-bit range
	 */
	constructor(seed: number) {
		this._state = assertSeed(seed, 'A random seed');
	}

	/** The complete generator state. Assigning a value saved earlier resumes that sequence exactly. */
	get state(): number {
		return this._state;
	}

	set state(value: number) {
		this._state = assertSeed(value, 'A random state');
	}

	/**
	 * The next value in [0, 1), with 32 bits of resolution.
	 *
	 * @returns A float from 0 inclusive to 1 exclusive
	 */
	nextFloat(): number {
		return this.nextUint32() / UINT32_RANGE;
	}

	/**
	 * The next integer in [0, `bound`).
	 *
	 * @remarks
	 * Scales one 32-bit draw, so for a bound that does not divide 2^32 some values are more likely
	 * by at most 1 part in 2^32 divided by the bound: negligible for scene effects.
	 *
	 * @param bound - An integer from 1 to 4294967296
	 * @returns An integer from 0 to `bound - 1`
	 * @throws RangeError for a bound outside that range
	 */
	nextInt(bound: number): number {
		if (!Number.isInteger(bound) || bound < 1 || bound > UINT32_RANGE) {
			throw new RangeError(`nextInt: the bound must be an integer from 1 to 4294967296, got ${String(bound)}.`);
		}

		return Math.floor(this.nextFloat() * bound);
	}

	/**
	 * The next unsigned 32-bit value.
	 *
	 * @returns An integer from 0 to 4294967295
	 */
	nextUint32(): number {
		this._state = (this._state + MULBERRY32_INCREMENT) >>> 0;
		let mixed = Math.imul(this._state ^ (this._state >>> 15), this._state | 1);

		mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);

		return (mixed ^ (mixed >>> 14)) >>> 0;
	}
}
