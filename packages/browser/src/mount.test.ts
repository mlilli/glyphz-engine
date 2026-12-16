import { GlyphZBehaviorRegistry, GlyphZScene, hashCellBuffer } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { type GlyphZHandle, type GlyphZMountOptions, mount } from './mount.js';

const DEFINITIONS = { behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS), strategies: [GLYPHZ_ANSI_STRATEGY] };

const MANIFEST = {
	behaviors: [{ config: { count: 24, twinkle: 3 }, id: 'stars', type: 'glyphz.procedural.starfield', version: 1 }],
	bindings: [{ id: 'power', mapping: { false: 0, true: 1 }, source: 'lit', target: { layer: 'lamp', property: 'opacity' } }],
	id: 'browser-scene',
	inputs: { lit: { default: true, type: 'boolean' } },
	layers: [
		{ id: 'stars', source: { behavior: 'stars', type: 'procedural' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
		{ id: 'lamp', source: { color: '#ffaa00', type: 'solid' }, transform: { height: 0.5, width: 0.5, x: 0.25, y: 0.25 } },
	],
	metadata: { license: 'CC0-1.0', title: 'Browser' },
	rendering: { grid: { columns: 32 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
};

const handles: GlyphZHandle[] = [];

const newCanvas = (): HTMLCanvasElement => {
	const canvas = document.createElement('canvas');

	canvas.style.cssText = 'display:block;width:320px;height:160px';
	document.body.append(canvas);

	return canvas;
};

/** A worker factory for the scripted test worker; `starts` counts calls, `workers` keeps them. */
const scripted = (name: string): { factory: () => Worker; workers: Worker[] } => {
	const workers: Worker[] = [];

	return {
		factory: () => {
			const worker = new Worker(new URL('../test-support/glyphz.worker.ts', import.meta.url), { name, type: 'module' });

			workers.push(worker);

			return worker;
		},
		workers,
	};
};

const start = (options: Partial<GlyphZMountOptions> = {}, canvas = newCanvas()): GlyphZHandle => {
	const handle = mount(canvas, { definitions: DEFINITIONS, manifest: MANIFEST, seed: 1982, ...options });

	handles.push(handle);

	return handle;
};

/** The logical frame hash core computes directly, for parity checks. */
const expectedHash = (ticks: number, inputs = {}): string => {
	const scene = new GlyphZScene(MANIFEST, { ...DEFINITIONS, inputs, seed: 1982 });

	scene.advance(ticks);

	return hashCellBuffer(scene.render(scene.createCellBuffer()));
};

afterEach(() => {
	vi.restoreAllMocks();
	for (const handle of handles.splice(0)) {
		handle.dispose();
	}
	document.body.replaceChildren();
	vi.unstubAllGlobals();
});

describe('mount on the main thread', () => {
	it('draws the first frame, then reports ready and running', async () => {
		const states: string[] = [];
		const handle = start({ execution: { mode: 'main-thread' }, onStateChange: (state) => states.push(state) });

		expect(handle.state).toBe('loading');
		await handle.ready;
		expect(handle.executionPath).toBe('main-thread');
		expect(handle.state).toBe('running');
		expect(states).toEqual(['running']);
		const diagnostics = await handle.getDiagnostics();

		expect(diagnostics).toMatchObject({ cellSize: 10, columns: 32, executionPath: 'main-thread', rows: 16 });
		expect(diagnostics.presentedFrames).toBeGreaterThan(0);
	});

	it('defaults to auto and uses the main thread without a worker factory', async () => {
		const handle = start();

		await handle.ready;
		expect(handle.executionPath).toBe('main-thread');
	});

	it('needs definitions', async () => {
		const errors: string[] = [];
		const handle = start({ definitions: undefined, execution: { mode: 'main-thread' }, onError: (error) => errors.push(error.code) });

		await expect(handle.ready).rejects.toMatchObject({ code: 'UNSUPPORTED_CAPABILITY' });
		expect(handle.state).toBe('error');
		expect(errors).toEqual(['UNSUPPORTED_CAPABILITY']);
	});

	it('passes the clock speed to the runtime, which refuses one out of range', async () => {
		await expect(start({ clock: { speed: 0.8 }, execution: { mode: 'main-thread' } }).ready).resolves.toBeUndefined();
		await expect(start({ clock: { speed: 5 }, execution: { mode: 'main-thread' } }).ready).rejects.toMatchObject({ code: 'WORKER_INITIALIZATION_FAILED' });
	});

	it('rejects an invalid manifest without drawing', async () => {
		const handle = start({ manifest: { schemaVersion: 1 } });

		await expect(handle.ready).rejects.toMatchObject({ code: 'INVALID_MANIFEST' });
	});
});

describe('mount in a worker', () => {
	it('transfers the canvas to a probed worker and matches core frame for frame', async () => {
		const worker = scripted('normal');
		const handle = start({ clock: { mode: 'manual' }, execution: { createWorker: worker.factory, mode: 'worker' } });

		await handle.ready;
		expect(handle.executionPath).toBe('worker');
		expect(handle.state).toBe('paused');
		expect((await handle.getDiagnostics()).frameHash).toBe(expectedHash(0));
		await handle.advance(45);
		await handle.setInputs({ lit: false });
		await handle.advance(1);
		expect((await handle.getDiagnostics()).frameHash).toBe(expectedHash(46, { lit: false }));
	});

	it('gives the same frames as the main thread', async () => {
		const run = async (options: Partial<GlyphZMountOptions>): Promise<string> => {
			const handle = start({ clock: { initialTick: 10, mode: 'manual' }, inputs: { lit: false }, ...options });

			await handle.advance(20);
			await handle.replaceInputs({});
			await handle.renderStill();

			return (await handle.getDiagnostics()).frameHash;
		};

		expect(await run({ execution: { createWorker: scripted('normal').factory, mode: 'worker' } })).toBe(await run({ execution: { mode: 'main-thread' } }));
	});

	it('runs the realtime clock and pauses for the user, independently of other reasons', async () => {
		const handle = start({ execution: { createWorker: scripted('normal').factory } });

		await handle.ready;
		expect(handle.state).toBe('running');
		handle.pause();
		await vi.waitFor(() => {
			expect(handle.state).toBe('paused');
		});
		expect((await handle.getDiagnostics()).suspension).toEqual(['user']);
		handle.resume();
		await vi.waitFor(() => {
			expect(handle.state).toBe('running');
		});
		const before = (await handle.getDiagnostics()).tick;

		await vi.waitFor(async () => {
			expect((await handle.getDiagnostics()).tick).toBeGreaterThan(before);
		});
	});

	it('applies a pause made while the first frame was being prepared', async () => {
		const box: { handle?: GlyphZHandle } = {};
		const handle = start({
			execution: { createWorker: scripted('normal').factory },
			onStateChange: (state) => {
				// The runtime reports `running` before the host has seen READY: the start-up gap.
				if (state === 'running') {
					box.handle?.pause();
				}
			},
		});

		box.handle = handle;
		await handle.ready;
		await vi.waitFor(() => {
			expect(handle.state).toBe('paused');
		});
		expect((await handle.getDiagnostics()).suspension).toEqual(['user']);
	});

	it('shows a still under reduced motion and animates again when it is lifted', async () => {
		const handle = start({ accessibility: { reducedMotion: true }, execution: { createWorker: scripted('normal').factory } });

		await handle.ready;
		expect(handle.state).toBe('still');
		handle.setReducedMotion(false);
		await vi.waitFor(() => {
			expect(handle.state).toBe('running');
		});
	});

	it('pauses a canvas that is scrolled out of view', async () => {
		const canvas = newCanvas();

		canvas.style.cssText = 'position:absolute;top:-5000px;width:320px;height:160px';
		const handle = start({ execution: { createWorker: scripted('normal').factory } }, canvas);

		await handle.ready;
		await vi.waitFor(() => {
			expect(handle.state).toBe('paused');
		});
		expect((await handle.getDiagnostics()).suspension).toEqual(['offscreen']);
		canvas.style.top = '0';
		await vi.waitFor(() => {
			expect(handle.state).toBe('running');
		});
	});

	it('follows the canvas size and explicit resizes', async () => {
		const canvas = newCanvas();
		const handle = start({ execution: { createWorker: scripted('normal').factory } }, canvas);

		await handle.ready;
		canvas.style.width = '640px';
		await vi.waitFor(async () => {
			expect((await handle.getDiagnostics()).cellSize).toBe(20);
		});
		handle.resize({ height: 10, width: 96 });
		await vi.waitFor(async () => {
			expect((await handle.getDiagnostics()).cellSize).toBe(3);
		});
	});

	it('updates a surface in the worker, matching the main thread', async () => {
		const SCREEN = {
			...MANIFEST,
			layers: [...MANIFEST.layers, { id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 0.5, width: 0.3, x: 0.6, y: 0.3 } }],
			surfaces: { crt: { colors: { background: '#000000', foreground: '#00ccff' }, height: 64, initial: { lines: ['READY'], type: 'text' }, scanlines: 0.3, type: 'bitmap-text', width: 128 } },
		};
		const run = async (execution: GlyphZMountOptions['execution']): Promise<string> => {
			const handle = start({ clock: { mode: 'manual' }, execution, manifest: SCREEN });
			const before = (await handle.getDiagnostics()).frameHash;

			await handle.updateSurface('crt', { lines: ['10 PRINT "HELLO"', '20 GOTO 10', 'RUN'], type: 'text' });
			const after = (await handle.getDiagnostics()).frameHash;

			expect(after).not.toBe(before);

			return after;
		};

		expect(await run({ createWorker: scripted('normal').factory, mode: 'worker' })).toBe(await run({ mode: 'main-thread' }));
	});

	it('lights a scene identically in the worker and on the main thread', async () => {
		const LIT = {
			...MANIFEST,
			environment: {
				lighting: [{ ambient: { color: '#ffb080', intensity: 0.6 }, directional: { angle: 120, color: '#ffffff', intensity: 0.5 }, hour: 19 }],
				timeOfDay: { hour: 19, type: 'fixed' },
			},
		};
		const hashOf = async (manifest: typeof MANIFEST, execution: GlyphZMountOptions['execution']): Promise<string> => {
			const handle = start({ clock: { mode: 'manual' }, execution, manifest });

			await handle.ready;

			return (await handle.getDiagnostics()).frameHash;
		};
		const inWorker = await hashOf(LIT, { createWorker: scripted('normal').factory, mode: 'worker' });

		expect(inWorker).toBe(await hashOf(LIT, { mode: 'main-thread' }));
		expect(inWorker).not.toBe(await hashOf(MANIFEST, { mode: 'main-thread' }));
	});

	it('reports features that are not supported yet, and invalid input', async () => {
		const handle = start({ execution: { createWorker: scripted('normal').factory } });

		await expect(handle.setRendering({ columns: 0 })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(handle.setRendering({ columns: 12 })).resolves.toBeUndefined();
		await expect(handle.updateSurface('crt', { lines: [], type: 'text' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
		await expect(handle.advance(1)).rejects.toMatchObject({ code: 'UNSUPPORTED_CAPABILITY' });
		await expect(handle.setInputs({ lit: 'yes' })).rejects.toMatchObject({ code: 'INVALID_INPUT' });
	});

	it('reports a malformed resize to onError and keeps running', async () => {
		const errors: string[] = [];
		const handle = start({ clock: { mode: 'manual' }, execution: { createWorker: scripted('normal').factory }, onError: (error) => errors.push(error.code) });

		await handle.ready;
		handle.resize({ height: Number.NaN, width: Number.NaN });
		await handle.renderStill();
		expect(errors).toEqual(['INVALID_INPUT']);
		expect(handle.state).toBe('paused');
		handle.dispose();
		handle.resize({ height: 1, width: 1 });
		await new Promise((resolve) => {
			setTimeout(resolve, 50);
		});
		expect(errors).toEqual(['INVALID_INPUT']);
	});
});

describe('falling back to the main thread', () => {
	it.each([
		['no worker factory', {}],
		['a factory that throws', { createWorker: (): Worker => {
			throw new Error('blocked by policy');
		} }],
		['a worker that never answers', { createWorker: scripted('silent').factory, probeTimeoutMs: 100 }],
		['a worker on another protocol version', { createWorker: scripted('mismatch').factory }],
		['a worker that cannot draw', { createWorker: scripted('cannot-draw').factory }],
	])('uses the main thread in auto mode with %s', async (_label, execution) => {
		const handle = start({ execution });

		await handle.ready;
		expect(handle.executionPath).toBe('main-thread');
	});

	it('uses the main thread on the same canvas when it cannot be transferred', async () => {
		const canvas = newCanvas();

		canvas.getContext('2d');
		const handle = start({ execution: { createWorker: scripted('normal').factory } }, canvas);

		await handle.ready;
		expect(handle.executionPath).toBe('main-thread');
	});

	it.each([
		['no worker factory', {}, 'WORKER_INITIALIZATION_FAILED'],
		['a worker on another protocol version', { createWorker: scripted('mismatch').factory }, 'WORKER_PROTOCOL_MISMATCH'],
		['a worker that cannot draw', { createWorker: scripted('cannot-draw').factory }, 'WORKER_INITIALIZATION_FAILED'],
	])('fails in worker mode with %s', async (_label, execution, code) => {
		const handle = start({ execution: { ...execution, mode: 'worker' } });

		await expect(handle.ready).rejects.toMatchObject({ code });
		expect(handle.state).toBe('error');
	});

	it('fails in worker mode when the canvas cannot be transferred', async () => {
		const canvas = newCanvas();

		canvas.getContext('2d');
		const handle = start({ execution: { createWorker: scripted('normal').factory, mode: 'worker' } }, canvas);

		await expect(handle.ready).rejects.toMatchObject({ code: 'CANVAS_TRANSFER_FAILED' });
	});

	it('restarts on a fresh canvas when the worker crashes during start', async () => {
		const original = newCanvas();
		const replacement = newCanvas();
		const handle = start({ execution: { createWorker: scripted('crash-on-init').factory, replaceCanvas: () => replacement } }, original);

		await handle.ready;
		expect(handle.executionPath).toBe('main-thread');
		expect((await handle.getDiagnostics()).frameHash).toBe(expectedHash(0));
	});

	it('reports a crash during start when there is no replacement canvas', async () => {
		const handle = start({ execution: { createWorker: scripted('crash-on-init').factory } });

		await expect(handle.ready).rejects.toMatchObject({ code: 'WORKER_INITIALIZATION_FAILED' });
	});

	it.each(['crash-after-ready', 'error-after-ready'])('recovers once on the main thread after %s, keeping inputs', async (mode) => {
		const replacement = newCanvas();
		const replaced: HTMLCanvasElement[] = [];
		const handle = start({
			clock: { mode: 'manual' },
			execution: {
				createWorker: scripted(mode).factory,
				replaceCanvas: (previous) => {
					replaced.push(previous);

					return replacement;
				},
			},
		});

		await handle.ready;
		await handle.setInputs({ lit: false });
		await vi.waitFor(() => {
			expect(handle.executionPath).toBe('main-thread');
		});
		await vi.waitFor(() => {
			expect(handle.state).toBe('paused');
		});
		expect(replaced).toHaveLength(1);
		expect((await handle.getDiagnostics()).frameHash).toBe(expectedHash(0, { lit: false }));
	});

	it('enters the error state when recovery itself fails', async () => {
		const errors: string[] = [];
		const handle = start({
			definitions: undefined,
			execution: { createWorker: scripted('error-after-ready').factory, mode: 'auto', replaceCanvas: () => newCanvas() },
			onError: (error) => errors.push(error.code),
		});

		await handle.ready;
		await vi.waitFor(() => {
			expect(handle.state).toBe('error');
		});
		expect(errors).toEqual(['UNSUPPORTED_CAPABILITY']);
	});

	it('enters the error state after a crash without a replacement canvas', async () => {
		const errors: string[] = [];
		const handle = start({ execution: { createWorker: scripted('error-after-ready').factory }, onError: (error) => errors.push(error.code) });

		await handle.ready;
		await vi.waitFor(() => {
			expect(handle.state).toBe('error');
		});
		expect(errors).toEqual(['RENDER_FAILED']);
	});

	it('ignores state changes from an older generation', async () => {
		const handle = start({ clock: { mode: 'manual' }, execution: { createWorker: scripted('stale-state').factory } });

		await handle.ready;
		await new Promise((resolve) => {
			setTimeout(resolve, 150);
		});
		expect(handle.state).toBe('paused');
		handle.pause();
		handle.resume();
		await handle.renderStill();
		expect(handle.state).toBe('paused');
	});
});

describe('image assets', () => {
	const IMAGE_MANIFEST = {
		...MANIFEST,
		assets: { pixels: { src: 'pixels.png', type: 'image' } },
		id: 'image-scene',
		layers: [...MANIFEST.layers, { id: 'pixels', source: { asset: 'pixels', type: 'image' }, transform: { height: 0.5, width: 0.25, x: 0.7, y: 0.1 } }],
	};
	const assets = { pixels: new URL('../test-support/pixels.png', import.meta.url).href };

	it('fetches a manifest URL and resolves images against it', async () => {
		const url = new URL('../test-support/image-scene.json', import.meta.url);
		const handle = start({ clock: { mode: 'manual' }, execution: { mode: 'main-thread' }, manifest: url });

		await handle.ready;
		expect((await handle.getDiagnostics()).columns).toBe(32);
	});

	it('decodes images on the host and renders the same frame on both paths', async () => {
		const run = async (execution: GlyphZMountOptions['execution']): Promise<string> => {
			const handle = start({ assets, clock: { mode: 'manual' }, execution, manifest: IMAGE_MANIFEST });

			await handle.advance(12);

			return (await handle.getDiagnostics()).frameHash;
		};

		expect(await run({ createWorker: scripted('normal').factory, mode: 'worker' })).toBe(await run({ mode: 'main-thread' }));
	});

	it('starts the worker while the images download', async () => {
		const realFetch = globalThis.fetch;
		const worker = scripted('normal');
		let isWorkerStartedFirst: boolean | undefined;

		vi.stubGlobal('fetch', async (...args: Parameters<typeof fetch>) => {
			await new Promise((resolve) => {
				setTimeout(resolve, 50);
			});
			isWorkerStartedFirst ??= worker.workers.length > 0;

			return realFetch(...args);
		});
		const handle = start({ assets, execution: { createWorker: worker.factory, mode: 'worker' }, manifest: IMAGE_MANIFEST });

		await handle.ready;
		expect(isWorkerStartedFirst).toBe(true);
	});

	it('closes the worker when an image fails, and the images when the worker fails', async () => {
		const terminate = vi.spyOn(Worker.prototype, 'terminate');
		const close = vi.spyOn(ImageBitmap.prototype, 'close');
		const badImage = start({ execution: { createWorker: scripted('normal').factory, mode: 'worker' }, manifest: IMAGE_MANIFEST });

		await expect(badImage.ready).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED' });
		expect(terminate).toHaveBeenCalled();

		const badWorker = start({ assets, execution: { createWorker: scripted('mismatch').factory, mode: 'worker' }, manifest: IMAGE_MANIFEST });

		await expect(badWorker.ready).rejects.toMatchObject({ code: 'WORKER_PROTOCOL_MISMATCH' });
		expect(close).toHaveBeenCalledOnce();
	});

	it('fails before starting when an image cannot be loaded', async () => {
		const handle = start({ manifest: IMAGE_MANIFEST });

		await expect(handle.ready).rejects.toMatchObject({ code: 'ASSET_LOAD_FAILED' });
	});
});

describe('dispose', () => {
	it('is idempotent, terminates the worker and refuses later work', async () => {
		const worker = scripted('normal');
		const handle = start({ execution: { createWorker: worker.factory } });

		await handle.ready;
		const terminate = vi.spyOn(worker.workers[0] as Worker, 'terminate');

		handle.dispose();
		handle.dispose();
		expect(terminate).toHaveBeenCalledOnce();
		expect(handle.state).toBe('disposed');
		await expect(handle.setInputs({})).rejects.toMatchObject({ code: 'RUNTIME_DISPOSED' });
		await expect(handle.getDiagnostics()).rejects.toMatchObject({ code: 'RUNTIME_DISPOSED' });
	});

	it('cancels a start in progress without reporting an error', async () => {
		const errors: string[] = [];
		const handle = start({ execution: { createWorker: scripted('silent').factory, probeTimeoutMs: 100 }, onError: (error) => errors.push(error.code) });

		handle.dispose();
		await expect(handle.ready).rejects.toMatchObject({ code: 'RUNTIME_DISPOSED' });
		await new Promise((resolve) => {
			setTimeout(resolve, 200);
		});
		expect(errors).toEqual([]);
		expect(handle.state).toBe('disposed');
	});

	it('terminates every worker across repeated mounts', async () => {
		const worker = scripted('normal');
		const terminate = vi.spyOn(Worker.prototype, 'terminate');

		for (let round = 0; round < 5; round += 1) {
			const handle = start({ execution: { createWorker: worker.factory } });

			await handle.ready;
			expect(handle.executionPath).toBe('worker');
			handle.dispose();
		}
		expect(worker.workers).toHaveLength(5);
		expect(terminate).toHaveBeenCalledTimes(5);
		expect(new Set(terminate.mock.contexts)).toEqual(new Set(worker.workers));
	});
});
