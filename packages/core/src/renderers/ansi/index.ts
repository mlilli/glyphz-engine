/**
 * `@glyphz/core/renderers/ansi`: the ANSI presentation mode.
 *
 * @remarks
 * Hand {@link GLYPHZ_ANSI_STRATEGY} to the scene runtime to render `"presentation": "ansi"`
 * scenes. Mapping `quadrant` (the default) draws each cell as a 2×2 block mask in two palette
 * colors.
 *
 * @packageDocumentation
 */

import type { GlyphZRenderingStrategy } from '../GlyphZRenderingStrategy.js';

import { GLYPHZ_QUADRANT_GLYPHS } from '../../glyphs/GlyphZGlyphSet.js';
import { renderAnsiQuadrants } from './renderAnsiQuadrants.js';

export { renderAnsiQuadrants } from './renderAnsiQuadrants.js';

/** The ANSI rendering strategy. */
export const GLYPHZ_ANSI_STRATEGY: GlyphZRenderingStrategy = Object.freeze({
	glyphs: GLYPHZ_QUADRANT_GLYPHS,
	mappings: Object.freeze(['quadrant'] as const),
	presentation: 'ansi',
	render: renderAnsiQuadrants,
	samplesPerCell: Object.freeze({ x: 2, y: 2 }),
});
