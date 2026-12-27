import * as schema from '@glyphz/schema';
import { describe, expect, it } from 'vitest';

import * as behaviors from './behaviors/index.js';
import * as core from './index.js';
import * as ansi from './renderers/ansi/index.js';

describe('@glyphz/core exports', () => {
	it('re-exports the schema error classes by identity', () => {
		expect(core.GlyphZError).toBe(schema.GlyphZError);
		expect(core.GlyphZManifestError).toBe(schema.GlyphZManifestError);
		expect(core.defineErrorName).toBe(schema.defineErrorName);
	});

	it('exposes the runtime, the error model and the rendering primitives', () => {
		expect(Object.keys(core).sort()).toEqual([
			'FNV1A_OFFSET_BASIS',
			'GLYPHZ_ANSI16_COLORS',
			'GLYPHZ_BAYER_4X4',
			'GLYPHZ_BINDABLE_PROPERTIES',
			'GLYPHZ_DEFAULT_MAX_CATCH_UP_TICKS',
			'GLYPHZ_DITHER_AMPLITUDE',
			'GLYPHZ_MAX_GRID_SIZE',
			'GLYPHZ_NEUTRAL_LIGHT',
			'GLYPHZ_QUADRANT_GLYPHS',
			'GLYPHZ_SOLID_GLYPHS',
			'GlyphZAssetError',
			'GlyphZBehaviorRegistry',
			'GlyphZBindingTrack',
			'GlyphZCapabilityError',
			'GlyphZCellBuffer',
			'GlyphZError',
			'GlyphZInputError',
			'GlyphZInputSet',
			'GlyphZLighting',
			'GlyphZManifestError',
			'GlyphZPalette',
			'GlyphZRandom',
			'GlyphZRuntimeError',
			'GlyphZSampleBuffer',
			'GlyphZScene',
			'GlyphZTickAccumulator',
			'GlyphZWorkerError',
			'addEmissive',
			'assertSeed',
			'bayerOffset',
			'bindingTarget',
			'blendImage',
			'blendLit',
			'blendSolid',
			'colorDistanceSquared',
			'createGlyphSet',
			'createImage',
			'defineErrorName',
			'deriveStreamSeed',
			'ease',
			'fnv1aByte',
			'fnv1aString',
			'fnv1aUint32',
			'formatColor',
			'glyphCoverage',
			'glyphCoverageGrid',
			'hashCellBuffer',
			'hourAt',
			'isNeutralLight',
			'parseColor',
			'resampleImage',
			'sinCosDegrees',
		]);
	});

	it('keeps strategies and built-in behaviors in their own entry points', () => {
		expect(Object.keys(ansi).sort()).toEqual(['GLYPHZ_ANSI_STRATEGY', 'renderAnsiQuadrants']);
		expect(Object.keys(behaviors).sort()).toEqual([
			'GLYPHZ_BEAM',
			'GLYPHZ_BUILT_IN_BEHAVIORS',
			'GLYPHZ_CODE_BITS',
			'GLYPHZ_DRIFT',
			'GLYPHZ_GRADIENT',
			'GLYPHZ_SIGNAL_RINGS',
			'GLYPHZ_SNOW',
			'GLYPHZ_STARFIELD',
			'codeBitBrightness',
			'signalRingBrightness',
		]);
		expect(behaviors.GLYPHZ_BUILT_IN_BEHAVIORS).toEqual([
			behaviors.GLYPHZ_BEAM,
			behaviors.GLYPHZ_CODE_BITS,
			behaviors.GLYPHZ_DRIFT,
			behaviors.GLYPHZ_GRADIENT,
			behaviors.GLYPHZ_SIGNAL_RINGS,
			behaviors.GLYPHZ_SNOW,
			behaviors.GLYPHZ_STARFIELD,
		]);
	});
});
