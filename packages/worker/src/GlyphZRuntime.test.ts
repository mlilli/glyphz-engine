import { createImage, GlyphZBehaviorRegistry, type GlyphZImage, type GlyphZScene } from '@glyphz/core';
import { GLYPHZ_BUILT_IN_BEHAVIORS } from '@glyphz/core/behaviors';
import { GLYPHZ_ANSI_STRATEGY } from '@glyphz/core/renderers/ansi';
import { describe, expect, it } from 'vitest';

import type { GlyphZCanvasContext } from './GlyphZCanvasPresenter.js';

import { cellSizeFor, GLYPHZ_MAX_CANVAS_SIDE, GlyphZRuntime, type GlyphZRuntimeEnvironment } from './GlyphZRuntime.js';
import {
	envelope,
	type GlyphZHostMessages,
	type GlyphZInitializePayload,
	type GlyphZRuntimeMessage,
	type GlyphZRuntimeMessages,
} from './protocol.js';

/** A canvas whose 2D context records frames. */
class FakeCanvas {
	readonly context = {
		canvas: { height: 0, width: 0 },
		createImageData: (width: number, height: number): ImageData => createImage(width, height) as ImageData,
		frames: 0,
		putImageData(): void {
			this.frames += 1;
		},
	} satisfies { frames: number } & GlyphZCanvasContext;

	height = 0;

	width = 0;

	getContext(type: '2d'): unknown {
		expect(type).toBe('2d');

		return this.context;
	}
}

/** A controllable clock and frame scheduler, and a record of replies. */
class Harness {
	readonly canvas = new FakeCanvas();

	frameCallbacks: (() => void)[] = [];

	generation = 1;

	readonly posted: GlyphZRuntimeMessage[] = [];

	readonly runtime: GlyphZRuntime;

	time = 1000;

	private _requestId = 0;

	constructor(extra: Partial<GlyphZRuntimeEnvironment> = {}) {
		this.runtime = new GlyphZRuntime({
			behaviors: new GlyphZBehaviorRegistry(GLYPHZ_BUILT_IN_BEHAVIORS),
			executionPath: 'worker',
			now: () => this.time,
			post: (message) => this.posted.push(message),
			requestFrame: (callback) => {
				this.frameCallbacks.push(callback);

				return () => {
					this.frameCallbacks = this.frameCallbacks.filter((entry) => entry !== callback);
				};
			},
			strategies: [GLYPHZ_ANSI_STRATEGY],
			...extra,
		});
	}

	/** Advance the clock and run the frames that were due. */
	runFrame(elapsedMs: number): void {
		this.time += elapsedMs;
		const due = this.frameCallbacks;

		this.frameCallbacks = [];
		for (const callback of due) {
			callback();
		}
	}

	/** Send a message and return the replies to it. */
	async send<Type extends keyof GlyphZHostMessages>(type: Type, payload: GlyphZHostMessages[Type], overrides: { generation?: number; protocolVersion?: number } = {}): Promise<GlyphZRuntimeMessage[]> {
		this._requestId += 1;
		const requestId = this._requestId;

		await this.runtime.receive({ ...envelope(type, payload, requestId, overrides.generation ?? this.generation), ...overrides });

		return this.posted.filter((message) => message.requestId === requestId);
	}

	/** The STATE_CHANGED states posted so far. */
	async diagnostics(): Promise<GlyphZRuntimeMessages['DIAGNOSTICS']> {
		const [reply] = await this.send('GET_DIAGNOSTICS', {});

		return (reply as Extract<GlyphZRuntimeMessage, { type: 'DIAGNOSTICS' }>).payload;
	}

	states(): string[] {
		return this.posted.flatMap((message) => (message.type === 'STATE_CHANGED' ? [message.payload.state] : []));
	}
}

const MANIFEST = {
	behaviors: [{ config: { count: 16, twinkle: 2 }, id: 'stars', type: 'glyphz.procedural.starfield', version: 1 }],
	bindings: [{ id: 'power', mapping: { false: 0, true: 1 }, source: 'lit', target: { layer: 'lamp', property: 'opacity' } }],
	id: 'runtime-scene',
	inputs: { lit: { default: true, type: 'boolean' } },
	layers: [
		{ id: 'stars', source: { behavior: 'stars', type: 'procedural' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
		{ id: 'lamp', source: { color: '#ffaa00', type: 'solid' }, transform: { height: 0.5, width: 0.5, x: 0.25, y: 0.25 } },
	],
	metadata: { license: 'CC0-1.0', title: 'Runtime' },
	rendering: { grid: { columns: 16 }, presentation: 'ansi' },
	schemaVersion: 1,
	viewport: { aspectRatio: 2, coordinateSpace: 'normalized', fit: 'cover' },
};

/** A copy of `value` without `keys`. */
const without = (value: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> =>
	Object.fromEntries(Object.entries(value).filter(([key]) => !keys.includes(key)));

const initialize = (canvas: FakeCanvas, overrides: Partial<GlyphZInitializePayload> = {}): GlyphZInitializePayload => ({
	canvas,
	clock: { initialTick: 0, mode: 'realtime' },
	images: {},
	inputs: {},
	manifest: MANIFEST,
	reducedMotion: false,
	seed: 1982,
	suspension: [],
	viewport: { height: 80, width: 160 },
	...overrides,
});

describe('GlyphZRuntime handshake', () => {
	it('answers HELLO with its version and whether it could draw on the probe', async () => {
		const harness = new Harness();
		const probe = { getContext: () => ({ fillRect: (): undefined => undefined }) } as unknown as OffscreenCanvas;

		expect((await harness.send('HELLO', {}))[0]).toMatchObject({ payload: { canDraw: false, protocolVersion: 1 }, type: 'HELLO_ACK' });
		expect((await harness.send('HELLO', { probe }))[0]?.payload).toEqual({ canDraw: true, protocolVersion: 1 });
		const blank = { getContext: () => null } as unknown as OffscreenCanvas;
		const broken = {
			getContext: () => {
				throw new Error('detached');
			},
		} as unknown as OffscreenCanvas;

		expect((await harness.send('HELLO', { probe: blank }))[0]?.payload).toEqual({ canDraw: false, protocolVersion: 1 });
		expect((await harness.send('HELLO', { probe: broken }))[0]?.payload).toEqual({ canDraw: false, protocolVersion: 1 });
	});

	it('ignores anything that is not a host message', async () => {
		const harness = new Harness();

		for (const junk of [null, 'HELLO', { type: 'HELLO' }, { ...envelope('NOPE', {}, 1, 1) }, { ...envelope('HELLO', null, 1, 1) }]) {
			await harness.runtime.receive(junk);
		}
		expect(harness.posted).toEqual([]);
	});

	it('rejects a different protocol version', async () => {
		const harness = new Harness();

		expect((await harness.send('GET_DIAGNOSTICS', {}, { protocolVersion: 2 }))[0]).toMatchObject({
			payload: { code: 'WORKER_PROTOCOL_MISMATCH', message: 'Protocol version 2 is not 1.' },
			type: 'ERROR',
		});
	});

	it('refuses work before INITIALIZE', async () => {
		const harness = new Harness();

		expect((await harness.send('SET_INPUTS', { patch: {} }))[0]?.payload).toMatchObject({ code: 'WORKER_INITIALIZATION_FAILED' });
	});
});

describe('GlyphZRuntime initialization', () => {
	it('draws the first frame, then reports READY and starts running', async () => {
		const harness = new Harness();
		const replies = await harness.send('INITIALIZE', initialize(harness.canvas));

		expect(replies.map((message) => message.type)).toEqual(['READY']);
		expect(harness.states()).toEqual(['running']);
		expect(harness.canvas.context.frames).toBe(1);
		expect(harness.canvas.context.canvas).toEqual({ height: 80, width: 160 });
		expect(await harness.diagnostics()).toMatchObject({ cellSize: 10, columns: 16, executionPath: 'worker', presentedFrames: 1, rows: 8, state: 'running', tick: 0 });
		expect(harness.frameCallbacks).toHaveLength(1);
	});

	it('starts paused, still or at a later tick when asked', async () => {
		const paused = new Harness();

		await paused.send('INITIALIZE', initialize(paused.canvas, { suspension: ['offscreen', 'hidden', 'offscreen'] }));
		expect(paused.states()).toEqual(['paused']);
		expect((await paused.diagnostics()).suspension).toEqual(['hidden', 'offscreen']);
		expect(paused.frameCallbacks).toEqual([]);

		const still = new Harness();

		await still.send('INITIALIZE', initialize(still.canvas, { reducedMotion: true }));
		expect(still.states()).toEqual(['still']);

		const later = new Harness();

		await later.send('INITIALIZE', initialize(later.canvas, { clock: { initialTick: 90, mode: 'manual' } }));
		expect(later.states()).toEqual(['paused']);
		expect((await later.diagnostics()).tick).toBe(90);
	});

	it.each([
		['an invalid manifest', { manifest: { schemaVersion: 1 } }, 'INVALID_MANIFEST'],
		['a bad seed', { seed: -1 }, 'WORKER_INITIALIZATION_FAILED'],
		['a negative initial tick', { clock: { initialTick: -1, mode: 'manual' } }, 'WORKER_INITIALIZATION_FAILED'],
		['a clock speed of 0', { clock: { initialTick: 0, mode: 'realtime', speed: 0 } }, 'WORKER_INITIALIZATION_FAILED'],
		['a clock speed above 4', { clock: { initialTick: 0, mode: 'realtime', speed: 5 } }, 'WORKER_INITIALIZATION_FAILED'],
		['a clock speed that is not a number', { clock: { initialTick: 0, mode: 'realtime', speed: Number.NaN } }, 'WORKER_INITIALIZATION_FAILED'],
		['invalid inputs', { inputs: { lit: 3 } }, 'INVALID_INPUT'],
		['a malformed viewport', { viewport: { height: 10, width: Number.NaN } }, 'INVALID_INPUT'],
	] as const)('reports %s and enters the error state', async (_label, overrides, code) => {
		const harness = new Harness();
		const [reply] = await harness.send('INITIALIZE', initialize(harness.canvas, overrides as Partial<GlyphZInitializePayload>));

		expect(reply).toMatchObject({ payload: { code }, type: 'ERROR' });
		expect(harness.states()).toEqual(['error']);
	});

	it('reports a canvas without a 2D context as CANVAS_TRANSFER_FAILED', async () => {
		const harness = new Harness();
		const blank = { getContext: () => null, height: 0, width: 0 };
		const throwing = {
			getContext: () => {
				throw new Error('detached');
			},
			height: 0,
			width: 0,
		};

		expect((await harness.send('INITIALIZE', initialize(harness.canvas, { canvas: blank })))[0]?.payload).toMatchObject({ code: 'CANVAS_TRANSFER_FAILED' });
		expect((await harness.send('INITIALIZE', initialize(harness.canvas, { canvas: throwing })))[0]?.payload).toMatchObject({ code: 'CANVAS_TRANSFER_FAILED' });
	});

	it('loads image assets through the bitmap reader', async () => {
		const art = createImage(4, 4);

		art.data.fill(255);
		const read: ImageBitmap[] = [];
		const harness = new Harness({
			readBitmap: (bitmap) => {
				read.push(bitmap);

				return art;
			},
		});
		const bitmap = { close: () => undefined, height: 4, width: 4 } as unknown as ImageBitmap;
		const manifest = {
			...without(MANIFEST, ['behaviors', 'bindings']),
			assets: { art: { src: 'art.png', type: 'image' }, pixels: { src: 'pixels.png', type: 'image' } },
			layers: [
				{ id: 'art', source: { asset: 'art', type: 'image' }, transform: { height: 1, width: 1, x: 0, y: 0 } },
				{ id: 'pixels', source: { asset: 'pixels', type: 'image' }, transform: { height: 1, width: 0.5, x: 0, y: 0 } },
			],
		};
		const images: Record<string, GlyphZImage | ImageBitmap> = { art: bitmap, pixels: art };

		expect((await harness.send('INITIALIZE', initialize(harness.canvas, { images, manifest })))[0]?.type).toBe('READY');
		expect(read).toEqual([bitmap]);
	});

	it.each([
		['a negative width', { height: 10, width: -5 }],
		['a negative height', { height: -1, width: 10 }],
		['an infinite height', { height: Number.POSITIVE_INFINITY, width: 10 }],
	])('refuses a resize with %s and keeps the last size', async (_label, viewport) => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { viewport: { devicePixelRatio: 2, height: 80, width: 160 } }));
		expect((await harness.send('RESIZE', { viewport }))[0]).toMatchObject({ payload: { code: 'INVALID_INPUT' }, type: 'ERROR' });
		expect((await harness.diagnostics()).cellSize).toBe(20);
		expect(harness.states()).not.toContain('error');
	});

	it('steps the grid through a resolution evolution, resizing cells to fill the viewport', async () => {
		// 300 ms is 18 ticks: 4 columns, then 8 from tick 9, then the full 16 from tick 18.
		const manifest = {
			...MANIFEST,
			rendering: { ...MANIFEST.rendering, resolutionEvolution: { durationMs: 300, keyframes: [{ columns: 4, progress: 0 }, { columns: 8, progress: 0.5 }, { columns: 16, progress: 1 }] } },
		};
		const harness = new Harness();
		const sizes = async (): Promise<[number, number, number]> => {
			const { cellSize, columns, rows } = await harness.diagnostics();

			return [columns, rows, cellSize];
		};

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'manual' }, manifest, viewport: { height: 80, width: 160 } }));
		expect(await sizes()).toEqual([4, 2, 40]);
		expect(harness.canvas.context.canvas).toEqual({ height: 80, width: 160 });
		await harness.send('ADVANCE', { steps: 9 });
		expect(await sizes()).toEqual([8, 4, 20]);
		await harness.send('RESIZE', { viewport: { height: 40, width: 80 } });
		expect(await sizes()).toEqual([8, 4, 10]);
		await harness.send('ADVANCE', { steps: 9 });
		expect(await sizes()).toEqual([16, 8, 5]);
		expect(harness.canvas.context.canvas).toEqual({ height: 40, width: 80 });

		const still = new Harness();

		await still.send('INITIALIZE', initialize(still.canvas, { manifest, reducedMotion: true }));
		expect((await still.diagnostics()).columns).toBe(16);
	});

	it('sizes cells from the viewport and device pixel ratio, within limits', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { viewport: { devicePixelRatio: 2, height: 80, width: 160 } }));
		expect((await harness.diagnostics()).cellSize).toBe(20);
		await harness.send('RESIZE', { viewport: { devicePixelRatio: Number.NaN, height: 10, width: 8 } });
		expect((await harness.diagnostics()).cellSize).toBe(2);
		await harness.send('RESIZE', { viewport: { devicePixelRatio: -1, height: 1e6, width: 1e6 } });
		expect((await harness.diagnostics()).cellSize).toBe(64);
		await harness.send('RESIZE', { viewport: { height: 0, width: 0 } });
		expect((await harness.diagnostics()).cellSize).toBe(2);

		// A wide grid is capped so the backing store stays within the side limit.
		const sceneFitting = (fit: 'contain' | 'cover', rowsFor = (columns: number): number => Math.round(columns / 2)): GlyphZScene =>
			({ manifest: { viewport: { fit } }, rowsFor }) as unknown as GlyphZScene;

		expect(cellSizeFor({ height: 1e5, width: 1e6 }, sceneFitting('contain'), 1000)).toBe(Math.floor(GLYPHZ_MAX_CANVAS_SIDE / 1000));
		expect(cellSizeFor({ height: 1e5, width: 1e6 }, sceneFitting('contain', () => 4000), 100)).toBe(2);
	});

	it('sizes cells to cover a box taller than the scene, or to fit inside it', () => {
		// A 100 × 50 grid in a 400 × 400 box: 4 px per cell across, 8 px down.
		const sceneFitting = (fit: 'contain' | 'cover'): GlyphZScene => ({ manifest: { viewport: { fit } }, rowsFor: () => 50 }) as unknown as GlyphZScene;

		expect(cellSizeFor({ height: 400, width: 400 }, sceneFitting('cover'), 100)).toBe(8);
		expect(cellSizeFor({ height: 400, width: 400 }, sceneFitting('contain'), 100)).toBe(4);
		expect(cellSizeFor({ devicePixelRatio: 2, height: 100, width: 400 }, sceneFitting('cover'), 100)).toBe(8);
	});
});

describe('GlyphZRuntime frame loop', () => {
	it('issues ticks at the clock speed', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'realtime', speed: 0.8 } }));
		for (let frame = 0; frame < 60; frame += 1) {
			harness.runFrame(1000 / 60);
		}
		// One wall second at 0.8 is 48 scene ticks.
		expect((await harness.diagnostics()).tick).toBe(48);
	});

	it('advances whole ticks from elapsed time and presents at most 30 times a second', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		harness.runFrame(16);
		expect(await harness.diagnostics()).toMatchObject({ presentedFrames: 1, tick: 0 });
		harness.runFrame(17.5);
		expect(await harness.diagnostics()).toMatchObject({ presentedFrames: 2, tick: 2 });
		harness.runFrame(1000);
		expect((await harness.diagnostics()).tick).toBe(17);
		expect(harness.frameCallbacks).toHaveLength(1);
	});

	it('stops while any suspension reason holds and resumes without catching up', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		await harness.send('SET_SUSPENSION', { reasons: ['user', 'hidden'] });
		expect(harness.frameCallbacks).toEqual([]);
		await harness.send('SET_SUSPENSION', { reasons: ['hidden'] });
		expect(harness.states()).toEqual(['running', 'paused']);
		harness.time += 60_000;
		await harness.send('SET_SUSPENSION', { reasons: [] });
		expect(harness.states()).toEqual(['running', 'paused', 'running']);
		harness.runFrame(34);
		expect((await harness.diagnostics()).tick).toBe(2);
	});

	it('keeps one loop when an update leaves it running', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		await harness.send('SET_SUSPENSION', { reasons: [] });
		expect(harness.frameCallbacks).toHaveLength(1);
		expect(harness.states()).toEqual(['running']);
	});

	it('runs scenes that name no behaviors without a registry', async () => {
		const harness = new Harness({ behaviors: undefined });
		const manifest = { ...without(MANIFEST, ['behaviors']), layers: MANIFEST.layers.slice(1) };

		expect((await harness.send('INITIALIZE', initialize(harness.canvas, { manifest })))[0]?.type).toBe('READY');
	});

	it('reports a failure inside a frame as RENDER_FAILED and stops', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		harness.canvas.context.putImageData = (): never => {
			throw new Error('context lost');
		};
		harness.runFrame(40);
		expect(harness.posted.at(-1)).toMatchObject({ payload: { code: 'RENDER_FAILED', message: 'context lost' }, requestId: 0, type: 'ERROR' });
		expect(harness.states().at(-1)).toBe('error');
		expect(harness.frameCallbacks).toEqual([]);
	});
});

describe('GlyphZRuntime inputs and motion', () => {
	it('redraws at once for input changes while not running, and acknowledges', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { reducedMotion: true }));
		const before = (await harness.diagnostics()).frameHash;

		expect((await harness.send('SET_INPUTS', { patch: { lit: false } }))[0]?.type).toBe('ACK');
		const after = await harness.diagnostics();

		expect(after.frameHash).not.toBe(before);
		expect(after.presentedFrames).toBe(2);
		await harness.send('HYDRATE_INPUTS', { snapshot: {} });
		expect((await harness.diagnostics()).frameHash).toBe(before);
	});

	it('leaves input changes to the loop while running', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		await harness.send('SET_INPUTS', { patch: { lit: false } });
		await harness.send('HYDRATE_INPUTS', { snapshot: { lit: false } });
		expect((await harness.diagnostics()).presentedFrames).toBe(1);
	});

	it('switches between still and running with reduced motion', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		await harness.send('SET_REDUCED_MOTION', { enabled: true });
		expect(harness.frameCallbacks).toEqual([]);
		await harness.send('SET_REDUCED_MOTION', { enabled: false });
		expect(harness.states()).toEqual(['running', 'still', 'running']);
		expect(harness.frameCallbacks).toHaveLength(1);
	});

	it('rejects invalid inputs without changing the frame', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { reducedMotion: true }));
		expect((await harness.send('SET_INPUTS', { patch: { lit: 'yes' } }))[0]?.payload).toMatchObject({ code: 'INVALID_INPUT' });
		expect((await harness.diagnostics()).presentedFrames).toBe(1);
	});
});

describe('GlyphZRuntime manual clock and stills', () => {
	it('advances only on request, drawing each result', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'manual' } }));
		await harness.send('ADVANCE', { steps: 30 });
		expect(await harness.diagnostics()).toMatchObject({ presentedFrames: 2, tick: 30 });
		expect((await harness.send('ADVANCE', { steps: -1 }))[0]?.payload).toMatchObject({ code: 'RENDER_FAILED' });
	});

	it('refuses ADVANCE on the realtime clock', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		expect((await harness.send('ADVANCE', { steps: 1 }))[0]?.payload).toMatchObject({ code: 'UNSUPPORTED_CAPABILITY', message: 'ADVANCE needs the manual clock.' });
	});

	it('renders a still on request', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		await harness.send('RENDER_STILL', {});
		expect((await harness.diagnostics()).presentedFrames).toBe(2);
	});

	it('updates a surface and presents the change', async () => {
		const manifest = {
			...MANIFEST,
			layers: [...MANIFEST.layers, { id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 0.5, width: 0.5, x: 0.5, y: 0.5 } }],
			surfaces: { crt: { colors: { background: '#000000', foreground: '#00ccff' }, height: 16, type: 'bitmap-text', width: 16 } },
		};
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'manual' }, manifest }));
		const before = await harness.diagnostics();

		expect((await harness.send('UPDATE_SURFACE', { content: { lines: ['##', '##'], type: 'text' }, surfaceId: 'crt' }))[0]?.type).toBe('ACK');
		const after = await harness.diagnostics();

		expect(after.frameHash).not.toBe(before.frameHash);
		expect(after.presentedFrames).toBe(before.presentedFrames + 1);
		expect((await harness.send('UPDATE_SURFACE', { content: { lines: 'no', type: 'text' }, surfaceId: 'crt' }))[0]?.payload).toMatchObject({ code: 'INVALID_INPUT' });
	});

	it('applies rendering overrides and presents the change', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'manual' } }));
		const before = await harness.diagnostics();

		expect((await harness.send('SET_RENDERING', { overrides: { columns: 4 } }))[0]?.type).toBe('ACK');
		const after = await harness.diagnostics();

		expect(after.columns).toBe(4);
		expect(after.presentedFrames).toBe(before.presentedFrames + 1);
		expect((await harness.send('SET_RENDERING', { overrides: { columns: -1 } }))[0]?.payload).toMatchObject({ code: 'INVALID_INPUT' });
	});

	it('draws native surfaces over the frame and counts them in the frame hash', async () => {
		const manifest = {
			...MANIFEST,
			layers: [...MANIFEST.layers, { id: 'screen', source: { surface: 'crt', type: 'surface' }, transform: { height: 0.5, width: 0.5, x: 0.5, y: 0.5 } }],
			surfaces: { crt: { colors: { background: '#000000', foreground: '#00ccff' }, height: 16, presentation: 'native', type: 'bitmap-text', width: 16 } },
		};
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 0, mode: 'manual' }, manifest }));
		const before = await harness.diagnostics();

		await harness.send('UPDATE_SURFACE', { content: { cursor: true, lines: [], type: 'text' }, surfaceId: 'crt' });
		const after = await harness.diagnostics();

		expect(before.frameHash).toContain('+screen@1:1.000');
		expect(after.frameHash).toContain('+screen@2:1.000');
	});
});

describe('GlyphZRuntime generations and disposal', () => {
	it('drops messages from an older generation', async () => {
		const harness = new Harness();

		harness.generation = 5;
		await harness.send('INITIALIZE', initialize(harness.canvas));
		expect(await harness.send('SET_INPUTS', { patch: { lit: false } }, { generation: 4 })).toEqual([]);
		expect(await harness.send('DISPOSE', {}, { generation: 4 })).toEqual([]);
		expect(harness.runtime.state).toBe('running');
	});

	it('replaces the scene on a newer INITIALIZE', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		harness.generation = 2;
		await harness.send('INITIALIZE', initialize(harness.canvas, { clock: { initialTick: 5, mode: 'manual' } }));
		expect(harness.frameCallbacks).toEqual([]);
		expect(await harness.diagnostics()).toMatchObject({ state: 'paused', tick: 5 });
		expect(harness.states()).toEqual(['running', 'loading', 'paused']);
	});

	it('disposes idempotently and refuses work afterwards', async () => {
		const harness = new Harness();

		await harness.send('INITIALIZE', initialize(harness.canvas));
		expect((await harness.send('DISPOSE', {}))[0]?.type).toBe('DISPOSED');
		expect((await harness.send('DISPOSE', {}))[0]?.type).toBe('DISPOSED');
		expect(harness.frameCallbacks).toEqual([]);
		expect(harness.runtime.state).toBe('disposed');
		expect((await harness.send('SET_INPUTS', { patch: {} }))[0]?.payload).toEqual({
			code: 'RUNTIME_DISPOSED',
			message: 'Cannot handle SET_INPUTS: the runtime is disposed.',
		});
	});

	it('handles messages in arrival order', async () => {
		const harness = new Harness();
		const order: string[] = [];
		const sends = [harness.send('INITIALIZE', initialize(harness.canvas, { reducedMotion: true })), harness.send('SET_INPUTS', { patch: { lit: false } }), harness.send('GET_DIAGNOSTICS', {})];

		for (const replies of await Promise.all(sends)) {
			order.push(...replies.map((message) => message.type));
		}
		expect(order).toEqual(['READY', 'ACK', 'DIAGNOSTICS']);
	});
});
