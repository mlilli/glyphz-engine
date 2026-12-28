/**
 * Sprite sheets: cutting an image into equal cells, and which cell a tick shows.
 *
 * @packageDocumentation
 */

import { GlyphZAssetError, type GlyphZSpriteSource, toTicks } from '@glyphz/schema';

import type { GlyphZImage, GlyphZRect } from '../pixels/GlyphZImage.js';

/** A sprite's animation, resolved. */
export interface SpriteAnimation {
	/** Sheet cells in playing order. */
	readonly frames: readonly number[];
	/** Whether it starts again after the last frame, rather than holding it. */
	readonly isLooping: boolean;
	/** Ticks each frame shows for, or `undefined` to hold the first frame. */
	readonly ticksPerFrame: number | undefined;
}

/**
 * Cut a sheet into equal cells, left to right and then top to bottom.
 *
 * @param image - The decoded sheet
 * @param source - The sprite source, for its columns and rows
 * @param label - What to call the sheet in an error
 * @returns One rectangle per cell, in the sheet's pixels
 * @throws GlyphZAssetError `ASSET_LOAD_FAILED` when the sheet does not divide into whole-pixel cells
 */
export function sheetCells(image: GlyphZImage, source: GlyphZSpriteSource, label: string): readonly GlyphZRect[] {
	const { columns = 1, rows = 1 } = source;
	const width = image.width / columns;
	const height = image.height / rows;

	if (!Number.isInteger(width) || !Number.isInteger(height)) {
		throw new GlyphZAssetError(
			'ASSET_LOAD_FAILED',
			`${label} is ${String(image.width)}×${String(image.height)} pixels, which does not divide into ${String(columns)}×${String(rows)} equal cells.`,
		);
	}

	return Array.from({ length: columns * rows }, (_unused, cell) => {
		const left = (cell % columns) * width;
		const top = Math.floor(cell / columns) * height;

		return { bottom: top + height, left, right: left + width, top };
	});
}

/**
 * Resolve a sprite source's animation, filling in defaults.
 *
 * @param source - The sprite source
 * @returns Its animation
 */
export function spriteAnimation(source: GlyphZSpriteSource): SpriteAnimation {
	const { columns = 1, frameDurationMs, frames, rows = 1 } = source;

	return {
		frames: frames ?? Array.from({ length: columns * rows }, (_unused, cell) => cell),
		isLooping: source.loop ?? true,
		ticksPerFrame: frameDurationMs === undefined ? undefined : toTicks(frameDurationMs),
	};
}

/**
 * The sheet cell a sprite shows.
 *
 * @param animation - The sprite's animation
 * @param tick - The tick to show
 * @param position - A bound `frame` value, which replaces the clock: a position in the playing order, rounded and kept in range
 * @returns The cell's index in the sheet
 */
export function cellAt(animation: SpriteAnimation, tick: number, position?: number): number {
	const { frames, isLooping, ticksPerFrame } = animation;
	const last = frames.length - 1;

	if (position !== undefined) {
		return frames[Math.min(Math.max(Math.round(position), 0), last)] as number;
	}
	const played = ticksPerFrame === undefined ? 0 : Math.floor(tick / ticksPerFrame);

	return frames[isLooping ? played % frames.length : Math.min(played, last)] as number;
}
