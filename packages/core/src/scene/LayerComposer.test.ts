import { describe, expect, it } from 'vitest';

import { GLYPHZ_BUILT_IN_BEHAVIORS } from '../behaviors/index.js';
import { hashCellBuffer } from '../cells/GlyphZCellBuffer.js';
import { createImage } from '../pixels/GlyphZImage.js';
import { type GlyphZAnyBehavior, GlyphZBehaviorRegistry } from '../registry/GlyphZBehaviorRegistry.js';
import { GLYPHZ_ANSI_STRATEGY } from '../renderers/ansi/index.js';
import { GlyphZScene, type GlyphZSceneOptions } from './GlyphZScene.js';

const FULL = { height: 1, width: 1, x: 0, y: 0 };

/** A 2:1 scene of 8 columns (4 rows) over an exact palette. */
const manifest = (overrides: Record<string, unknown>): Record<string, unknown> => ({
	id: 'composer-scene',
	metadata: { license: 'CC0-1.0', title: 'Composer' },
	palettes: { test: { colors: ['#000000', '#ff0000', '#800000', '#00ff00', '#0000ff', '#ffffff'] } },
	rendering: { grid: { columns: 8 }, palette: 'test', presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
	...overrides,
});

const options = (extra: Partial<GlyphZSceneOptions> = {}): GlyphZSceneOptions => ({
	behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
	seed: 7,
	strategies: [GLYPHZ_ANSI_STRATEGY],
	...extra,
});

/** Each cell's solid color, row by row. */
const colors = (scene: GlyphZScene, columns?: number): number[] => {
	const cells = scene.render(scene.createCellBuffer(columns));

	return [...cells.backgroundColors];
};

const solidImage = (width: number, height: number, rgba: readonly number[]): ReturnType<typeof createImage> => {
	const image = createImage(width, height);

	for (let pixel = 0; pixel < width * height; pixel += 1) {
		image.data.set(rgba, pixel * 4);
	}

	return image;
};

describe('layer composition', () => {
	it('draws later layers over earlier ones, inside their transforms', () => {
		const scene = new GlyphZScene(
			manifest({
				layers: [
					{ id: 'back', source: { color: '#0000ff', type: 'solid' }, transform: FULL },
					{ id: 'front', source: { color: '#ff0000', type: 'solid' }, transform: { height: 0.5, width: 0.5, x: 0.5, y: 0 } },
				],
			}),
			options(),
		);
		const cells = colors(scene);

		expect(cells.slice(0, 8)).toEqual([0xff, 0xff, 0xff, 0xff, 0xff_00_00, 0xff_00_00, 0xff_00_00, 0xff_00_00]);
		expect(cells.slice(16, 24)).toEqual(Array.from({ length: 8 }, () => 0xff));
	});

	it('skips hidden, fully transparent and empty layers', () => {
		const red = { color: '#ff0000', type: 'solid' };
		const scene = new GlyphZScene(
			manifest({
				layers: [
					{ id: 'hidden', source: red, transform: FULL, visible: false },
					{ id: 'clear', opacity: 0, source: red, transform: FULL },
					{ id: 'sliver', source: red, transform: { height: 1, width: 0.01, x: 0, y: 0 } },
					{ id: 'flat', source: red, transform: { height: 0.01, width: 1, x: 0, y: 0 } },
				],
			}),
			options(),
		);

		expect(colors(scene).every((color) => color === 0)).toBe(true);
	});

	it('resamples an image layer to its rectangle and reuses it while the size holds', () => {
		const art = solidImage(3, 5, [0, 255, 0, 255]);
		const scene = new GlyphZScene(
			manifest({
				assets: { art: { src: 'art.png', type: 'image' } },
				layers: [{ id: 'art', source: { asset: 'art', type: 'image' }, transform: { height: 1, width: 0.5, x: 0, y: 0 } }],
			}),
			options({ images: { art } }),
		);
		const first = colors(scene);

		expect(first.slice(0, 8)).toEqual([0xff_00, 0xff_00, 0xff_00, 0xff_00, 0, 0, 0, 0]);
		expect(colors(scene)).toEqual(first);
		expect(colors(scene, 16).slice(0, 16)).toEqual([...Array.from({ length: 8 }, () => 0xff_00), ...Array.from({ length: 8 }, () => 0)]);
		expect(colors(scene)).toEqual(first);
	});

	it('draws a procedural layer into a fresh, cleared canvas each frame', () => {
		const sizes: string[] = [];
		const painter: GlyphZAnyBehavior = {
			configure: () => undefined,
			draw: (_state, target, context) => {
				sizes.push(`${String(target.width)}×${String(target.height)}`);
				expect(target.data.every((value) => value === 0)).toBe(true);
				if (context.tick === 0) {
					target.data.set([255, 255, 255, 255]);
				}
			},
			initialize: () => undefined,
			type: 'test.painter',
			version: 1,
		};
		const scene = new GlyphZScene(
			manifest({
				behaviors: [{ id: 'paint', type: 'test.painter', version: 1 }],
				layers: [{ id: 'paint', source: { behavior: 'paint', type: 'procedural' }, transform: FULL }],
			}),
			options({ behaviors: new GlyphZBehaviorRegistry([painter]) }),
		);

		// One white sample in the top-left quadrant of the first cell.
		const first = scene.render(scene.createCellBuffer());

		expect([first.glyphIndices[0], first.foregroundColors[0], first.backgroundColors[0]]).toEqual([1, 0xff_ff_ff, 0]);
		scene.advance(1);
		expect(colors(scene).every((color) => color === 0)).toBe(true);
		colors(scene, 4);
		expect(sizes).toEqual(['16×8', '16×8', '8×4']);
	});

	it('applies behavior adjustments on top of bindings: offsets add, opacity multiplies', () => {
		const fade: GlyphZAnyBehavior = {
			configure: () => undefined,
			evaluate: () => ({ opacity: 0.5 }),
			initialize: () => undefined,
			type: 'test.fade',
			version: 1,
		};
		const silent: GlyphZAnyBehavior = { ...fade, evaluate: undefined, type: 'test.silent' };
		const empty: GlyphZAnyBehavior = { ...fade, evaluate: () => ({}), type: 'test.empty' };
		const registry = new GlyphZBehaviorRegistry([...GLYPHZ_BUILT_IN_BEHAVIORS, fade, silent, empty]);
		const scene = new GlyphZScene(
			manifest({
				behaviors: [
					{ config: { velocityX: 3 }, id: 'drift', type: 'glyphz.motion.drift', version: 1 },
					{ id: 'fade', type: 'test.fade', version: 1 },
					{ id: 'silent', type: 'test.silent', version: 1 },
					{ id: 'empty', type: 'test.empty', version: 1 },
				],
				bindings: [{ id: 'push', source: 'push', target: { layer: 'red', property: 'offsetX' } }],
				inputs: { push: { default: 0.25, type: 'number' } },
				layers: [
					{
						behaviors: ['drift', 'fade', 'silent', 'empty'],
						id: 'red',
						source: { color: '#ff0000', type: 'solid' },
						transform: { height: 1, width: 0.25, x: 0, y: 0 },
					},
				],
			}),
			options({ behaviors: registry }),
		);

		expect(colors(scene).slice(0, 8)).toEqual([0, 0, 0x80_00_00, 0x80_00_00, 0, 0, 0, 0]);
		// 3 per second for one tick is 0.05 of the width: under half a cell of 8, so still at column 2.
		scene.advance(1);
		expect(colors(scene).slice(0, 8)).toEqual([0, 0, 0x80_00_00, 0x80_00_00, 0, 0, 0, 0]);
		scene.advance(2);
		expect(colors(scene).slice(0, 8)).toEqual([0, 0, 0, 0x80_00_00, 0x80_00_00, 0, 0, 0]);
	});

	it('updates every behavior once per tick, in declaration order', () => {
		const calls: string[] = [];
		const counter = (type: string): GlyphZAnyBehavior => ({
			configure: () => undefined,
			initialize: () => undefined,
			type,
			update: (_state, context) => calls.push(`${context.id}@${String(context.tick)}`),
			version: 1,
		});
		const scene = new GlyphZScene(
			manifest({
				behaviors: [
					{ id: 'b', type: 'test.second', version: 1 },
					{ id: 'a', type: 'test.first', version: 1 },
				],
				layers: [{ id: 'sky', source: { color: '#000000', type: 'solid' }, transform: FULL }],
			}),
			options({ behaviors: new GlyphZBehaviorRegistry([counter('test.first'), counter('test.second')]) }),
		);

		scene.advance(2);
		expect(calls).toEqual(['b@0', 'a@0', 'b@1', 'a@1']);
	});
});

describe('determinism', () => {
	const starScene = (): Record<string, unknown> =>
		manifest({
			behaviors: [
				{ config: { count: 64, twinkle: 4 }, id: 'stars', type: 'glyphz.procedural.starfield', version: 1 },
				{ config: { direction: 'horizontal', from: '#000000', to: '#0000ff' }, id: 'sky', type: 'glyphz.procedural.gradient', version: 1 },
			],
			bindings: [{ id: 'lights', mapping: { false: 0, true: 1 }, source: 'lights', target: { layer: 'stars', property: 'opacity' } }],
			inputs: { lights: { default: true, type: 'boolean' } },
			layers: [
				{ id: 'sky', source: { behavior: 'sky', type: 'procedural' }, transform: FULL },
				{ id: 'stars', source: { behavior: 'stars', type: 'procedural' }, transform: FULL },
			],
			palettes: undefined,
			rendering: { dithering: { algorithm: 'bayer', intensity: 0.35 }, grid: { columns: 8 }, presentation: 'ansi' },
		});

	/** Run a fixed input log and record the frame hash after each step. */
	const run = (seed: number): string[] => {
		const scene = new GlyphZScene(starScene(), options({ seed }));
		const hashes: string[] = [];

		for (let step = 0; step < 12; step += 1) {
			if (step === 4) {
				scene.setInputs({ lights: false });
			}
			if (step === 8) {
				scene.setInputs({ lights: true });
			}
			scene.advance(3);
			hashes.push(hashCellBuffer(scene.render(scene.createCellBuffer(40))));
		}

		return hashes;
	};

	it('gives identical frames for the same seed and input log', () => {
		expect(run(1982)).toEqual(run(1982));
	});

	it('gives different frames for a different seed', () => {
		expect(run(1983)).not.toEqual(run(1982));
	});
});
