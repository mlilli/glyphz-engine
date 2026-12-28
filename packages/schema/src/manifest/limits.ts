/**
 * Hard limits on manifest size. A manifest may come from an untrusted source, so the validator
 * rejects anything that would make later stages allocate without bound.
 *
 * @packageDocumentation
 */

/** The limits the validator enforces, as one frozen record. */
export const GLYPHZ_MANIFEST_LIMITS = Object.freeze({
	/** Most entries in `assets`. */
	maxAssets: 256,
	/** Most entries in `behaviors`. */
	maxBehaviors: 256,
	/** Most entries in `bindings`. */
	maxBindings: 512,
	/** Most grid columns. */
	maxColumns: 1024,
	/** Longest day of an environment cycle, in milliseconds (one day). */
	maxDayLengthMs: 86_400_000,
	/** Most entries in `inputs`. */
	maxInputs: 128,
	/** Deepest nesting inside free-form JSON values (`config`, `extensions`). */
	maxJsonDepth: 16,
	/** Most entries in `layers`. */
	maxLayers: 256,
	/** Most keyframes in `environment.lighting`. */
	maxLightKeyframes: 24,
	/** Most colors in one palette. */
	maxPaletteColors: 256,
	/** Most entries in `palettes`. */
	maxPalettes: 64,
	/** Most keyframes in a resolution evolution. */
	maxResolutionKeyframes: 16,
	/** Most frames in one sprite's playing order. */
	maxSpriteFrames: 1024,
	/** Most cells along one side of a sprite sheet. */
	maxSpriteSheetSide: 256,
	/** Longest string anywhere in the manifest. */
	maxStringLength: 2048,
	/** Most lines in a surface's text content. */
	maxSurfaceLines: 256,
	/** Most entries in `surfaces`. */
	maxSurfaces: 16,
	/** Longest side of a surface, in pixels. */
	maxSurfaceSide: 1024,
	/** Longest transition, in milliseconds (one hour). */
	maxTransitionMs: 3_600_000,
});
