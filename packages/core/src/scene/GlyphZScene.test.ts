import { GlyphZAssetError, GlyphZCapabilityError, type GlyphZErrorCode, GlyphZInputError, GlyphZManifestError } from '@glyphz/schema';
import { describe, expect, it } from 'vitest';

import { GLYPHZ_BUILT_IN_BEHAVIORS } from '../behaviors/index.js';
import { GlyphZCellBuffer, hashCellBuffer } from '../cells/GlyphZCellBuffer.js';
import { formatColor } from '../color/GlyphZPalette.js';
import { createImage } from '../pixels/GlyphZImage.js';
import { type GlyphZAnyBehavior, GlyphZBehaviorRegistry } from '../registry/GlyphZBehaviorRegistry.js';
import { GLYPHZ_ANSI_STRATEGY } from '../renderers/ansi/index.js';
import { GLYPHZ_ASCII_STRATEGY } from '../renderers/ascii/index.js';
import { GLYPHZ_BINARY_STRATEGY } from '../renderers/binary/index.js';
import { GLYPHZ_BRAILLE_STRATEGY } from '../renderers/braille/index.js';
import { GLYPHZ_CUSTOM_STRATEGY } from '../renderers/custom/index.js';
import { GLYPHZ_PIXEL_STRATEGY } from '../renderers/pixel/index.js';
import { GLYPHZ_UNFILTERED_STRATEGY } from '../renderers/unfiltered/index.js';
import { GlyphZScene, type GlyphZSceneOptions } from './GlyphZScene.js';

const RED_LAYER = { id: 'red', source: { color: '#ff0000', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } };

/** A valid manifest: 2:1, 8 columns (so 4 rows), exact test palette, one red layer unless replaced. */
const manifest = (overrides: Record<string, unknown> = {}): Record<string, unknown> => ({
	id: 'test-scene',
	layers: [RED_LAYER],
	metadata: { license: 'CC0-1.0', title: 'Test' },
	palettes: { test: { colors: ['#000000', '#ff0000', '#800000', '#00ff00', '#0000ff', '#ffffff'] } },
	rendering: { grid: { columns: 8 }, palette: 'test', presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
	...overrides,
});

const options = (extra: Partial<GlyphZSceneOptions> = {}): GlyphZSceneOptions => ({
	behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
	seed: 1982,
	strategies: [GLYPHZ_ANSI_STRATEGY],
	...extra,
});

const POWER = {
	bindings: [
		{
			id: 'power',
			mapping: { false: 0, true: 1 },
			source: 'cityPowered',
			target: { layer: 'red', property: 'opacity' },
			transition: { durationMs: 1000, easing: 'linear', interrupt: 'continue-from-current' },
		},
		{ id: 'shift', source: 'shift', target: { layer: 'red', property: 'offsetX' } },
	],
	inputs: {
		cityPowered: { default: false, type: 'boolean' },
		shift: { default: 0, maximum: 1, minimum: -1, type: 'number' },
	},
};

/** The color of one cell, which these tests keep solid. */
const colorAt = (scene: GlyphZScene, column = 0, row = 0): number => {
	const cells = scene.render(scene.createCellBuffer());

	return cells.backgroundColors[row * cells.columns + column] as number;
};

const codeOf = (action: () => unknown): GlyphZErrorCode | undefined => {
	try {
		action();
	} catch (error) {
		return (error as { code?: GlyphZErrorCode }).code;
	}

	return undefined;
};

describe('GlyphZScene construction', () => {
	it('validates the manifest and starts at tick 0', () => {
		const scene = new GlyphZScene(manifest(), options());

		expect(scene.tick).toBe(0);
		expect(scene.manifest.id).toBe('test-scene');
		expect(scene.reducedMotion).toBe(false);
		expect(scene.inputs()).toEqual({});
		expect(colorAt(scene)).toBe(0xff_00_00);
	});

	it('works with only the required options', () => {
		const scene = new GlyphZScene(manifest({ palettes: undefined, rendering: { grid: { columns: 8 }, presentation: 'ansi' } }), {
			seed: 0,
			strategies: [GLYPHZ_ANSI_STRATEGY],
		});

		expect(colorAt(scene)).toBe(0xff_00_00);
	});

	it('rejects an invalid manifest and a bad seed', () => {
		expect(() => new GlyphZScene({ schemaVersion: 1 }, options())).toThrow(GlyphZManifestError);
		expect(() => new GlyphZScene(manifest(), options({ seed: -1 }))).toThrow('The scene seed must be an integer');
	});

	it.each<[string, Record<string, unknown>, Partial<GlyphZSceneOptions>, GlyphZErrorCode, string]>([
		['a presentation with no strategy', {}, { strategies: [] }, 'UNSUPPORTED_CAPABILITY', "No rendering strategy for presentation 'ansi'"],
		[
			'a mapping the provided strategy lacks',
			{ rendering: { grid: { columns: 8 }, mapping: 'quadrant', presentation: 'ansi' } },
			{ strategies: [{ ...GLYPHZ_ANSI_STRATEGY, mappings: ['shade'] }] },
			'UNSUPPORTED_CAPABILITY',
			"Presentation 'ansi' has no mapping 'quadrant'",
		],
		['an unregistered behavior', { behaviors: [{ id: 'x', type: 'test.missing', version: 1 }] }, {}, 'UNKNOWN_BEHAVIOR', "No behavior 'test.missing'"],
		[
			'a bad behavior config',
			{ behaviors: [{ config: { count: 0 }, id: 'stars', type: 'glyphz.procedural.starfield', version: 1 }] },
			{},
			'INVALID_MANIFEST',
			"behavior 'stars': 'count' must be an integer",
		],
		[
			'a missing image',
			{ assets: { art: { src: 'art.png', type: 'image' } }, layers: [{ ...RED_LAYER, source: { asset: 'art', type: 'image' } }] },
			{},
			'ASSET_LOAD_FAILED',
			"no decoded image was provided for asset 'art'",
		],
		[
			'a procedural layer whose behavior cannot draw',
			{ behaviors: [{ id: 'move', type: 'glyphz.motion.drift', version: 1 }], layers: [{ ...RED_LAYER, source: { behavior: 'move', type: 'procedural' } }] },
			{},
			'UNSUPPORTED_CAPABILITY',
			"behavior 'move' cannot draw a procedural layer",
		],
		[
			'a missing sprite sheet',
			{ assets: { art: { src: 'art.png', type: 'image' } }, layers: [{ ...RED_LAYER, source: { asset: 'art', type: 'sprite' } }] },
			{},
			'ASSET_LOAD_FAILED',
			"no decoded image was provided for asset 'art'",
		],
		[
			'an unbindable property',
			{ bindings: [{ id: 'b', source: 'level', target: { layer: 'red', property: 'tint' } }], inputs: { level: { default: 0, type: 'number' } } },
			{},
			'UNSUPPORTED_CAPABILITY',
			"layer property 'tint' cannot be bound",
		],
		[
			'two bindings on one property',
			{
				bindings: [
					{ id: 'a', source: 'level', target: { layer: 'red', property: 'opacity' } },
					{ id: 'b', source: 'level', target: { layer: 'red', property: 'opacity' } },
				],
				inputs: { level: { default: 0, type: 'number' } },
			},
			{},
			'INVALID_MANIFEST',
			"bindings 'a' and 'b' both drive 'red.opacity'",
		],
	])('refuses %s', (_label, overrides, extra, code, message) => {
		const create = (): GlyphZScene => new GlyphZScene(manifest(overrides), options(extra));

		expect(codeOf(create)).toBe(code);
		expect(create).toThrow(message);
	});

	it('keeps the cause and path of a behavior config failure', () => {
		const throwing = (thrown: unknown): GlyphZAnyBehavior => ({
			configure: () => {
				throw thrown;
			},
			initialize: () => undefined,
			type: 'test.throwing',
			version: 1,
		});
		const config = { behaviors: [{ id: 'bad', type: 'test.throwing', version: 1 }] };

		try {
			new GlyphZScene(manifest(config), options({ behaviors: new GlyphZBehaviorRegistry([throwing(new RangeError('nope'))]) }));
		} catch (error) {
			expect(error).toBeInstanceOf(GlyphZManifestError);
			expect((error as GlyphZManifestError).issues).toEqual([{ code: 'FORMAT', message: 'nope', path: '/behaviors/0/config' }]);
			expect((error as Error).cause).toBeInstanceOf(RangeError);
		}
		expect(() => new GlyphZScene(manifest(config), options({ behaviors: new GlyphZBehaviorRegistry([throwing('plain text')]) }))).toThrow(
			"behavior 'bad': plain text",
		);
		expect.assertions(4);
	});

	it('rejects invalid initial inputs', () => {
		expect(() => new GlyphZScene(manifest(POWER), options({ inputs: { cityPowered: 3 } }))).toThrow(GlyphZInputError);
		expect(GlyphZAssetError).not.toBe(GlyphZCapabilityError);
	});
});

describe('GlyphZScene grid', () => {
	it('sizes rows from the aspect ratio, never below one', () => {
		const scene = new GlyphZScene(manifest(), options());

		expect(scene.rowsFor(8)).toBe(4);
		expect(scene.rowsFor(7)).toBe(4);
		expect(scene.rowsFor(1)).toBe(1);
		expect([scene.createCellBuffer().columns, scene.createCellBuffer().rows]).toEqual([8, 4]);
		expect([scene.createCellBuffer(20).columns, scene.createCellBuffer(20).rows]).toEqual([20, 10]);
	});

	it('rejects a buffer whose rows do not fit the scene', () => {
		expect(() => new GlyphZScene(manifest(), options()).render(new GlyphZCellBuffer(8, 3))).toThrow('a 8-column grid of this scene has 4 rows, got 3');
	});

	it('rejects a negative or fractional advance', () => {
		const scene = new GlyphZScene(manifest(), options());

		expect(() => scene.advance(-1)).toThrow(RangeError);
		expect(() => scene.advance(0.5)).toThrow('steps must be a non-negative integer');
		scene.advance(0);
		scene.advance(3);
		expect(scene.tick).toBe(3);
	});
});

describe('GlyphZScene resolution evolution', () => {
	// 600 ms is 36 ticks: 2 columns from tick 0, 4 from tick 9, 8 from tick 18 (progress 0.5) on.
	const evolving = manifest({
		rendering: {
			grid: { columns: 8 },
			palette: 'test',
			presentation: 'ansi',
			resolutionEvolution: { durationMs: 600, keyframes: [{ columns: 2, progress: 0 }, { columns: 4, progress: 0.25 }, { columns: 8, progress: 0.5 }, { columns: 8, progress: 1 }] },
		},
	});

	it('steps through the keyframes, then holds the full grid', () => {
		const scene = new GlyphZScene(evolving, options());

		expect([0, 8, 9, 17, 18, 35, 36, 1000].map((tick) => scene.columnsAt(tick))).toEqual([2, 2, 4, 4, 8, 8, 8, 8]);
		expect(scene.createCellBuffer().columns).toBe(2);
		scene.advance(9);
		expect(scene.columnsAt()).toBe(4);
		expect(scene.createCellBuffer().columns).toBe(4);
	});

	it('uses the full grid without an evolution', () => {
		expect(new GlyphZScene(manifest(), options()).columnsAt(0)).toBe(8);
	});

	it('skips the evolution under reduced motion, and never replays it', () => {
		expect(new GlyphZScene(evolving, options({ reducedMotion: true })).columnsAt(0)).toBe(8);
		const scene = new GlyphZScene(evolving, options());

		scene.setReducedMotion(true);
		scene.setReducedMotion(false);
		expect(scene.columnsAt(0)).toBe(8);
	});
});

describe('GlyphZScene surfaces', () => {
	const screen = (initial?: unknown): Record<string, unknown> =>
		manifest({
			assets: { bars: { src: 'bars.png', type: 'image' } },
			layers: [{ id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 1, width: 1, x: 0, y: 0 } }],
			surfaces: { crt: { colors: { background: '#000000', foreground: '#ffffff' }, height: 8, initial, type: 'bitmap-text', width: 8 } },
		});
	const bars = createImage(1, 1);

	bars.data.set([255, 0, 0, 255]);

	it('shows a surface on a layer and redraws it when the content changes', () => {
		const scene = new GlyphZScene(screen(), options({ images: { bars } }));
		const buffer = scene.createCellBuffer();
		const hashOf = (): string => hashCellBuffer(scene.render(buffer));
		const blank = hashOf();

		scene.updateSurface('crt', { lines: ['#'], type: 'text' });
		const text = hashOf();

		expect(text).not.toBe(blank);
		expect(hashOf()).toBe(text);
		scene.updateSurface('crt', { assetId: 'bars', type: 'image-asset' });
		expect(colorAt(scene)).toBe(0xff0000);
		scene.updateSurface('crt', { lines: [], type: 'text' });
		expect(hashOf()).toBe(blank);
	});

	it('refuses an undeclared surface, invalid content and a missing image', () => {
		const scene = new GlyphZScene(screen(), options());

		expect(codeOf(() => scene.updateSurface('tv', { lines: [], type: 'text' }))).toBe('INVALID_INPUT');
		expect(codeOf(() => scene.updateSurface('__proto__', { lines: [], type: 'text' }))).toBe('INVALID_INPUT');
		expect(() => scene.updateSurface('crt', { lines: [3], type: 'text' })).toThrow("invalid content at '/lines/0'");
		expect(codeOf(() => scene.updateSurface('crt', { assetId: 'bars', type: 'image-asset' }))).toBe('ASSET_LOAD_FAILED');
		expect(codeOf(() => new GlyphZScene(screen({ assetId: 'bars', type: 'image-asset' }), options()))).toBe('ASSET_LOAD_FAILED');
	});
});

describe('GlyphZScene rendering overrides', () => {
	it('overrides columns and dithering until reset, and refuses invalid overrides', () => {
		const mid = { id: 'mid', source: { color: '#c04020', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } };
		const scene = new GlyphZScene(manifest({ layers: [mid] }), options());
		const columns = scene.columnsAt();
		const plain = hashCellBuffer(scene.render(scene.createCellBuffer()));

		scene.setRendering({ columns: 7 });
		expect(scene.columnsAt()).toBe(7);
		expect(scene.createCellBuffer().columns).toBe(7);
		scene.setRendering({ dithering: { algorithm: 'bayer', intensity: 1 } });
		expect(scene.columnsAt()).toBe(columns);
		expect(hashCellBuffer(scene.render(scene.createCellBuffer()))).not.toBe(plain);
		expect(() => scene.setRendering({ columns: 0 })).toThrow("invalid value at '/columns'");
		expect(codeOf(() => scene.setRendering(null))).toBe('INVALID_INPUT');
		scene.setRendering({});
		expect(hashCellBuffer(scene.render(scene.createCellBuffer()))).toBe(plain);
	});

	const ALL_STRATEGIES = [
		GLYPHZ_ANSI_STRATEGY,
		GLYPHZ_ASCII_STRATEGY,
		GLYPHZ_BINARY_STRATEGY,
		GLYPHZ_BRAILLE_STRATEGY,
		GLYPHZ_PIXEL_STRATEGY,
		GLYPHZ_CUSTOM_STRATEGY,
		GLYPHZ_UNFILTERED_STRATEGY,
	];

	/** Red on the left, white on the right, the edge inside a cell, so every mode draws something of its own. */
	const split = (): Record<string, unknown> =>
		manifest({ layers: [RED_LAYER, { id: 'white', source: { color: '#ffffff', type: 'solid' }, transform: { height: 1, width: 0.55, x: 0.45, y: 0 } }] });

	it('switches the same scene through all seven presentations, deterministically, stamping each glyph set', () => {
		const scene = new GlyphZScene(split(), options({ strategies: ALL_STRATEGIES }));
		const ansi = hashCellBuffer(scene.render(scene.createCellBuffer()));
		const hashes = new Set<string>();

		for (const strategy of ALL_STRATEGIES) {
			scene.setRendering({ presentation: strategy.presentation });
			const cells = scene.render(scene.createCellBuffer());

			expect(cells.glyphs).toBe(strategy.glyphs);
			expect(hashCellBuffer(scene.render(scene.createCellBuffer()))).toBe(hashCellBuffer(cells));
			expect(scene.renderingSettings()).toMatchObject({ mapping: strategy.mappings[0], presentation: strategy.presentation });
			hashes.add(hashCellBuffer(cells));
		}
		expect(hashes.size).toBe(7);
		scene.setRendering({});
		expect(hashCellBuffer(scene.render(scene.createCellBuffer()))).toBe(ansi);
	});

	it("keeps the manifest's mapping only while its presentation is in effect, and applies an override palette", () => {
		const scene = new GlyphZScene(manifest({ rendering: { grid: { columns: 8 }, mapping: 'contrast', palette: 'test', presentation: 'braille' } }), options({ strategies: ALL_STRATEGIES }));

		expect(scene.renderingSettings().mapping).toBe('contrast');
		scene.setRendering({ palette: ['#000000', '#ffffff'], presentation: 'braille' });
		expect(scene.renderingSettings()).toMatchObject({ mapping: 'contrast', palette: ['#000000', '#ffffff'] });
		scene.setRendering({ presentation: 'ascii' });
		expect(scene.renderingSettings().mapping).toBe('ramp');
		scene.setRendering({ mapping: 'spatial', presentation: 'ascii' });
		expect(scene.renderingSettings().mapping).toBe('spatial');
	});

	it('matches colors by brightness from the manifest or an override, and keeps it across presentations', () => {
		const scene = new GlyphZScene(manifest({ rendering: { colorMatching: 'brightness', grid: { columns: 8 }, palette: 'test', presentation: 'ansi' } }), options({ strategies: ALL_STRATEGIES }));

		expect(scene.renderingSettings().colorMatching).toBe('brightness');
		scene.setRendering({ presentation: 'pixel' });
		expect(scene.renderingSettings().colorMatching).toBe('brightness');
		scene.setRendering({ colorMatching: 'nearest' });
		expect(scene.renderingSettings().colorMatching).toBe('nearest');
		scene.setRendering({});
		expect(scene.renderingSettings().colorMatching).toBe('brightness');
		expect(new GlyphZScene(manifest(), options()).renderingSettings().colorMatching).toBe('nearest');
	});

	it('draws a scene in one hue with brightness matching, using the same steps whatever the palette order', () => {
		const ramp = ['#080300', '#3a1f04', '#7a4508', '#c27410', '#f0a52e', '#ffe9b8'];
		const render = (palette: readonly string[]): Set<number> => {
			const scene = new GlyphZScene(manifest({ rendering: { grid: { columns: 8 }, palette: 'test', presentation: 'pixel' } }), options({ strategies: ALL_STRATEGIES }));

			scene.setRendering({ colorMatching: 'brightness', palette: [...palette] });
			const cells = scene.render(scene.createCellBuffer());

			return new Set([...cells.foregroundColors, ...cells.backgroundColors]);
		};
		const colors = render(ramp);

		expect([...colors].every((color) => ramp.includes(formatColor(color)))).toBe(true);
		expect(render([...ramp].reverse())).toEqual(colors);
	});

	it("renders unfiltered without the manifest's dithering", () => {
		const scene = new GlyphZScene(manifest({ rendering: { dithering: { algorithm: 'bayer', intensity: 0.5 }, grid: { columns: 8 }, palette: 'test', presentation: 'ansi' } }), options({ strategies: ALL_STRATEGIES }));

		expect(scene.renderingSettings().dithering).toEqual({ algorithm: 'bayer', intensity: 0.5 });
		scene.setRendering({ presentation: 'unfiltered' });
		expect(scene.renderingSettings().dithering).toEqual({ algorithm: 'none', intensity: 0 });
	});

	it('refuses an unprovided presentation or a mismatched mapping, changing nothing', () => {
		const scene = new GlyphZScene(manifest(), options());

		scene.setRendering({ columns: 6 });
		expect(codeOf(() => scene.setRendering({ presentation: 'braille' }))).toBe('UNSUPPORTED_CAPABILITY');
		expect(() => scene.setRendering({ presentation: 'braille' })).toThrow(GlyphZCapabilityError);
		expect(codeOf(() => scene.setRendering({ mapping: 'dots' }))).toBe('INVALID_INPUT');
		expect(() => scene.setRendering({ mapping: 'dots' })).toThrow("Presentation 'ansi' has no mapping 'dots'");
		expect(scene.columnsAt()).toBe(6);
		expect(scene.renderingSettings().presentation).toBe('ansi');
	});
});

describe('GlyphZScene native surfaces', () => {
	const native = (layer: Record<string, unknown> = {}): Record<string, unknown> =>
		manifest({
			layers: [
				{ id: 'back', source: { color: '#ff0000', type: 'solid' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
				{ id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 0.5, width: 0.25, x: 0.5, y: 0.25 }, ...layer },
			],
			surfaces: { crt: { colors: { background: '#000000', foreground: '#ffffff' }, height: 8, presentation: 'native', type: 'bitmap-text', width: 8 } },
		});

	it('leaves a native surface out of the cells and reports it as an overlay', () => {
		const scene = new GlyphZScene(native(), options());

		expect(colorAt(scene)).toBe(0xff0000);
		const [overlay] = scene.overlays();

		expect(overlay).toMatchObject({ layerId: 'screen', opacity: 1, rect: { height: 0.5, width: 0.25, x: 0.5, y: 0.25 }, version: 1 });
		scene.updateSurface('crt', { cursor: true, lines: [], type: 'text' });
		expect(scene.overlays()[0]?.version).toBe(2);
		expect(scene.overlays()[0]?.image.data[0]).toBe(255);
	});

	it("passes a layer's quad, the surface's screen effects and the scene's live dithering to the presenter", () => {
		const quad = [
			{ x: 0, y: 0.1 },
			{ x: 1, y: 0 },
			{ x: 1, y: 1 },
			{ x: 0, y: 0.9 },
		];
		const crt = { colors: { background: '#000000', foreground: '#ffffff' }, height: 8, presentation: 'native', screen: { ditherLevels: 8 }, type: 'bitmap-text', width: 8 };
		const scene = new GlyphZScene({ ...native({ quad }), surfaces: { crt } }, options());

		expect(scene.overlays()[0]).toMatchObject({ dithering: { algorithm: 'none', intensity: 0 }, quad, screen: { ditherLevels: 8 } });
		scene.setRendering({ dithering: { algorithm: 'bayer', intensity: 0.25 } });
		expect(scene.overlays()[0]?.dithering).toEqual({ algorithm: 'bayer', intensity: 0.25 });
		expect(new GlyphZScene(native(), options()).overlays()[0]).not.toHaveProperty('screen');
	});

	it('skips hidden and transparent native layers, and scenes without any', () => {
		expect(new GlyphZScene(native({ visible: false }), options()).overlays()).toEqual([]);
		expect(new GlyphZScene(native({ opacity: 0 }), options()).overlays()).toEqual([]);
		expect(new GlyphZScene(manifest(), options()).overlays()).toEqual([]);
	});
});

describe('GlyphZScene lighting', () => {
	const FULL = { height: 1, width: 1, x: 0, y: 0 };
	const solid = (id: string, color: string, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ id, source: { color, type: 'solid' }, transform: FULL, ...extra });
	const keyframe = (hour: number, intensity: number, extra: Record<string, unknown> = {}): Record<string, unknown> => ({ ambient: { color: '#ffffff', intensity }, hour, ...extra });
	const fixed = (lighting: readonly unknown[], hour = 0): Record<string, unknown> => ({ lighting, timeOfDay: { hour, type: 'fixed' } });
	const pixel = (rgba: readonly number[]): ReturnType<typeof createImage> => {
		const image = createImage(1, 1);

		image.data.set(rgba);

		return image;
	};
	const ASSETS = { glow: { src: 'glow.png', type: 'image' }, shade: { src: 'shade.png', type: 'image' } };
	const IMAGES = { glow: pixel([0, 255, 0, 255]), shade: pixel([0, 0, 0, 255]) };

	it('tints and darkens lit layers by the hour, and reports the hour', () => {
		const tinted = new GlyphZScene(manifest({ environment: fixed([{ ambient: { color: '#ff0000', intensity: 1 }, hour: 0 }]), layers: [solid('white', '#ffffff')] }), options());

		expect(colorAt(tinted)).toBe(0xff0000);
		expect(colorAt(new GlyphZScene(manifest({ environment: fixed([keyframe(0, 0.5)]) }), options()))).toBe(0x800000);
		expect(new GlyphZScene(manifest({ environment: fixed([keyframe(0, 1)], 21.5) }), options()).timeOfDayAt()).toBe(21.5);
		expect(new GlyphZScene(manifest(), options()).timeOfDayAt()).toBeUndefined();
	});

	it('draws exactly as without an environment under neutral light', () => {
		const layers = [{ id: 'sky', source: { behavior: 'sky', type: 'procedural' }, transform: FULL }, RED_LAYER];
		const behaviors = [{ config: { from: '#0000ff', to: '#00ff00' }, id: 'sky', type: 'glyphz.procedural.gradient', version: 1 }];
		const hashOf = (extra: Record<string, unknown>): string => {
			const scene = new GlyphZScene(manifest({ behaviors, layers: [layers[0], { ...RED_LAYER, opacity: 0.5 }], ...extra }), options());

			return hashCellBuffer(scene.render(scene.createCellBuffer()));
		};

		expect(hashOf({ environment: fixed([keyframe(0, 1)]) })).toBe(hashOf({}));
	});

	it('leaves unlit layers and surface layers in their own colors unless a surface opts in', () => {
		const red = fixed([{ ambient: { color: '#ff0000', intensity: 1 }, hour: 0 }]);
		const screen = (material?: Record<string, unknown>): Record<string, unknown> =>
			manifest({
				environment: red,
				layers: [{ id: 'screen', ...(material === undefined ? {} : { material }), source: { surface: 'crt', type: 'surface' }, transform: FULL }],
				surfaces: { crt: { colors: { background: '#ffffff', foreground: '#ffffff' }, height: 8, type: 'bitmap-text', width: 8 } },
			});

		expect(colorAt(new GlyphZScene(manifest({ environment: red, layers: [solid('white', '#ffffff', { material: { lit: false } })] }), options()))).toBe(0xffffff);
		expect(colorAt(new GlyphZScene(screen(), options()))).toBe(0xffffff);
		expect(colorAt(new GlyphZScene(screen({ lit: true }), options()))).toBe(0xff0000);
	});

	it('runs a day cycle in scene time, and holds the start hour under reduced motion', () => {
		const scene = new GlyphZScene(manifest({ environment: { lighting: [keyframe(0, 1), keyframe(12, 0)], timeOfDay: { dayLengthMs: 2000, startHour: 0, type: 'cycle' } } }), options());

		expect(colorAt(scene)).toBe(0xff0000);
		scene.advance(60);
		expect([scene.timeOfDayAt(), colorAt(scene)]).toEqual([12, 0x000000]);
		scene.advance(30);
		expect([scene.timeOfDayAt(), colorAt(scene)]).toEqual([18, 0x800000]);
		scene.setReducedMotion(true);
		expect([scene.timeOfDayAt(), colorAt(scene)]).toEqual([0, 0xff0000]);
	});

	it('fades layers with opacity by hour, over the layers below', () => {
		const at = (hour: number): number =>
			colorAt(
				new GlyphZScene(
					manifest({
						environment: fixed([keyframe(0, 1)], hour),
						layers: [solid('night', '#000000'), solid('day', '#ff0000', { material: { opacityByHour: [{ hour: 6, opacity: 0 }, { hour: 12, opacity: 1 }] } })],
					}),
					options(),
				),
			);

		// 21:00 is halfway from 12:00 back around to 06:00.
		expect([at(6), at(9), at(12), at(21)]).toEqual([0x000000, 0x800000, 0xff0000, 0x800000]);
	});

	it('takes the hour from a host input at the next tick boundary', () => {
		const scene = new GlyphZScene(
			manifest({
				environment: { lighting: [keyframe(0, 1), keyframe(12, 0)], timeOfDay: { input: 'worldHour', type: 'input' } },
				inputs: { worldHour: { default: 0, maximum: 24, minimum: 0, type: 'number' } },
			}),
			options(),
		);

		scene.setInputs({ worldHour: 12 });
		expect(colorAt(scene)).toBe(0xff0000);
		scene.advance(1);
		expect([scene.timeOfDayAt(), colorAt(scene)]).toEqual([12, 0x000000]);
	});

	it('glows emissive masks, scaled by the environment unless told not to', () => {
		const glowing = (emissive: Record<string, unknown>, environment?: unknown): GlyphZScene =>
			new GlyphZScene(manifest({ assets: ASSETS, environment, layers: [solid('dark', '#000000', { material: { emissive } })] }), options({ images: IMAGES }));
		const night = fixed([keyframe(0, 1, { emissive: 0 })]);

		expect(colorAt(glowing({ mask: 'glow' }))).toBe(0x00ff00);
		expect(colorAt(glowing({ mask: 'glow' }, night))).toBe(0x000000);
		expect(colorAt(glowing({ mask: 'glow', scaling: 'none' }, night))).toBe(0x00ff00);
		expect(colorAt(glowing({ intensity: 0, mask: 'glow' }))).toBe(0x000000);
	});

	it('binds emissiveIntensity to an input, with its transition', () => {
		const scene = new GlyphZScene(
			manifest({
				assets: ASSETS,
				bindings: [
					{
						id: 'power',
						mapping: { false: 0, true: 1 },
						source: 'cityPowered',
						target: { layer: 'city', property: 'emissiveIntensity' },
						transition: { durationMs: 1000, easing: 'linear', interrupt: 'continue-from-current' },
					},
				],
				inputs: { cityPowered: { default: false, type: 'boolean' } },
				layers: [solid('city', '#000000', { material: { emissive: { mask: 'glow' } } })],
			}),
			options({ images: IMAGES }),
		);

		expect(colorAt(scene)).toBe(0x000000);
		scene.setInputs({ cityPowered: true });
		scene.advance(61);
		expect(colorAt(scene)).toBe(0x00ff00);
	});

	it('blocks directional light under a shadow mask', () => {
		const fromAbove = fixed([{ ambient: { color: '#ffffff', intensity: 0 }, directional: { angle: 0, color: '#ffffff', intensity: 1 }, hour: 0 }]);
		const shaded = (material: Record<string, unknown>): GlyphZScene => new GlyphZScene(manifest({ assets: ASSETS, environment: fromAbove, layers: [{ ...RED_LAYER, material }] }), options({ images: IMAGES }));

		expect(colorAt(shaded({}))).toBe(0xff0000);
		expect(colorAt(shaded({}), 0, 3)).toBe(0x000000);
		expect(colorAt(shaded({ shadow: 'shade' }))).toBe(0x000000);
	});

	it('refuses a mask that was not provided and an emissive binding on a layer without one', () => {
		const withMaterial = (material: Record<string, unknown>): Record<string, unknown> => manifest({ assets: ASSETS, layers: [{ ...RED_LAYER, material }] });

		expect(codeOf(() => new GlyphZScene(withMaterial({ emissive: { mask: 'glow' } }), options()))).toBe('ASSET_LOAD_FAILED');
		expect(codeOf(() => new GlyphZScene(withMaterial({ shadow: 'shade' }), options()))).toBe('ASSET_LOAD_FAILED');
		const binding = { id: 'glow', source: 'level', target: { layer: 'red', property: 'emissiveIntensity' } };

		expect(() => new GlyphZScene(manifest({ bindings: [binding], inputs: { level: { default: 0, type: 'number' } } }), options())).toThrow(
			expect.objectContaining({ code: 'INVALID_MANIFEST', message: expect.stringContaining('has no emissive material') as string }),
		);
	});
});

describe('GlyphZScene inputs and bindings', () => {
	it('starts bindings at their targets with no transition', () => {
		const scene = new GlyphZScene(manifest(POWER), options({ inputs: { cityPowered: true } }));

		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(colorAt(scene)).toBe(0xff_00_00);
		expect(colorAt(new GlyphZScene(manifest(POWER), options()))).toBe(0);
	});

	it('applies a patch at the next tick boundary and transitions over whole ticks', () => {
		const scene = new GlyphZScene(manifest(POWER), options());

		scene.setInputs({ cityPowered: true });
		expect(scene.inputs()).toEqual({ cityPowered: false, shift: 0 });
		expect(colorAt(scene)).toBe(0);
		scene.advance(30);
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(colorAt(scene)).toBe(0x80_00_00);
		scene.advance(30);
		expect(colorAt(scene)).toBe(0xff_00_00);
	});

	it('moves a layer through an offset binding', () => {
		const scene = new GlyphZScene(manifest({ ...POWER, layers: [{ ...RED_LAYER, opacity: 1 }] }), options({ inputs: { cityPowered: true } }));

		scene.setInputs({ shift: 0.5 });
		scene.advance(1);
		expect([colorAt(scene, 3), colorAt(scene, 4)]).toEqual([0, 0xff_00_00]);
	});

	it('does nothing for unchanged values and keeps only the latest pending value', () => {
		const scene = new GlyphZScene(manifest(POWER), options());

		scene.setInputs({ cityPowered: false });
		scene.setInputs({ cityPowered: true });
		scene.setInputs({ cityPowered: false });
		scene.advance(30);
		expect(colorAt(scene)).toBe(0);
	});

	it('rejects an invalid patch whole, leaving pending changes intact', () => {
		const scene = new GlyphZScene(manifest(POWER), options());

		scene.setInputs({ shift: 0.5 });
		expect(() => scene.setInputs({ cityPowered: true, shift: 9 })).toThrow(GlyphZInputError);
		scene.advance(1);
		expect(scene.inputs()).toEqual({ cityPowered: false, shift: 0.5 });
	});

	it('hydrates with replaceInputs: no transition, omitted inputs reset, pending dropped', () => {
		const scene = new GlyphZScene(manifest(POWER), options({ inputs: { shift: 0.25 } }));

		scene.setInputs({ cityPowered: true });
		scene.advance(10);
		scene.setInputs({ shift: 0.5 });
		scene.replaceInputs({ cityPowered: true });
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(colorAt(scene)).toBe(0xff_00_00);
		scene.advance(1);
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(() => scene.replaceInputs({ shift: 'left' })).toThrow(GlyphZInputError);
	});

	it('applies changes at once under reduced motion', () => {
		const scene = new GlyphZScene(manifest(POWER), options({ reducedMotion: true }));

		expect(scene.reducedMotion).toBe(true);
		scene.setInputs({ cityPowered: true });
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(colorAt(scene)).toBe(0xff_00_00);
		expect(scene.tick).toBe(0);
	});

	it('finishes running transitions and pending changes when reduced motion turns on', () => {
		const scene = new GlyphZScene(manifest(POWER), options());

		scene.setInputs({ cityPowered: true });
		scene.advance(30);
		scene.setInputs({ shift: 0.5 });
		scene.setReducedMotion(true);
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0.5 });
		expect(colorAt(scene, 7)).toBe(0xff_00_00);
		scene.setReducedMotion(false);
		scene.setInputs({ cityPowered: false });
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0.5 });
	});

	it('ignores undeclared inputs when not strict', () => {
		const scene = new GlyphZScene(manifest(POWER), options({ strictInputs: false }));

		scene.setInputs({ cityPowered: true, elsewhere: 1 });
		scene.advance(60);
		expect(scene.inputs()).toEqual({ cityPowered: true, shift: 0 });
		expect(() => new GlyphZScene(manifest(POWER), options()).setInputs({ elsewhere: 1 })).toThrow("'elsewhere' is not a declared input");
	});
});

describe('GlyphZScene behavior inputs', () => {
	interface Seen {
		readonly changed: boolean;
		readonly other: unknown;
		readonly pulse: unknown;
	}
	/** Records what it can read each tick; reads `pulse` as a number. */
	const recorder: GlyphZAnyBehavior = {
		configure: (config) => config?.['as'] ?? 'number',
		initialize: (_configuration, { input }) => ({ initial: input('pulse'), seen: [] as Seen[] }),
		reads: (configuration) => ({ pulse: configuration as 'number' }),
		type: 'test.recorder',
		update: (state, { changed, input }) => {
			(state as { seen: Seen[] }).seen.push({ changed: changed('pulse'), other: input('other'), pulse: input('pulse') });
		},
		version: 1,
	};
	const PULSE = {
		behaviors: [{ id: 'rec', type: 'test.recorder', version: 1 }],
		inputs: { other: { default: true, type: 'boolean' }, pulse: { default: 0, maximum: 100, minimum: 0, type: 'number' } },
	};
	const create = (extra: Record<string, unknown> = {}, sceneOptions: Partial<GlyphZSceneOptions> = {}): GlyphZScene =>
		new GlyphZScene(manifest({ ...PULSE, ...extra }), options({ behaviors: new GlyphZBehaviorRegistry([recorder]), ...sceneOptions }));
	const stateOf = (scene: GlyphZScene): { initial: unknown; seen: Seen[] } =>
		(scene as unknown as { _plan: { instances: { state: { initial: unknown; seen: Seen[] } }[] } })._plan.instances[0]?.state as { initial: unknown; seen: Seen[] };

	it('rejects a behavior that reads an undeclared input or one of the wrong type', () => {
		const behaviors = new GlyphZBehaviorRegistry([recorder]);
		const undeclared = (): GlyphZScene => new GlyphZScene(manifest({ behaviors: PULSE.behaviors }), options({ behaviors }));
		const wrongType = (): GlyphZScene => new GlyphZScene(manifest({ ...PULSE, behaviors: [{ config: { as: 'boolean' }, id: 'rec', type: 'test.recorder', version: 1 }] }), options({ behaviors }));

		expect(undeclared).toThrow("behavior 'rec' reads input 'pulse', which is not declared");
		expect(wrongType).toThrow("behavior 'rec' reads input 'pulse' as boolean, but it is declared number");
		try {
			wrongType();
		} catch (error) {
			expect((error as GlyphZManifestError).issues).toEqual([{ code: 'TYPE', message: "reads input 'pulse' as boolean, but it is declared number", path: '/behaviors/0/config' }]);
		}
		expect(codeOf(undeclared)).toBe('INVALID_MANIFEST');
	});

	it('shows a behavior only the inputs it reads, starting from the initial values', () => {
		const scene = create({}, { inputs: { pulse: 4 } });

		scene.advance(1);
		expect(stateOf(scene).initial).toBe(4);
		expect(stateOf(scene).seen).toEqual([{ changed: false, other: undefined, pulse: 4 }]);
	});

	it('reports a change only on the tick a setInputs change lands, never for a replaced snapshot', () => {
		const scene = create();

		scene.setInputs({ pulse: 1 });
		scene.advance(2);
		scene.setInputs({ pulse: 1 });
		scene.advance(1);
		scene.replaceInputs({ pulse: 7 });
		scene.advance(1);
		expect(stateOf(scene).seen.map(({ changed, pulse }) => [pulse, changed])).toEqual([
			[1, true],
			[1, false],
			[1, false],
			[7, false],
		]);
	});

	it('applies a change at once under reduced motion without reporting it', () => {
		const scene = create({}, { reducedMotion: true });

		scene.setInputs({ pulse: 2 });
		scene.advance(1);
		expect(stateOf(scene).seen).toEqual([{ changed: false, other: undefined, pulse: 2 }]);
	});
});
