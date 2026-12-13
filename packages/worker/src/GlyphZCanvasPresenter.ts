/**
 * Presents cell buffers on a Canvas 2D context.
 *
 * @remarks
 * Works with an `OffscreenCanvas` context in a worker or an `HTMLCanvasElement` context on the main
 * thread: it needs only `createImageData` and `putImageData`. The canvas backing store is sized to
 * the grid at `cellSize` pixels per cell, and one `ImageData` is reused while that size holds.
 *
 * @packageDocumentation
 */

import type { GlyphZCellBuffer, GlyphZOverlay } from '@glyphz/core';

import { drawOverlays, type GlyphZOverlayCache } from './drawOverlays.js';
import { rasterizeCells, rasterSize } from './rasterizeCells.js';

/** The part of a Canvas 2D context the presenter uses. Both canvas context types satisfy it. */
export interface GlyphZCanvasContext {
	readonly canvas: { height: number; width: number };
	createImageData(width: number, height: number): ImageData;
	putImageData(imageData: ImageData, dx: number, dy: number): void;
}

/** Draws cell buffers onto one canvas. */
export class GlyphZCanvasPresenter {
	private readonly _context: GlyphZCanvasContext;

	private _imageData: ImageData | undefined;

	private readonly _overlays: GlyphZOverlayCache = new Map();

	/**
	 * @param context - The canvas's 2D context
	 */
	constructor(context: GlyphZCanvasContext) {
		this._context = context;
	}

	/**
	 * Draw a frame, resizing the canvas backing store to fit the grid.
	 *
	 * @param buffer - The cells, glyphs from its glyph set
	 * @param cellSize - Pixels per cell side, an integer from 2 to 64
	 * @param overlays - Native surfaces to draw sharp over the cells; default none
	 * @throws RangeError for a cell size outside that range
	 */
	present(buffer: GlyphZCellBuffer, cellSize: number, overlays: readonly GlyphZOverlay[] = []): void {
		const size = rasterSize(buffer, cellSize);
		const { canvas } = this._context;

		if (this._imageData?.width !== size.width || this._imageData.height !== size.height) {
			if (canvas.width !== size.width || canvas.height !== size.height) {
				canvas.width = size.width;
				canvas.height = size.height;
			}
			this._imageData = this._context.createImageData(size.width, size.height);
		}
		rasterizeCells(buffer, cellSize, this._imageData);
		drawOverlays(this._imageData, overlays, this._overlays);
		this._context.putImageData(this._imageData, 0, 0);
	}
}
