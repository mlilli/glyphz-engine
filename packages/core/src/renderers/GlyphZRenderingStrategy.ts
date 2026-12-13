/**
 * The contract every presentation mode implements.
 *
 * @remarks
 * A strategy turns the composed scene, sampled at a fixed number of positions per cell, into a
 * {@link GlyphZCellBuffer}. It writes into a buffer the caller owns and reuses, and allocates
 * nothing per cell. Strategies live in their own subpath exports (`@glyphz/core/renderers/ansi`)
 * so an application ships only the ones it uses, and the host hands them to the scene runtime.
 *
 * @packageDocumentation
 */

import type { GlyphZDitheringAlgorithm, GlyphZPresentation } from '@glyphz/schema';

import type { GlyphZCellBuffer } from '../cells/GlyphZCellBuffer.js';
import type { GlyphZPalette } from '../color/GlyphZPalette.js';
import type { GlyphZGlyphSet } from '../glyphs/GlyphZGlyphSet.js';
import type { GlyphZSampleBuffer } from '../pixels/GlyphZImage.js';

/** The rendering settings a strategy receives, resolved from the manifest. */
export interface GlyphZStrategySettings {
	readonly dithering: {
		readonly algorithm: GlyphZDitheringAlgorithm;
		/** 0–1. */
		readonly intensity: number;
	};
	/** One of the strategy's `mappings`. */
	readonly mapping: string;
	readonly palette: GlyphZPalette;
}

/** A presentation mode's implementation. */
export interface GlyphZRenderingStrategy {
	/** The glyph set its glyph indices refer to; backends draw cells from it. */
	readonly glyphs: GlyphZGlyphSet;
	/** The mappings this strategy implements; the first is the default. */
	readonly mappings: readonly [string, ...string[]];
	/** The presentation mode this strategy implements. */
	readonly presentation: GlyphZPresentation;
	/** Samples per cell along each axis; the source buffer holds `columns × x` by `rows × y` samples. */
	readonly samplesPerCell: { readonly x: number; readonly y: number };
	/**
	 * Fill every cell of `target` from `source`.
	 *
	 * @param source - The composed scene, `target.columns × samplesPerCell.x` samples wide
	 * @param settings - Palette, mapping and dithering
	 * @param target - The buffer to fill; every cell is written
	 */
	readonly render: (source: GlyphZSampleBuffer, settings: GlyphZStrategySettings, target: GlyphZCellBuffer) => void;
}
