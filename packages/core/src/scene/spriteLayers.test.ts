import { describe, expect, it } from 'vitest';

import { createImage, type GlyphZImage } from '../pixels/GlyphZImage.js';
import { GLYPHZ_ANSI_STRATEGY } from '../renderers/ansi/index.js';
import { GlyphZScene } from './GlyphZScene.js';

const RED = 0xff_00_00;
const GREEN = 0x00_ff_00;
const BLUE = 0x00_00_ff;
const FULL = { height: 1, width: 1, x: 0, y: 0 };

/** A one-row sheet with one solid cell per color, each `size` pixels square. */
const sheetOf = (colors: readonly (readonly number[])[], size = 4): GlyphZImage => {
	const sheet = createImage(colors.length * size, size);

	for (let pixel = 0; pixel < sheet.width * size; pixel += 1) {
		sheet.data.set(colors[Math.floor((pixel % sheet.width) / size)] as readonly number[], pixel * 4);
	}

	return sheet;
};

const SHEET = sheetOf([
	[255, 0, 0, 255],
	[0, 255, 0, 255],
	[0, 0, 255, 255],
]);

const SPRITE = { asset: 'sheet', columns: 3, frameDurationMs: 100, type: 'sprite' };

const sceneOf = (layer: Record<string, unknown>, overrides: Record<string, unknown> = {}, images: Readonly<Record<string, GlyphZImage>> = { sheet: SHEET }): GlyphZScene =>
	new GlyphZScene(
		{
			assets: Object.fromEntries(Object.keys(images).map((name) => [name, { src: `${name}.png`, type: 'image' }])),
			id: 'sprite-scene',
			layers: [{ id: 'sprite', source: SPRITE, transform: FULL, ...layer }],
			metadata: { license: 'CC0-1.0', title: 'Sprites' },
			palettes: { test: { colors: ['#000000', '#ff0000', '#00ff00', '#0000ff', '#ffffff'] } },
			rendering: { grid: { columns: 8 }, palette: 'test', presentation: 'ansi' },
			schemaVersion: 1,
			viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
			...overrides,
		},
		{ images, seed: 1, strategies: [GLYPHZ_ANSI_STRATEGY] },
	);

/** The distinct cell colors of the current frame. */
const shown = (scene: GlyphZScene, columns?: number): number[] => [...new Set(scene.render(scene.createCellBuffer(columns)).backgroundColors)];

/** The frame at the current tick and after each further step. */
const play = (scene: GlyphZScene, steps: readonly number[]): number[][] => [
	shown(scene),
	...steps.map((step) => {
		scene.advance(step);

		return shown(scene);
	}),
];

describe('sprite layers', () => {
	it('shows one cell at a time, with no bleed from its neighbors, and loops', () => {
		expect(play(sceneOf({}), [5, 1, 6, 6])).toEqual([[RED], [RED], [GREEN], [BLUE], [RED]]);
	});

	it('holds the last frame of a sprite that plays once', () => {
		expect(play(sceneOf({ source: { ...SPRITE, frames: [2, 1], loop: false } }), [6, 600])).toEqual([[BLUE], [GREEN], [GREEN]]);
	});

	it('gives the same frames when it has too many pixels to keep them all', () => {
		// 120 frames of 200 × 200 pixels (100 square cells of 2 × 2 samples) pass the kept-pixel limit.
		const colors = Array.from({ length: 120 }, (_unused, cell) => (cell % 2 === 0 ? [255, 0, 0, 255] : [0, 0, 255, 255]));
		const scene = sceneOf({ source: { ...SPRITE, columns: 120 } }, { viewport: { aspectRatio: 1, coordinateSpace: 'normalized', fit: 'cover' } }, { sheet: sheetOf(colors, 1) });
		const seen = [shown(scene, 100)];

		for (let step = 0; step < 3; step += 1) {
			scene.advance(6);
			seen.push(shown(scene, 100));
		}
		expect(seen).toEqual([[RED], [BLUE], [RED], [BLUE]]);
	});

	it('moves an emissive mask with the frame', () => {
		const dark = sheetOf([
			[0, 0, 0, 255],
			[0, 0, 0, 255],
		]);
		const lamps = sheetOf([
			[0, 0, 0, 0],
			[0, 255, 0, 255],
		]);
		const scene = sceneOf({ material: { emissive: { mask: 'lamps' } }, source: { ...SPRITE, columns: 2 } }, {}, { lamps, sheet: dark });

		expect(play(scene, [6, 6])).toEqual([[0], [GREEN], [0]]);
	});

	it('moves a shadow mask with the frame', () => {
		const white = sheetOf([
			[255, 255, 255, 255],
			[255, 255, 255, 255],
		]);
		const shade = sheetOf([
			[0, 0, 0, 0],
			[0, 0, 0, 255],
		]);
		const environment = {
			lighting: [{ ambient: { color: '#000000', intensity: 0 }, directional: { angle: 0, color: '#ffffff', intensity: 1 }, hour: 12 }],
			timeOfDay: { hour: 12, type: 'fixed' },
		};
		const scene = sceneOf({ material: { shadow: 'shade' }, source: { ...SPRITE, columns: 2 } }, { environment }, { shade, sheet: white });

		// Directional light fades across a layer, so the lit frame is white nearest the light.
		expect(shown(scene)).toContain(0xff_ff_ff);
		scene.advance(6);
		expect(shown(scene)).toEqual([0]);
	});

	it('lets an input choose the frame, playing through the frames between', () => {
		const scene = sceneOf(
			{ source: { asset: 'sheet', columns: 3, type: 'sprite' } },
			{
				bindings: [
					{
						id: 'door',
						mapping: { false: 0, true: 2 },
						source: 'doorOpen',
						target: { layer: 'sprite', property: 'frame' },
						transition: { durationMs: 1000, easing: 'linear', interrupt: 'continue-from-current' },
					},
				],
				inputs: { doorOpen: { default: false, type: 'boolean' } },
			},
		);

		scene.setInputs({ doorOpen: true });
		expect(play(scene, [30, 30])).toEqual([[RED], [GREEN], [BLUE]]);
		scene.setReducedMotion(true);
		scene.setInputs({ doorOpen: false });
		expect(shown(scene)).toEqual([RED]);
	});
});

describe('sprite layers that cannot be drawn', () => {
	it('refuses a sheet that does not divide into its grid', () => {
		expect(() => sceneOf({ source: { ...SPRITE, columns: 5 } })).toThrow("Layer 'sprite': asset 'sheet' is 12×4 pixels, which does not divide into 5×1 equal cells.");
	});

	it('refuses a mask sheet that does not divide into the grid', () => {
		expect(() => sceneOf({ material: { emissive: { mask: 'lamps' } } }, {}, { lamps: createImage(4, 4), sheet: SHEET })).toThrow("mask asset 'lamps' is 4×4 pixels");
	});

	it('refuses to bind the frame of a layer that is not a sprite', () => {
		const binding = { id: 'step', source: 'step', target: { layer: 'sprite', property: 'frame' } };

		expect(() => sceneOf({ source: { color: '#ff0000', type: 'solid' } }, { bindings: [binding], inputs: { step: { default: 0, type: 'number' } } })).toThrow(
			"binding 'step' drives 'frame' of layer 'sprite', which is not a sprite",
		);
	});
});
