/**
 * Draws a native surface as a picture-tube screen: in perspective onto its layer's quad, on curved
 * glass with rounded corners, with visible pixel rows, a vignette, a glare and ordered dithering.
 *
 * @remarks
 * Every output pixel is mapped back through the inverse of the quad's projective transform to a
 * point on the glass, then through a barrel bulge to a point on the surface, which is sampled
 * bilinearly, so the picture is soft like a tube's rather than crisp. Pixel rows and columns get
 * dark gaps, averaged over the area each output pixel covers, so they show as pixels where the screen
 * is large and fade to an even tone where it is small, without beating against the output grid. Dithering works in cells about one surface pixel big, laid on the output grid so it cannot beat, with the
 * scene's Bayer strength, so the screen's texture matches the blocks around it. Only arithmetic and
 * square roots are used, so the result is the same in every browser. Pure: no canvas involved.
 *
 * @packageDocumentation
 */

import { createImage, GLYPHZ_BAYER_4X4, type GlyphZImage, type GlyphZOverlay } from '@glyphz/core';

/** A 3 × 3 projective matrix, row-major. */
type Matrix = readonly [number, number, number, number, number, number, number, number, number];

/** A point in output pixels. */
type Point = readonly [number, number];

/** Glass outside the picture, inside the curve: almost black. */
const BEZEL = 6;

/** The unit square, for a screen without a quad. */
const UNIT_QUAD = [
	{ x: 0, y: 0 },
	{ x: 1, y: 0 },
	{ x: 1, y: 1 },
	{ x: 0, y: 1 },
] as const;

/**
 * The projective transform taking the unit square to four corners (Heckbert's square-to-quad).
 *
 * @param corners - Top-left, top-right, bottom-right, bottom-left
 * @returns The matrix, mapping `(u, v, 1)` to homogeneous output coordinates
 */
export function squareToQuad(corners: readonly [Point, Point, Point, Point]): Matrix {
	const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = corners;
	const dx3 = x0 - x1 + x2 - x3;
	const dy3 = y0 - y1 + y2 - y3;

	if (dx3 === 0 && dy3 === 0) {
		return [x1 - x0, x3 - x0, x0, y1 - y0, y3 - y0, y0, 0, 0, 1];
	}
	const dx1 = x1 - x2;
	const dx2 = x3 - x2;
	const dy1 = y1 - y2;
	const dy2 = y3 - y2;
	const denominator = dx1 * dy2 - dx2 * dy1;
	const g = (dx3 * dy2 - dx2 * dy3) / denominator;
	const h = (dx1 * dy3 - dx3 * dy1) / denominator;

	return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

/** The inverse of a projective matrix, by its adjugate. */
export function invertMatrix([a, b, c, d, e, f, g, h, i]: Matrix): Matrix {
	const ei = e * i - f * h;
	const fg = f * g - d * i;
	const dh = d * h - e * g;
	const determinant = a * ei + b * fg + c * dh;

	return [
		ei / determinant,
		(c * h - b * i) / determinant,
		(b * f - c * e) / determinant,
		fg / determinant,
		(a * i - c * g) / determinant,
		(c * d - a * f) / determinant,
		dh / determinant,
		(b * g - a * h) / determinant,
		(a * e - b * d) / determinant,
	];
}

const clamp01 = (value: number): number => Math.min(Math.max(value, 0), 1);

/** The integral of a bump that is 1 at each pixel's middle and 0 at its edges, `4t − 4t²`, from 0 to `x`. */
const bumpIntegral = (x: number): number => {
	const whole = Math.floor(x);
	const t = x - whole;

	return (whole * 2) / 3 + 2 * t * t - (4 / 3) * t * t * t;
};

/** The pixel gap's darkness, 0–1, averaged over `width` surface pixels centered at `x`: 1/3 on average. */
const gapOver = (x: number, width: number): number => 1 - (bumpIntegral(x + width / 2) - bumpIntegral(x - width / 2)) / width;

/** Everything the per-pixel shading needs, worked out once per render. */
interface Shading {
	readonly curvature: number;
	/** Output pixels per dither cell: about one surface pixel, on the output grid so the pattern never beats. */
	readonly ditherBlock: number;
	readonly ditherStrength: number;
	readonly glare: number;
	readonly levels: number;
	readonly scanlines: number;
	readonly source: GlyphZImage;
	/** Surface pixels across one output pixel, horizontally and vertically. */
	readonly spanX: number;
	readonly spanY: number;
	readonly vignette: number;
}

/**
 * Render a surface as a screen of exactly `width × height` pixels, transparent outside the glass.
 *
 * @param overlay - The surface image, with its quad, screen effects and the scene's dithering
 * @param width - Output width in pixels
 * @param height - Output height in pixels
 * @returns RGBA pixels; alpha is the glass's coverage, antialiased at its edge
 */
export function renderScreen(overlay: Pick<GlyphZOverlay, 'dithering' | 'image' | 'quad' | 'screen'>, width: number, height: number): GlyphZImage {
	const output = createImage(width, height);
	const source = overlay.image;
	const screen = overlay.screen ?? {};
	const corners = (overlay.quad ?? UNIT_QUAD).map(({ x, y }) => [x * width, y * height] as const) as unknown as [Point, Point, Point, Point];
	const [m0, m1, m2, m3, m4, m5, m6, m7, m8] = invertMatrix(squareToQuad(corners));
	const side = (from: Point, to: Point): number => Math.sqrt((to[0] - from[0]) ** 2 + (to[1] - from[1]) ** 2);
	const glassWidth = (side(corners[0], corners[1]) + side(corners[3], corners[2])) / 2;
	const glassHeight = (side(corners[0], corners[3]) + side(corners[1], corners[2])) / 2;
	const radius = (screen.cornerRadius ?? 0) * Math.min(glassWidth, glassHeight);
	const levels = screen.ditherLevels ?? 0;
	const shading: Shading = {
		curvature: (screen.curvature ?? 0) * 0.3,
		ditherBlock: Math.max(1, Math.round(Math.min(glassWidth / source.width, glassHeight / source.height))),
		ditherStrength: levels > 1 && overlay.dithering?.algorithm === 'bayer' ? overlay.dithering.intensity : 0,
		glare: (screen.glare ?? 0) * 0.35,
		levels,
		// Rows closer than about 2.5 output pixels apart beat against the output grid, so they fade out from there to 1.25.
		scanlines: (screen.scanlines ?? 0) * clamp01((Math.min(glassWidth / source.width, glassHeight / source.height) - 1.25) / 1.25),
		source,
		spanX: source.width / glassWidth,
		spanY: source.height / glassHeight,
		vignette: screen.vignette ?? 0,
	};

	for (let row = 0; row < height; row += 1) {
		for (let column = 0; column < width; column += 1) {
			const x = column + 0.5;
			const y = row + 0.5;
			const w = m6 * x + m7 * y + m8;
			const u = (m0 * x + m1 * y + m2) / w;
			const v = (m3 * x + m4 * y + m5) / w;
			// Rounded-rectangle distance in glass pixels; negative inside.
			const qx = Math.abs(u - 0.5) * glassWidth - (glassWidth / 2 - radius);
			const qy = Math.abs(v - 0.5) * glassHeight - (glassHeight / 2 - radius);
			const outside = Math.sqrt(Math.max(qx, 0) ** 2 + Math.max(qy, 0) ** 2) + Math.min(Math.max(qx, qy), 0) - radius;
			const coverage = clamp01(0.5 - outside);

			if (coverage > 0) {
				shadePixel(shading, u, v, output.data, row * width + column, width);
				output.data[(row * width + column) * 4 + 3] = Math.round(coverage * 255);
			}
		}
	}

	return output;
}

/** One pixel of glass at `(u, v)`: the bulged picture, its pixel gaps, vignette, glare and dithering. */
function shadePixel(shading: Shading, u: number, v: number, data: Uint8ClampedArray, index: number, width: number): void {
	const offset = index * 4;
	const { source } = shading;
	const cx = u * 2 - 1;
	const cy = v * 2 - 1;
	const r2 = cx * cx + cy * cy;
	const bulge = 1 + shading.curvature * r2;
	const su = cx * bulge * 0.5 + 0.5;
	const sv = cy * bulge * 0.5 + 0.5;

	if (su < 0 || su >= 1 || sv < 0 || sv >= 1) {
		data.fill(BEZEL, offset, offset + 3);

		return;
	}
	const color = [0, 0, 0];

	sampleBilinear(source, su * source.width - 0.5, sv * source.height - 0.5, color);
	const pixelX = su * source.width;
	const pixelY = sv * source.height;
	const { scanlines } = shading;
	const rowGap = gapOver(pixelY, shading.spanY * bulge);
	const columnGap = gapOver(pixelX, shading.spanX * bulge);
	const edge = r2 / 2;
	// The gaps' average darkening (a third) is given back, as a tube's beam is brighter at a pixel's middle.
	const gaps = ((1 - scanlines * rowGap) * (1 - scanlines * 0.35 * columnGap)) / ((1 - scanlines / 3) * (1 - (scanlines * 0.35) / 3));
	const light = gaps * (1 - shading.vignette * edge * Math.sqrt(edge));
	const shine = shading.glare * clamp01(1 - Math.sqrt((u - 0.28) ** 2 + ((v - 0.2) * 1.2) ** 2) / 0.45) ** 2;
	const ditherX = Math.floor((index % width) / shading.ditherBlock);
	const ditherY = Math.floor(Math.floor(index / width) / shading.ditherBlock);
	const threshold = ((GLYPHZ_BAYER_4X4[((ditherY & 3) << 2) | (ditherX & 3)] as number) + 0.5) / 16 - 0.5;
	const { ditherStrength, levels } = shading;

	for (let channel = 0; channel < 3; channel += 1) {
		let value = (color[channel] as number) * light;

		value += (255 - value) * shine;
		if (ditherStrength > 0) {
			const level = Math.round((value / 255) * (levels - 1) + threshold * 2 * ditherStrength);

			value = (Math.min(Math.max(level, 0), levels - 1) / (levels - 1)) * 255;
		}
		data[offset + channel] = Math.round(value);
	}
}

/** Bilinear sample of an opaque image at a fractional pixel position, clamped to its edges. */
function sampleBilinear(image: GlyphZImage, x: number, y: number, into: number[]): void {
	const left = Math.min(Math.max(Math.floor(x), 0), image.width - 1);
	const top = Math.min(Math.max(Math.floor(y), 0), image.height - 1);
	const right = Math.min(left + 1, image.width - 1);
	const bottom = Math.min(top + 1, image.height - 1);
	const fx = clamp01(x - left);
	const fy = clamp01(y - top);

	for (let channel = 0; channel < 3; channel += 1) {
		const at = (column: number, line: number): number => image.data[(line * image.width + column) * 4 + channel] as number;
		const upper = at(left, top) * (1 - fx) + at(right, top) * fx;
		const lower = at(left, bottom) * (1 - fx) + at(right, bottom) * fx;

		into[channel] = upper * (1 - fy) + lower * fy;
	}
}
