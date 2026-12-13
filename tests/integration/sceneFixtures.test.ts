/**
 * The scene fixtures, rendered through the public package entries at several densities along a
 * fixed input log. The logical frame hashes are golden: they change only on purpose.
 */

import { GLYPHZ_ANSI16_COLORS, GlyphZBehaviorRegistry, type GlyphZInputs, GlyphZScene, hashCellBuffer, parseColor } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { validateManifest } from '@glyphz/schema';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const SCENES = resolve(import.meta.dirname, '../../fixtures/scenes');

const DENSITIES = [80, 120, 220] as const;

/** Patches applied at given ticks, and the ticks at which frames are recorded. */
interface InputLog {
	readonly checkpoints: readonly number[];
	readonly patches: Readonly<Record<number, GlyphZInputs>>;
}

const LOGS: Readonly<Record<string, InputLog>> = {
	'ansi16-bars': { checkpoints: [0], patches: {} },
	'night-ridge': { checkpoints: [0, 30, 60, 75, 90, 120, 150, 180], patches: { 120: { cityPowered: true }, 60: { cityPowered: false } } },
};

const load = (name: string): unknown => JSON.parse(readFileSync(resolve(SCENES, `${name}.json`), 'utf8'));

const createScene = (name: string, seed = 1982): GlyphZScene =>
	new GlyphZScene(load(name), { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), seed, strategies: [GLYPHZ_ANSI_STRATEGY] });

/** Play the input log; record `columns:tick → hash` at each checkpoint. */
const play = (name: string, seed = 1982): Record<string, string> => {
	const log = LOGS[name] as InputLog;
	const scene = createScene(name, seed);
	const buffers = DENSITIES.map((columns) => scene.createCellBuffer(columns));
	const hashes: Record<string, string> = {};

	for (const checkpoint of log.checkpoints) {
		while (scene.tick < checkpoint) {
			const patch = log.patches[scene.tick];

			if (patch !== undefined) {
				scene.setInputs(patch);
			}
			scene.advance(1);
		}
		for (const buffer of buffers) {
			hashes[`${String(buffer.columns)}:${String(checkpoint)}`] = hashCellBuffer(scene.render(buffer));
		}
	}

	return hashes;
};

// Rendering 220-column frames under coverage instrumentation is slow; give these room.
describe.each(Object.keys(LOGS))('%s', { timeout: 60_000 }, (name) => {
	it('is a valid manifest', () => {
		expect(validateManifest(load(name))).toMatchObject({ issues: [], ok: true });
	});

	it('renders the golden frames at every density', async () => {
		await expect(`${JSON.stringify(play(name), undefined, 2)}\n`).toMatchFileSnapshot(resolve(SCENES, 'golden', `${name}.json`));
	});

	it('renders identically on a second run', () => {
		expect(play(name)).toEqual(play(name));
	});
});

describe('ansi16-bars', () => {
	it('returns every bar as its exact palette color at every density', () => {
		const scene = createScene('ansi16-bars');

		for (const columns of DENSITIES) {
			const cells = scene.render(scene.createCellBuffer(columns));
			const expected = GLYPHZ_ANSI16_COLORS.map(parseColor);

			for (let column = 0; column < columns; column += 1) {
				// Check cells wholly inside one bar; a cell straddling two bars may split them.
				const bar = Math.floor((column * 16) / columns);

				if (Math.floor(((column + 1) * 16 - 1) / columns) === bar) {
					expect([cells.glyphIndices[column], cells.backgroundColors[column]]).toEqual([0, expected[bar]]);
				}
			}
		}
	});
});

describe('night-ridge', { timeout: 60_000 }, () => {
	it('sizes the grid from the 2.4 aspect ratio', () => {
		const scene = createScene('night-ridge');

		expect(DENSITIES.map((columns) => scene.rowsFor(columns))).toEqual([33, 50, 92]);
	});

	it('shows the city power change only after its transition', () => {
		const hashes = play('night-ridge');

		expect(hashes['120:75']).not.toBe(hashes['120:60']);
		expect(hashes['120:90']).not.toBe(hashes['120:75']);
	});

	it('depends on the seed', () => {
		expect(play('night-ridge', 7)).not.toEqual(play('night-ridge'));
	});
});
