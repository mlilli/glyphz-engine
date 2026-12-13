/**
 * FNV-1a, 32-bit.
 *
 * @remarks
 * The hash that derives each behavior's random stream from the scene seed and the behavior's id,
 * and that fingerprints cell buffers in tests. Text is hashed as UTF-8 bytes, so the result does
 * not depend on how a runtime stores strings. Part of the frozen determinism contract: changing it
 * changes every scene's random sequences.
 *
 * @packageDocumentation
 */

/** The FNV-1a 32-bit offset basis. */
export const FNV1A_OFFSET_BASIS = 0x81_1c_9d_c5;

const FNV1A_PRIME = 0x01_00_01_93;

/**
 * Fold one byte into a running FNV-1a hash.
 *
 * @param hash - The hash so far, as an unsigned 32-bit integer
 * @param byte - A byte, 0–255
 * @returns The new hash, as an unsigned 32-bit integer
 */
export function fnv1aByte(hash: number, byte: number): number {
	return Math.imul(hash ^ byte, FNV1A_PRIME) >>> 0;
}

/**
 * Fold an unsigned 32-bit integer into a running FNV-1a hash, least significant byte first.
 *
 * @param hash - The hash so far
 * @param value - The value; reduced modulo 2^32
 * @returns The new hash
 */
export function fnv1aUint32(hash: number, value: number): number {
	const word = value >>> 0;
	let next = fnv1aByte(hash, word & 0xff);

	next = fnv1aByte(next, (word >>> 8) & 0xff);
	next = fnv1aByte(next, (word >>> 16) & 0xff);

	return fnv1aByte(next, word >>> 24);
}

/**
 * Fold a string into a running FNV-1a hash as its UTF-8 bytes.
 *
 * @remarks
 * A lone surrogate, which has no UTF-8 form, is hashed as U+FFFD, as `TextEncoder` would encode it.
 *
 * @param hash - The hash so far
 * @param text - The text
 * @returns The new hash
 */
export function fnv1aString(hash: number, text: string): number {
	let next = hash;

	for (const character of text) {
		const codePoint = character.codePointAt(0) as number;
		const scalar = codePoint >= 0xd8_00 && codePoint <= 0xdf_ff ? 0xff_fd : codePoint;

		if (scalar < 0x80) {
			next = fnv1aByte(next, scalar);
		} else if (scalar < 0x8_00) {
			next = fnv1aByte(next, 0xc0 | (scalar >>> 6));
			next = fnv1aByte(next, 0x80 | (scalar & 0x3f));
		} else if (scalar < 0x1_00_00) {
			next = fnv1aByte(next, 0xe0 | (scalar >>> 12));
			next = fnv1aByte(next, 0x80 | ((scalar >>> 6) & 0x3f));
			next = fnv1aByte(next, 0x80 | (scalar & 0x3f));
		} else {
			next = fnv1aByte(next, 0xf0 | (scalar >>> 18));
			next = fnv1aByte(next, 0x80 | ((scalar >>> 12) & 0x3f));
			next = fnv1aByte(next, 0x80 | ((scalar >>> 6) & 0x3f));
			next = fnv1aByte(next, 0x80 | (scalar & 0x3f));
		}
	}

	return next;
}
