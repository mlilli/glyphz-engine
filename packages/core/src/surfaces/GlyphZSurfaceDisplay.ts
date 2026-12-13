/**
 * One dynamic surface: a small bitmap a host draws on at run time, such as a CRT screen.
 *
 * @remarks
 * A surface keeps its own pixels at its declared resolution. Text is drawn with the GlyphZ bitmap
 * font, one 8 × 8 cell per character, in the surface's colors; images are scaled to fill it. Every
 * change bumps {@link GlyphZSurfaceDisplay.version}, so layers showing the surface resample it once
 * per change, not once per frame.
 *
 * @packageDocumentation
 */

import { GlyphZAssetError, type GlyphZScreenEffect, type GlyphZSurface, type GlyphZSurfaceContent } from '@glyphz/schema';

import { parseColor } from '../color/GlyphZPalette.js';
import { createImage, type GlyphZImage, resampleImage } from '../pixels/GlyphZImage.js';
import { GLYPHZ_FONT_CELL, isGlyphPixelLit } from './glyphzFont.js';

/** The cursor block's height in pixels: the glyph rows of a cell, leaving a gap to the next line. */
const CURSOR_HEIGHT = 7;

/** A surface's pixels and what it currently shows. */
export class GlyphZSurfaceDisplay {
	/** The surface's pixels, opaque, at its declared resolution. */
	readonly image: GlyphZImage;

	/** Drawn over the finished frame at canvas resolution, not through the rendering strategy. */
	readonly isNative: boolean;

	/** Picture-tube effects for a native surface; empty when it has none. */
	readonly screen: GlyphZScreenEffect;

	private readonly _background: number;

	private readonly _cellWidth: number;

	private readonly _foreground: number;

	private readonly _images: Readonly<Record<string, GlyphZImage>>;

	private readonly _scanlines: number;

	private _version = 0;

	/**
	 * @param declaration - The validated surface declaration
	 * @param images - Decoded images by asset key, for image content
	 * @throws GlyphZAssetError when the initial content names an image that was not provided
	 */
	constructor(declaration: GlyphZSurface, images: Readonly<Record<string, GlyphZImage>>) {
		this.image = createImage(declaration.width, declaration.height);
		this.isNative = declaration.presentation === 'native';
		this.screen = declaration.screen ?? {};
		this._cellWidth = declaration.cellWidth ?? GLYPHZ_FONT_CELL;
		this._background = parseColor(declaration.colors.background);
		this._foreground = parseColor(declaration.colors.foreground);
		this._images = images;
		this._scanlines = declaration.scanlines ?? 0;
		this.show(declaration.initial ?? { lines: [], type: 'text' });
	}

	/** Increases with every change of content. */
	get version(): number {
		return this._version;
	}

	/**
	 * Replace what the surface shows. The content must already be validated.
	 *
	 * @param content - Text lines or an image asset
	 * @throws GlyphZAssetError when the image was not provided
	 */
	show(content: GlyphZSurfaceContent): void {
		if (content.type === 'image-asset') {
			const source = this._images[content.assetId];

			if (source === undefined) {
				throw new GlyphZAssetError('ASSET_LOAD_FAILED', `Surface content: no decoded image was provided for asset '${content.assetId}'.`);
			}
			this._drawImage(source);
		} else {
			this._drawText(content.lines, content.cursor === true);
		}
		this._applyScanlines();
		this._version += 1;
	}

	private _applyScanlines(): void {
		if (this._scanlines === 0) {
			return;
		}
		const { data, height, width } = this.image;
		const keep = 1 - this._scanlines;

		for (let y = 1; y < height; y += 2) {
			for (let offset = y * width * 4; offset < (y + 1) * width * 4; offset += 4) {
				data[offset] = (data[offset] as number) * keep;
				data[offset + 1] = (data[offset + 1] as number) * keep;
				data[offset + 2] = (data[offset + 2] as number) * keep;
			}
		}
	}

	/** Scale an image to fill the surface, over the background color where it is transparent. */
	private _drawImage(source: GlyphZImage): void {
		const scaled = resampleImage(source, this.image.width, this.image.height);
		const { data } = this.image;
		const background = [this._background >>> 16, (this._background >>> 8) & 0xff, this._background & 0xff];

		for (let offset = 0; offset < data.length; offset += 4) {
			const alpha = (scaled.data[offset + 3] as number) / 255;

			for (let channel = 0; channel < 3; channel += 1) {
				data[offset + channel] = (scaled.data[offset + channel] as number) * alpha + (background[channel] as number) * (1 - alpha);
			}
			data[offset + 3] = 255;
		}
	}

	/**
	 * Draw the last lines that fit, each cut at the right edge, and the cursor after the last
	 * character: on the next line when the last one is full.
	 */
	private _drawText(lines: readonly string[], hasCursor: boolean): void {
		const { data, height, width } = this.image;
		const cellWidth = this._cellWidth;
		const columns = width / cellWidth;
		const last = lines.at(-1) ?? '';
		const isCursorWrapped = hasCursor && last.length >= columns;
		const all = isCursorWrapped || (hasCursor && lines.length === 0) ? [...lines, ''] : lines;
		const visible = all.slice(-(height / GLYPHZ_FONT_CELL));
		const cursorRow = hasCursor ? visible.length - 1 : -1;
		const cursorColumn = isCursorWrapped ? 0 : last.length;

		for (let y = 0; y < height; y += 1) {
			const row = Math.floor(y / GLYPHZ_FONT_CELL);
			const line = visible[row] ?? '';

			for (let x = 0; x < width; x += 1) {
				const column = Math.floor(x / cellWidth);
				const isCursor = row === cursorRow && column === cursorColumn && x % cellWidth < cellWidth - 1 && y % GLYPHZ_FONT_CELL < CURSOR_HEIGHT;
				const isLit = isCursor || (column < line.length && isGlyphPixelLit(line.charCodeAt(column), x % cellWidth, y % GLYPHZ_FONT_CELL));
				const color = isLit ? this._foreground : this._background;
				const offset = (y * width + x) * 4;

				data[offset] = color >>> 16;
				data[offset + 1] = (color >>> 8) & 0xff;
				data[offset + 2] = color & 0xff;
				data[offset + 3] = 255;
			}
		}
	}
}
