/**
 * `@glyphz/core/behaviors`: built-in behaviors.
 *
 * @remarks
 * Nothing here registers itself. A host registers what its scenes use, for example
 * `new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS)`; the package README shows the imports.
 *
 * @packageDocumentation
 */

import type { GlyphZAnyBehavior } from '../registry/GlyphZBehaviorRegistry.js';

import { GLYPHZ_BEAM } from './beam.js';
import { GLYPHZ_CODE_BITS } from './codeBits.js';
import { GLYPHZ_DRIFT } from './drift.js';
import { GLYPHZ_GRADIENT } from './gradient.js';
import { GLYPHZ_SIGNAL_RINGS } from './signalRings.js';
import { GLYPHZ_SNOW } from './snow.js';
import { GLYPHZ_STARFIELD } from './starfield.js';

export { type BeamConfiguration, GLYPHZ_BEAM } from './beam.js';
export { codeBitBrightness, type CodeBitsConfiguration, type CodeBitsState, GLYPHZ_CODE_BITS } from './codeBits.js';
export { type DriftConfiguration, type DriftState, GLYPHZ_DRIFT } from './drift.js';
export { GLYPHZ_GRADIENT, type GradientConfiguration } from './gradient.js';
export { GLYPHZ_SIGNAL_RINGS, signalRingBrightness, type SignalRingsConfiguration, type SignalRingsState } from './signalRings.js';
export { GLYPHZ_SNOW, type SnowConfiguration, type SnowState } from './snow.js';
export { GLYPHZ_STARFIELD, type StarfieldConfiguration, type StarfieldState } from './starfield.js';

/** Every built-in behavior. */
export const GLYPHZ_BUILT_IN_BEHAVIORS: readonly GlyphZAnyBehavior[] = Object.freeze([
	GLYPHZ_BEAM as GlyphZAnyBehavior,
	GLYPHZ_CODE_BITS as GlyphZAnyBehavior,
	GLYPHZ_DRIFT as GlyphZAnyBehavior,
	GLYPHZ_GRADIENT as GlyphZAnyBehavior,
	GLYPHZ_SIGNAL_RINGS as GlyphZAnyBehavior,
	GLYPHZ_SNOW as GlyphZAnyBehavior,
	GLYPHZ_STARFIELD as GlyphZAnyBehavior,
]);
