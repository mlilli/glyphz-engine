/**
 * `@glyphz/core/renderers/ascii`: the ASCII presentation mode.
 *
 * @remarks
 * Cells are characters of the built-in 5 × 7 font, drawn in the palette color nearest the cell on
 * the palette's darkest color. Mapping `ramp` (the default) picks a character by brightness from
 * {@link GLYPHZ_ASCII_RAMP}; `spatial` picks the character whose shape best matches the cell, from
 * {@link GLYPHZ_ASCII_SPATIAL_CHARACTERS}. Four samples per cell each way.
 *
 * @packageDocumentation
 */

import type { GlyphZRenderingStrategy } from '../GlyphZRenderingStrategy.js';

import { fontGlyphs, GLYPHZ_FONT_GLYPHS } from '../shared/fontGlyphs.js';
import { createGlyphRamp, createSpatialTable, renderGlyphRamp, renderGlyphSpatial } from '../shared/glyphMapping.js';

/** Characters the `ramp` mapping uses, from dark to bright. */
export const GLYPHZ_ASCII_RAMP = ' .:-=+*#%@';

/** Characters the `spatial` mapping chooses among. */
// cspell:disable-next-line
export const GLYPHZ_ASCII_SPATIAL_CHARACTERS = String.raw` .,:;'-_=+*^<>/\|()[]!ilxoO#%@&$`;

/** Samples per cell along each axis. */
const SAMPLES = 4;

const RAMP = createGlyphRamp(GLYPHZ_FONT_GLYPHS, fontGlyphs(GLYPHZ_ASCII_RAMP));

const SPATIAL = createSpatialTable(GLYPHZ_FONT_GLYPHS, fontGlyphs(GLYPHZ_ASCII_SPATIAL_CHARACTERS), SAMPLES, SAMPLES);

/** The ASCII rendering strategy. */
export const GLYPHZ_ASCII_STRATEGY: GlyphZRenderingStrategy = Object.freeze<GlyphZRenderingStrategy>({
	glyphs: GLYPHZ_FONT_GLYPHS,
	mappings: Object.freeze(['ramp', 'spatial'] as const),
	presentation: 'ascii',
	render: (source, settings, target) => {
		if (settings.mapping === 'spatial') {
			renderGlyphSpatial('GLYPHZ_ASCII_STRATEGY', source, settings, target, SPATIAL);
		} else {
			renderGlyphRamp('GLYPHZ_ASCII_STRATEGY', source, settings, target, RAMP, SAMPLES, SAMPLES);
		}
	},
	samplesPerCell: Object.freeze({ x: SAMPLES, y: SAMPLES }),
});

export { fontGlyphs, GLYPHZ_FONT_GLYPHS } from '../shared/fontGlyphs.js';
