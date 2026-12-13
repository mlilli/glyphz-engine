/**
 * `@glyphz/core`: the deterministic simulation and rendering mathematics of GlyphZ.
 *
 * @remarks
 * Isomorphic: no DOM, no canvas, no clocks, no unseeded randomness. The scene runtime
 * ({@link GlyphZScene}) simulates whole ticks and renders cell buffers; rendering strategies
 * (`@glyphz/core/renderers/ansi`) and built-in behaviors (`@glyphz/core/behaviors`) are separate
 * entry points, so an application ships only what it uses. The error model is defined in
 * `@glyphz/schema` (the lowest tier, so the validator can raise it) and re-exported here.
 *
 * @packageDocumentation
 */

export { bindingTarget, ease, GlyphZBindingTrack } from './bindings/GlyphZBindingTrack.js';
export { GLYPHZ_MAX_GRID_SIZE, GlyphZCellBuffer, hashCellBuffer } from './cells/GlyphZCellBuffer.js';
export { colorDistanceSquared, formatColor, GLYPHZ_ANSI16_COLORS, GlyphZPalette, parseColor } from './color/GlyphZPalette.js';
export { bayerOffset, GLYPHZ_BAYER_4X4, GLYPHZ_DITHER_AMPLITUDE } from './dithering/bayer.js';
export {
	createGlyphSet,
	glyphCoverage,
	glyphCoverageGrid,
	GLYPHZ_QUADRANT_GLYPHS,
	GLYPHZ_SOLID_GLYPHS,
	type GlyphZGlyphSampling,
	type GlyphZGlyphSet,
	type GlyphZGlyphSetDefinition,
} from './glyphs/GlyphZGlyphSet.js';
export { type GlyphZInputs, type GlyphZInputScalar, GlyphZInputSet, type GlyphZInputValue } from './inputs/GlyphZInputSet.js';
export { addEmissive, blendLit, type GlyphZLayerLighting, type GlyphZLitSource } from './lighting/blendLit.js';
export { sinCosDegrees } from './lighting/degrees.js';
export { GLYPHZ_NEUTRAL_LIGHT, type GlyphZLight, GlyphZLighting, type GlyphZRgb, hourAt, isNeutralLight } from './lighting/GlyphZLight.js';
export {
	blendImage,
	blendSolid,
	createImage,
	type GlyphZImage,
	type GlyphZRect,
	GlyphZSampleBuffer,
	resampleImage,
} from './pixels/GlyphZImage.js';
export { FNV1A_OFFSET_BASIS, fnv1aByte, fnv1aString, fnv1aUint32 } from './random/fnv1a.js';
export { assertSeed, deriveStreamSeed, GlyphZRandom } from './random/GlyphZRandom.js';
export {
	type GlyphZAnyBehavior,
	type GlyphZBehavior,
	type GlyphZBehaviorContext,
	GlyphZBehaviorRegistry,
	type GlyphZFrameContext,
	type GlyphZInputType,
	type GlyphZLayerAdjustment,
	type GlyphZTickContext,
} from './registry/GlyphZBehaviorRegistry.js';
export type { GlyphZRenderingStrategy, GlyphZStrategySettings } from './renderers/GlyphZRenderingStrategy.js';
export { GLYPHZ_BINDABLE_PROPERTIES } from './scene/compileScene.js';
export { GlyphZScene, type GlyphZSceneOptions } from './scene/GlyphZScene.js';
export type { GlyphZOverlay } from './scene/LayerComposer.js';
export { GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS, GlyphZTickAccumulator, type GlyphZTickAccumulatorOptions } from './time/GlyphZTickAccumulator.js';
export {
	defineErrorName,
	GlyphZAssetError,
	type GlyphZAssetErrorCode,
	GlyphZCapabilityError,
	type GlyphZCapabilityErrorCode,
	GlyphZError,
	type GlyphZErrorCode,
	GlyphZInputError,
	type GlyphZInputErrorCode,
	GlyphZManifestError,
	type GlyphZManifestErrorCode,
	GlyphZRuntimeError,
	type GlyphZRuntimeErrorCode,
	GlyphZWorkerError,
	type GlyphZWorkerErrorCode,
} from '@glyphz/schema';
