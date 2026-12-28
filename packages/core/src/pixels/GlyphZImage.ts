/**
 * RGBA images and the sample buffer scenes are composed into.
 *
 * @remarks
 * {@link GlyphZImage} has the same shape as the DOM's `ImageData` (width, height, 8-bit RGBA with
 * straight alpha), so a decoded image can be handed to core without copying, yet core never
 * touches the DOM. {@link GlyphZSampleBuffer} is the opaque RGB composition target a rendering
 * strategy reads: one sample per sub-cell position, for example four per cell for ANSI quadrants.
 *
 * @packageDocumentation
 */

/** An 8-bit RGBA image with straight alpha, row-major. `ImageData` satisfies it. */
export interface GlyphZImage {
	readonly data: Uint8ClampedArray;
	readonly height: number;
	readonly width: number;
}

/**
 * Create a transparent image.
 *
 * @param width - Width in pixels, a positive integer
 * @param height - Height in pixels, a positive integer
 * @returns The image
 * @throws RangeError for a size that is not a positive integer
 */
export function createImage(width: number, height: number): GlyphZImage {
	if (!Number.isInteger(width) || !Number.isInteger(height) || width < 1 || height < 1) {
		throw new RangeError(`createImage: expected a positive integer size, got ${String(width)}×${String(height)}.`);
	}

	return { data: new Uint8ClampedArray(width * height * 4), height, width };
}

/** An opaque RGB float buffer, channels 0–255, row-major. */
export class GlyphZSampleBuffer {
	/** Three channels per sample. */
	readonly data: Float32Array;

	/** Rows of samples. */
	readonly height: number;

	/** Samples per row. */
	readonly width: number;

	/**
	 * @param width - Samples per row, a positive integer
	 * @param height - Rows, a positive integer
	 */
	constructor(width: number, height: number) {
		this.width = width;
		this.height = height;
		this.data = new Float32Array(width * height * 3);
	}

	/**
	 * Fill every sample with one color.
	 *
	 * @param color - A packed `0xRRGGBB` color
	 */
	fill(color: number): void {
		const red = color >>> 16;
		const green = (color >>> 8) & 0xff;
		const blue = color & 0xff;

		for (let offset = 0; offset < this.data.length; offset += 3) {
			this.data[offset] = red;
			this.data[offset + 1] = green;
			this.data[offset + 2] = blue;
		}
	}
}

/** A pixel rectangle: `left` and `top` inclusive, `right` and `bottom` exclusive. */
export interface GlyphZRect {
	readonly bottom: number;
	readonly left: number;
	readonly right: number;
	readonly top: number;
}

/**
 * Blend one color over a rectangle of the sample buffer, clipped to the buffer.
 *
 * @param target - The sample buffer
 * @param rect - Where, in samples
 * @param color - A packed `0xRRGGBB` color
 * @param alpha - Coverage, 0–1
 */
export function blendSolid(target: GlyphZSampleBuffer, rect: GlyphZRect, color: number, alpha: number): void {
	const red = color >>> 16;
	const green = (color >>> 8) & 0xff;
	const blue = color & 0xff;
	const left = Math.max(rect.left, 0);
	const right = Math.min(rect.right, target.width);

	for (let row = Math.max(rect.top, 0); row < Math.min(rect.bottom, target.height); row += 1) {
		for (let column = left; column < right; column += 1) {
			const offset = (row * target.width + column) * 3;
			const data = target.data;

			data[offset] = (data[offset] as number) + (red - (data[offset] as number)) * alpha;
			data[offset + 1] = (data[offset + 1] as number) + (green - (data[offset + 1] as number)) * alpha;
			data[offset + 2] = (data[offset + 2] as number) + (blue - (data[offset + 2] as number)) * alpha;
		}
	}
}

/**
 * Blend an image whose size equals the rectangle over the sample buffer, clipped to the buffer.
 *
 * @param target - The sample buffer
 * @param rect - Where, in samples; its size must equal the image's
 * @param image - The image, straight alpha
 * @param opacity - Extra coverage multiplier, 0–1
 */
export function blendImage(target: GlyphZSampleBuffer, rect: GlyphZRect, image: GlyphZImage, opacity: number): void {
	const left = Math.max(rect.left, 0);
	const right = Math.min(rect.right, target.width);
	const source = image.data;
	const data = target.data;

	for (let row = Math.max(rect.top, 0); row < Math.min(rect.bottom, target.height); row += 1) {
		for (let column = left; column < right; column += 1) {
			const sourceOffset = ((row - rect.top) * image.width + (column - rect.left)) * 4;
			const alpha = ((source[sourceOffset + 3] as number) / 255) * opacity;

			if (alpha > 0) {
				const offset = (row * target.width + column) * 3;

				data[offset] = (data[offset] as number) + ((source[sourceOffset] as number) - (data[offset] as number)) * alpha;
				data[offset + 1] = (data[offset + 1] as number) + ((source[sourceOffset + 1] as number) - (data[offset + 1] as number)) * alpha;
				data[offset + 2] = (data[offset + 2] as number) + ((source[sourceOffset + 2] as number) - (data[offset + 2] as number)) * alpha;
			}
		}
	}
}

/** For one output index along an axis: the source indices it covers and their weights. */
interface AxisSpan {
	readonly first: number;
	readonly weights: readonly number[];
}

/**
 * Split an axis of `sourceSize` pixels into `targetSize` equal spans.
 *
 * @param sourceSize - Source pixels along the axis
 * @param targetSize - Output pixels along the axis
 * @returns One span per output pixel
 */
function axisSpans(sourceSize: number, targetSize: number): readonly AxisSpan[] {
	const scale = sourceSize / targetSize;

	return Array.from({ length: targetSize }, (_unused, index) => {
		const start = index * scale;
		// Clamped: `targetSize * scale` can round a hair past the last pixel.
		const end = Math.min((index + 1) * scale, sourceSize);
		const first = Math.floor(start);
		const weights: number[] = [];

		for (let pixel = first; pixel < end; pixel += 1) {
			weights.push(Math.min(pixel + 1, end) - Math.max(pixel, start));
		}

		return { first, weights };
	});
}

/**
 * Resize an image by area averaging (a box filter). Alpha is premultiplied while averaging, so
 * transparent pixels never darken their neighbors.
 *
 * @param source - The image
 * @param width - Output width, a positive integer
 * @param height - Output height, a positive integer
 * @param region - The part of the source to resize, in whole pixels inside it; default all of it
 * @returns A new image of that size
 */
export function resampleImage(source: GlyphZImage, width: number, height: number, region?: GlyphZRect): GlyphZImage {
	const output = createImage(width, height);
	const { bottom, left, right, top } = region ?? { bottom: source.height, left: 0, right: source.width, top: 0 };
	const columns = axisSpans(right - left, width);
	const rows = axisSpans(bottom - top, height);

	rows.forEach((rowSpan, outputRow) => {
		columns.forEach((columnSpan, outputColumn) => {
			let red = 0;
			let green = 0;
			let blue = 0;
			let alpha = 0;
			let area = 0;

			rowSpan.weights.forEach((rowWeight, rowIndex) => {
				columnSpan.weights.forEach((columnWeight, columnIndex) => {
					const weight = rowWeight * columnWeight;
					const offset = ((top + rowSpan.first + rowIndex) * source.width + left + columnSpan.first + columnIndex) * 4;
					const pixelAlpha = (source.data[offset + 3] as number) * weight;

					red += (source.data[offset] as number) * pixelAlpha;
					green += (source.data[offset + 1] as number) * pixelAlpha;
					blue += (source.data[offset + 2] as number) * pixelAlpha;
					alpha += pixelAlpha;
					area += weight;
				});
			});
			const offset = (outputRow * width + outputColumn) * 4;

			if (alpha > 0) {
				output.data[offset] = Math.round(red / alpha);
				output.data[offset + 1] = Math.round(green / alpha);
				output.data[offset + 2] = Math.round(blue / alpha);
				output.data[offset + 3] = Math.round(alpha / area);
			}
		});
	});

	return output;
}
