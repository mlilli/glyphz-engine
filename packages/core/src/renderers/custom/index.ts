/**
 * `@glyphz/core/renderers/custom`: the custom presentation mode, over a glyph set you author.
 *
 * @remarks
 * {@link createGlyphZCustomStrategy} turns any glyph set into a strategy with the ASCII mappings:
 * `ramp` (the default) by brightness, `spatial` by shape. {@link GLYPHZ_CUSTOM_STRATEGY} is a ready
 * one over {@link GLYPHZ_HALFTONE_GLYPHS}, halftone dots that grow with brightness. Four samples per
 * cell each way.
 *
 * @packageDocumentation
 */

import type { GlyphZRenderingStrategy } from '../GlyphZRenderingStrategy.js';

import { createGlyphSet, glyphCoverage, type GlyphZGlyphSet } from '../../glyphs/GlyphZGlyphSet.js';
import { createGlyphRamp, createSpatialTable, renderGlyphRamp, renderGlyphSpatial } from '../shared/glyphMapping.js';

/** Samples per cell along each axis. */
const SAMPLES = 4;

/** Halftone steps: glyph 0 is blank, the last is solid. */
const HALFTONE_STEPS = 9;

/** Halftone dot side. */
const HALFTONE_SIDE = 16;

/**
 * Halftone dots: nine 16 × 16 glyphs, a centered disc whose area grows by an eighth of the cell per
 * step, from blank to solid.
 */
export const GLYPHZ_HALFTONE_GLYPHS: GlyphZGlyphSet = createGlyphSet({
	count: HALFTONE_STEPS,
	height: HALFTONE_SIDE,
	id: 'halftone',
	isSet: (glyph, x, y) => {
		const dx = x + 0.5 - HALFTONE_SIDE / 2;
		const dy = y + 0.5 - HALFTONE_SIDE / 2;

		// Area π r² = (glyph / 8) × 256, so r² = 32 × glyph / π.
		return glyph === HALFTONE_STEPS - 1 || dx * dx + dy * dy < (32 * glyph) / Math.PI;
	},
	sampling: 'coverage',
	width: HALFTONE_SIDE,
});

/** What {@link createGlyphZCustomStrategy} needs. */
export interface GlyphZCustomStrategyOptions {
	/** Glyphs `spatial` chooses among; default every glyph. Each costs one comparison per sample per cell. */
	readonly candidates?: readonly number[];
	/** The glyph set; glyph 0 must be blank. */
	readonly glyphs: GlyphZGlyphSet;
	/** Glyphs `ramp` steps through, ordered here by coverage; default every glyph. */
	readonly ramp?: readonly number[];
}

/**
 * A custom-presentation strategy over a glyph set.
 *
 * @param options - The glyph set, and optionally which glyphs each mapping uses
 * @returns A strategy for `"presentation": "custom"`
 * @throws RangeError when glyph 0 is not blank or a listed glyph is not in the set
 */
export function createGlyphZCustomStrategy(options: GlyphZCustomStrategyOptions): GlyphZRenderingStrategy {
	const { glyphs } = options;

	if (glyphCoverage(glyphs, 0) !== 0) {
		throw new RangeError(`createGlyphZCustomStrategy: glyph 0 of '${glyphs.id}' must be blank; blank cells are written as glyph 0.`);
	}
	const every = Array.from({ length: glyphs.count }, (_, glyph) => glyph);
	const ramp = createGlyphRamp(glyphs, options.ramp ?? every);
	const spatial = createSpatialTable(glyphs, options.candidates ?? every, SAMPLES, SAMPLES);

	return Object.freeze<GlyphZRenderingStrategy>({
		glyphs,
		mappings: Object.freeze(['ramp', 'spatial'] as const),
		presentation: 'custom',
		render: (source, settings, target) => {
			if (settings.mapping === 'spatial') {
				renderGlyphSpatial('custom strategy', source, settings, target, spatial);
			} else {
				renderGlyphRamp('custom strategy', source, settings, target, ramp, SAMPLES, SAMPLES);
			}
		},
		samplesPerCell: Object.freeze({ x: SAMPLES, y: SAMPLES }),
	});
}

/** A custom strategy over the halftone dots. */
export const GLYPHZ_CUSTOM_STRATEGY: GlyphZRenderingStrategy = createGlyphZCustomStrategy({ glyphs: GLYPHZ_HALFTONE_GLYPHS });

export { createGlyphSet, glyphCoverage, type GlyphZGlyphSet, type GlyphZGlyphSetDefinition } from '../../glyphs/GlyphZGlyphSet.js';
