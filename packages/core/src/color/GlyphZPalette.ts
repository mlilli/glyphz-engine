/**
 * Colors, color distance and indexed palettes.
 *
 * @remarks
 * Colors are packed as `0xRRGGBB` numbers: a value, not bytes in memory, so the layout never
 * depends on the platform's byte order. Distance is the "redmean" weighted RGB metric: much closer
 * to perceived difference than plain RGB distance, and made only of exact arithmetic, so every
 * JavaScript engine picks the same palette entry.
 *
 * @packageDocumentation
 */

const HEX_COLOR_PATTERN = /^#[\da-f]{6}$/iu;

/**
 * Parse a `#rrggbb` color.
 *
 * @param color - The color text
 * @returns The packed `0xRRGGBB` value
 * @throws RangeError for text that is not `#rrggbb`
 */
export function parseColor(color: string): number {
	if (!HEX_COLOR_PATTERN.test(color)) {
		throw new RangeError(`Expected a '#rrggbb' color, got '${color}'.`);
	}

	return Number.parseInt(color.slice(1), 16);
}

/**
 * Format a packed color as `#rrggbb`.
 *
 * @param color - A packed `0xRRGGBB` value
 * @returns The color text, lowercase
 */
export function formatColor(color: number): string {
	return `#${color.toString(16).padStart(6, '0')}`;
}

/**
 * Squared redmean distance between two colors given as channels, each 0–255.
 *
 * @param red1 - First red
 * @param green1 - First green
 * @param blue1 - First blue
 * @param red2 - Second red
 * @param green2 - Second green
 * @param blue2 - Second blue
 * @returns The weighted squared distance
 */

export function colorDistanceSquared(red1: number, green1: number, blue1: number, red2: number, green2: number, blue2: number): number {
	const redMean = (red1 + red2) / 2;
	const red = red1 - red2;
	const green = green1 - green2;
	const blue = blue1 - blue2;

	return (2 + redMean / 256) * red * red + 4 * green * green + (2 + (255 - redMean) / 256) * blue * blue;
}

/** The 16 standard ANSI terminal colors (xterm values), in ANSI order. The default palette. */
export const GLYPHZ_ANSI16_COLORS: readonly string[] = Object.freeze([
	'#000000',
	'#800000',
	'#008000',
	'#808000',
	'#000080',
	'#800080',
	'#008080',
	'#c0c0c0',
	'#808080',
	'#ff0000',
	'#00ff00',
	'#ffff00',
	'#0000ff',
	'#ff00ff',
	'#00ffff',
	'#ffffff',
]);

/** An indexed palette with nearest-color lookup. */
export class GlyphZPalette {
	/** Blue channel of each color, 0–255. */
	readonly blues: Float64Array;

	/** Packed `0xRRGGBB` colors, in palette order. */
	readonly colors: Uint32Array;

	/** Green channel of each color, 0–255. */
	readonly greens: Float64Array;

	/** Red channel of each color, 0–255. */
	readonly reds: Float64Array;

	/**
	 * @param colors - `#rrggbb` colors; at least one
	 * @throws RangeError for an empty list or a malformed color
	 */
	constructor(colors: readonly string[]) {
		if (colors.length === 0) {
			throw new RangeError('A palette needs at least one color.');
		}
		this.colors = Uint32Array.from(colors, parseColor);
		this.reds = Float64Array.from(this.colors, (color) => color >>> 16);
		this.greens = Float64Array.from(this.colors, (color) => (color >>> 8) & 0xff);
		this.blues = Float64Array.from(this.colors, (color) => color & 0xff);
	}

	/**
	 * The index of the closest palette color. Ties go to the lower index.
	 *
	 * @param red - Red, nominally 0–255; values outside the range are allowed
	 * @param green - Green
	 * @param blue - Blue
	 * @returns A palette index
	 */
	nearestIndex(red: number, green: number, blue: number): number {
		let bestIndex = 0;
		let bestDistance = Number.POSITIVE_INFINITY;

		for (let index = 0; index < this.colors.length; index += 1) {
			const distance = colorDistanceSquared(red, green, blue, this.reds[index] as number, this.greens[index] as number, this.blues[index] as number);

			if (distance < bestDistance) {
				bestDistance = distance;
				bestIndex = index;
			}
		}

		return bestIndex;
	}
}
