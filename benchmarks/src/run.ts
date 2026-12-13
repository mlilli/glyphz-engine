/**
 * The benchmark runner: times the rendering path of a synthetic scene at three densities with
 * tinybench, and prints a Markdown report (or writes `RESULTS.md` with `--write`).
 *
 * **Cells**, for each of 80, 120 and 220 columns of `fixtures/scenes/night-ridge.json`:
 *   - `advance` — one fixed tick of simulation (behavior updates, pending inputs).
 *   - `render` — compose every layer into samples and map them to ANSI quadrant cells.
 *   - `rasterize` — draw the cells into RGBA pixels at 6 px per cell, as the worker presenter does.
 *
 * **Presentations**, at 220 columns, for each of the seven modes: `render` and `rasterize` as above,
 * the same scene switched with `setRendering({ presentation })`.
 *
 * **Flags**: `--write` persists `RESULTS.md`; `--time=<ms>` and `--warmup=<ms>` set the per-cell
 * budgets (default 1000 and 150). A cell that throws stops the run; a cell with no samples sets a
 * non-zero exit code and nothing is written.
 *
 * @packageDocumentation
 */
import { createImage, GlyphZBehaviorRegistry, type GlyphZCellBuffer, GlyphZScene } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { GLYPHZ_ASCII_STRATEGY } from '@glyphz/core/renderers/ascii';
import { GLYPHZ_BINARY_STRATEGY } from '@glyphz/core/renderers/binary';
import { GLYPHZ_BRAILLE_STRATEGY } from '@glyphz/core/renderers/braille';
import { GLYPHZ_CUSTOM_STRATEGY } from '@glyphz/core/renderers/custom';
import { GLYPHZ_PIXEL_STRATEGY } from '@glyphz/core/renderers/pixel';
import { GLYPHZ_UNFILTERED_STRATEGY } from '@glyphz/core/renderers/unfiltered';
import { rasterizeCells, rasterSize } from '@glyphz/worker';
import { readFileSync, writeFileSync } from 'node:fs';
import { arch, cpus, platform } from 'node:os';
import { resolve } from 'node:path';
import { Bench } from 'tinybench';

const ROOT = resolve(import.meta.dirname, '..');
const SCENE = resolve(ROOT, '../fixtures/scenes/night-ridge.json');
const DENSITIES = [80, 120, 220] as const;
const CELL_SIZE = 6;
const STRATEGIES = [
	GLYPHZ_ANSI_STRATEGY,
	GLYPHZ_ASCII_STRATEGY,
	GLYPHZ_BINARY_STRATEGY,
	GLYPHZ_BRAILLE_STRATEGY,
	GLYPHZ_PIXEL_STRATEGY,
	GLYPHZ_CUSTOM_STRATEGY,
	GLYPHZ_UNFILTERED_STRATEGY,
] as const;
const PRESENTATION_COLUMNS = 220;

/** Read `--name=<number>` from the command line. */
const numberFlag = (name: string, fallback: number): number => {
	const flag = process.argv.find((argument) => argument.startsWith(`--${name}=`));

	return flag === undefined ? fallback : Number(flag.slice(name.length + 3));
};

const isWriting = process.argv.includes('--write');
const bench = new Bench({ throws: true, time: numberFlag('time', 1000), warmupTime: numberFlag('warmup', 150) });
const manifest: unknown = JSON.parse(readFileSync(SCENE, 'utf8'));
const scene = new GlyphZScene(manifest, {
	behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
	seed: 1982,
	strategies: STRATEGIES,
});
const asManifest = (): void => {
	scene.setRendering({});
};

/** Keeps results reachable so the engine cannot discard the work. */
let sink = 0;

for (const columns of DENSITIES) {
	const buffer: GlyphZCellBuffer = scene.createCellBuffer(columns);
	const size = rasterSize(buffer, CELL_SIZE);
	const image = createImage(size.width, size.height);

	scene.render(buffer);
	bench
		.add(`advance · ${String(columns)} columns`, () => {
			scene.advance(1);
		})
		.add(
			`render · ${String(columns)} columns`,
			() => {
				sink ^= scene.render(buffer).glyphIndices[0] as number;
			},
			{ beforeAll: asManifest },
		)
		.add(
			`rasterize · ${String(columns)} columns`,
			() => {
				rasterizeCells(buffer, CELL_SIZE, image);
				sink ^= image.data[0] as number;
			},
			{ beforeAll: asManifest },
		);
}

for (const { presentation } of STRATEGIES) {
	const buffer: GlyphZCellBuffer = scene.createCellBuffer(PRESENTATION_COLUMNS);
	const size = rasterSize(buffer, CELL_SIZE);
	const image = createImage(size.width, size.height);
	const switchTo = (): void => {
		scene.setRendering({ presentation });
		scene.render(buffer);
	};

	bench
		.add(
			`render ${presentation} · ${String(PRESENTATION_COLUMNS)} columns`,
			() => {
				sink ^= scene.render(buffer).glyphIndices[0] as number;
			},
			{ beforeAll: switchTo },
		)
		.add(
			`rasterize ${presentation} · ${String(PRESENTATION_COLUMNS)} columns`,
			() => {
				rasterizeCells(buffer, CELL_SIZE, image);
				sink ^= image.data[0] as number;
			},
			{ beforeAll: switchTo },
		);
}

await bench.run();

const rows: string[] = [];
let isComplete = true;

for (const task of bench.tasks) {
	const { result } = task;

	if (result.state !== 'completed' || result.latency.samplesCount === 0 || !Number.isFinite(result.latency.mean)) {
		isComplete = false;
		rows.push(`| ${task.name} | unmeasured | | | |`);
		continue;
	}
	const { mean, rme, samplesCount } = result.latency;

	rows.push(`| ${task.name} | ${mean.toFixed(4)} ms | ±${rme.toFixed(1)}% | ${String(samplesCount)} | ${(1000 / mean).toFixed(0)} |`);
}

const grid = DENSITIES.map((columns) => `${String(columns)}×${String(scene.rowsFor(columns))}`).join(', ');
const report = `# GlyphZ benchmark results

> Generated by \`pnpm --filter @glyphz/benchmarks bench:write\` (tinybench). Mean latency per call ± 95% relative
> margin of error; lower is faster. Scene: \`fixtures/scenes/night-ridge.json\` (grids ${grid}), rasterized at
> ${String(CELL_SIZE)} px per cell. Machine: ${platform()} ${arch()}, ${cpus()[0]?.model ?? 'unknown CPU'}, Node ${process.version}.

| Cell | Mean | ± 95% CI | Samples | Per second |
| :--- | ---: | ---: | ---: | ---: |
${rows.join('\n')}
`;

if (!isComplete) {
	process.exitCode = 1;
	console.error('Some cells were not measured; nothing was written.');
} else if (isWriting) {
	writeFileSync(resolve(ROOT, 'RESULTS.md'), report);
	process.stdout.write('Wrote RESULTS.md\n');
}
process.stdout.write(`${report}\n(sink ${String(sink)})\n`);
