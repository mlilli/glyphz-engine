/**
 * The runtime: one scene, one canvas, one frame loop, driven by protocol messages.
 *
 * @remarks
 * The same class runs inside a module worker ({@link serveGlyphZWorker}) and on the main thread,
 * so both execution paths produce identical logical frames. Messages are handled strictly in the
 * order they arrive, each after the previous one has finished, so an input patch sent after
 * INITIALIZE always lands on the initialized scene. Everything the runtime needs from its
 * surroundings (time, frame scheduling, image decoding, posting replies) comes in through
 * {@link GlyphZRuntimeEnvironment}, which keeps it testable without a browser.
 *
 * @packageDocumentation
 */

import {
	GlyphZBehaviorRegistry,
	GlyphZCapabilityError,
	type GlyphZCellBuffer,
	GlyphZInputError,
	type GlyphZRenderingStrategy,
	GlyphZRuntimeError,
	GlyphZScene,
	GlyphZTickAccumulator,
	GlyphZWorkerError,
	hashCellBuffer,
} from '@glyphz/core';

import { type GlyphZBitmapReader, readBitmap, resolveImages } from './GlyphZAssetLoader.js';
import { type GlyphZCanvasContext, GlyphZCanvasPresenter } from './GlyphZCanvasPresenter.js';
import {
	envelope,
	GLYPHZ_PROTOCOL_VERSION,
	type GlyphZDiagnostics,
	type GlyphZHostMessage,
	type GlyphZInitializePayload,
	type GlyphZLifecycleState,
	type GlyphZRuntimeMessage,
	type GlyphZRuntimeMessages,
	type GlyphZSuspensionReason,
	type GlyphZViewport,
	isHostMessage,
	serializeError,
} from './protocol.js';

/** The largest backing-store side, in device pixels. */
export const GLYPHZ_MAX_CANVAS_SIDE = 8192;

/** Presentation interval: frames are drawn at most this often while running (30 per second). */
export const GLYPHZ_FRAME_INTERVAL_MS = 1000 / 30;

/** What the runtime needs from wherever it runs. */
export interface GlyphZRuntimeEnvironment {
	/** Behaviors the scenes may name. */
	readonly behaviors?: GlyphZBehaviorRegistry;
	/** Which execution path this is, for diagnostics. */
	readonly executionPath: 'main-thread' | 'worker';
	/** Reads transferred bitmaps into pixels; default {@link readBitmap}. */
	readonly readBitmap?: GlyphZBitmapReader;
	/** Monotonic milliseconds. */
	readonly now: () => number;
	/** Send a message to the host. Transfer lists are never needed in this direction. */
	readonly post: (message: GlyphZRuntimeMessage) => void;
	/** Run `callback` before the next frame; returns a function that cancels it. */
	readonly requestFrame: (callback: () => void) => () => void;
	/** Rendering strategies the scenes may use. */
	readonly strategies: readonly GlyphZRenderingStrategy[];
}

/** A canvas the runtime can draw on. */
type DrawableCanvas = GlyphZInitializePayload['canvas'];

/** Everything that exists only after INITIALIZE. */
interface Mounted {
	buffer: GlyphZCellBuffer;
	cellSize: number;
	readonly manual: boolean;
	readonly presenter: GlyphZCanvasPresenter;
	/** Scene seconds per wall second, on the realtime clock. */
	readonly scene: GlyphZScene;
	readonly speed: number;
	/** The last viewport, kept to size cells again when the grid density changes. */
	viewport: GlyphZViewport;
}

/** The fastest realtime clock speed: four scene seconds per wall second. */
export const GLYPHZ_MAX_CLOCK_SPEED = 4;

/** Drives one scene from protocol messages. */
export class GlyphZRuntime {
	private readonly _accumulator = new GlyphZTickAccumulator();

	private _cancelFrame: (() => void) | undefined;

	private readonly _environment: GlyphZRuntimeEnvironment;

	private _frameHash = '';

	private _generation = 0;

	private _lastFrameMs = 0;

	private _lastPresentAt = Number.NEGATIVE_INFINITY;

	private _lastTickAt = 0;

	private _mounted: Mounted | undefined;

	private _presentedFrames = 0;

	private _queue: Promise<void> = Promise.resolve();

	private _reducedMotion = false;

	private _state: GlyphZLifecycleState = 'loading';

	private _suspension: readonly GlyphZSuspensionReason[] = [];

	/**
	 * @param environment - Time, scheduling, decoding and the reply channel
	 */
	constructor(environment: GlyphZRuntimeEnvironment) {
		this._environment = environment;
	}

	/** The current lifecycle state. */
	get state(): GlyphZLifecycleState {
		return this._state;
	}

	/**
	 * Accept a message from the host. Handled after every earlier message has finished.
	 *
	 * @param data - Whatever arrived; anything that is not a host message is ignored
	 * @returns A promise that settles once this message has been handled (useful in tests)
	 */
	async receive(data: unknown): Promise<void> {
		if (!isHostMessage(data)) {
			return this._queue;
		}
		this._queue = this._queue.then(() => {
			this._dispatch(data);
		});

		return this._queue;
	}

	private _apply(message: Exclude<GlyphZHostMessage, { type: 'DISPOSE' | 'GET_DIAGNOSTICS' | 'HELLO' | 'INITIALIZE' }>, mounted: Mounted): void {
		switch (message.type) {
			case 'ADVANCE': {
				const { steps } = message.payload;

				if (!mounted.manual) {
					throw new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', 'ADVANCE needs the manual clock.');
				}
				mounted.scene.advance(steps);
				this._present();
				break;
			}
			case 'HYDRATE_INPUTS': {
				mounted.scene.replaceInputs(message.payload.snapshot);
				this._presentUnlessRunning();
				break;
			}
			case 'RENDER_STILL': {
				this._present();
				break;
			}
			case 'RESIZE': {
				checkViewport(message.payload.viewport);
				mounted.viewport = message.payload.viewport;
				mounted.cellSize = cellSizeFor(message.payload.viewport, mounted.scene, mounted.buffer.columns);
				this._present();
				break;
			}
			case 'SET_INPUTS': {
				mounted.scene.setInputs(message.payload.patch);
				this._presentUnlessRunning();
				break;
			}
			case 'SET_REDUCED_MOTION': {
				this._reducedMotion = message.payload.enabled;
				mounted.scene.setReducedMotion(this._reducedMotion);
				this._updateState();
				this._presentUnlessRunning();
				break;
			}
			case 'SET_RENDERING': {
				mounted.scene.setRendering(message.payload.overrides);
				this._presentUnlessRunning();
				break;
			}
			case 'SET_SUSPENSION': {
				this._suspension = [...new Set(message.payload.reasons)].sort();
				this._updateState();
				break;
			}
			case 'UPDATE_SURFACE': {
				mounted.scene.updateSurface(message.payload.surfaceId, message.payload.content);
				this._presentUnlessRunning();
				break;
			}
		}
	}


	private _diagnostics(mounted: Mounted): GlyphZDiagnostics {
		return {
			cellSize: mounted.cellSize,
			columns: mounted.buffer.columns,
			executionPath: this._environment.executionPath,
			frameHash: this._frameHash,
			lastFrameMs: this._lastFrameMs,
			presentedFrames: this._presentedFrames,
			rows: mounted.buffer.rows,
			state: this._state,
			suspension: this._suspension,
			tick: mounted.scene.tick,
		};
	}

	private _dispatch(message: GlyphZHostMessage): void {
		if (message.type === 'HELLO') {
			this._reply(message, 'HELLO_ACK', { canDraw: probe(message.payload.probe), protocolVersion: GLYPHZ_PROTOCOL_VERSION });

			return;
		}
		const version: number = message.protocolVersion;

		if (version !== GLYPHZ_PROTOCOL_VERSION) {
			this._fail(
				message,
				new GlyphZWorkerError('WORKER_PROTOCOL_MISMATCH', `Protocol version ${String(version)} is not ${String(GLYPHZ_PROTOCOL_VERSION)}.`),
			);

			return;
		}
		if (message.generation < this._generation) {
			return;
		}
		if (message.type === 'DISPOSE') {
			this._dispose();
			this._reply(message, 'DISPOSED', {});

			return;
		}
		if (this._state === 'disposed') {
			this._fail(message, new GlyphZRuntimeError('RUNTIME_DISPOSED', `Cannot handle ${message.type}: the runtime is disposed.`));

			return;
		}
		try {
			this._handle(message);
		} catch (error) {
			this._fail(message, error);
		}
	}

	private _dispose(): void {
		this._stopLoop();
		this._mounted = undefined;
		this._setState('disposed');
	}

	private _fail(message: GlyphZHostMessage, error: unknown): void {
		if (message.type === 'INITIALIZE') {
			this._setState('error');
		}
		this._reply(message, 'ERROR', serializeError(error, message.type === 'INITIALIZE' ? 'WORKER_INITIALIZATION_FAILED' : 'RENDER_FAILED'));
	}

	private _frame(): void {
		this._cancelFrame = undefined;
		const mounted = this._mounted as Mounted;
		const now = this._environment.now();
		const ticks = this._accumulator.accumulate(Math.max(0, now - this._lastTickAt) * mounted.speed);

		this._lastTickAt = now;
		try {
			mounted.scene.advance(ticks);
			if (now - this._lastPresentAt >= GLYPHZ_FRAME_INTERVAL_MS - 1) {
				this._present();
			}
		} catch (error) {
			this._setState('error');
			this._environment.post(envelope('ERROR', serializeError(error, 'RENDER_FAILED'), 0, this._generation));

			return;
		}
		this._cancelFrame = this._environment.requestFrame(() => {
			this._frame();
		});
	}

	private _handle(message: Exclude<GlyphZHostMessage, { type: 'DISPOSE' | 'HELLO' }>): void {
		if (message.type === 'INITIALIZE') {
			this._initialize(message.payload, message.generation);
			this._reply(message, 'READY', {});

			return;
		}
		const mounted = this._mounted;

		if (mounted === undefined) {
			throw new GlyphZWorkerError('WORKER_INITIALIZATION_FAILED', `Cannot handle ${message.type} before INITIALIZE.`);
		}
		if (message.type === 'GET_DIAGNOSTICS') {
			this._reply(message, 'DIAGNOSTICS', this._diagnostics(mounted));

			return;
		}
		this._apply(message, mounted);
		this._reply(message, 'ACK', {});
	}

	private _initialize(payload: GlyphZInitializePayload, generation: number): void {
		this._stopLoop();
		this._mounted = undefined;
		this._generation = generation;
		this._setState('loading');
		checkViewport(payload.viewport);
		const context = contextOf(payload.canvas);
		const images = resolveImages(payload.manifest, payload.images, this._environment.readBitmap ?? readBitmap);
		const scene = new GlyphZScene(payload.manifest, {
			behaviors: this._environment.behaviors ?? new GlyphZBehaviorRegistry(),
			images,
			inputs: payload.inputs,
			reducedMotion: payload.reducedMotion,
			seed: payload.seed,
			strategies: this._environment.strategies,
		});
		const { initialTick, mode, speed = 1 } = payload.clock;

		if (!Number.isInteger(initialTick) || initialTick < 0) {
			throw new RangeError(`The initial tick must be a non-negative integer, got ${String(initialTick)}.`);
		}
		if (!Number.isFinite(speed) || speed <= 0 || speed > GLYPHZ_MAX_CLOCK_SPEED) {
			throw new RangeError(`The clock speed must be above 0 and at most ${String(GLYPHZ_MAX_CLOCK_SPEED)}, got ${String(speed)}.`);
		}
		scene.advance(initialTick);
		const buffer = scene.createCellBuffer();

		this._mounted = {
			buffer,
			cellSize: cellSizeFor(payload.viewport, scene, buffer.columns),
			manual: mode === 'manual',
			presenter: new GlyphZCanvasPresenter(context),
			scene,
			speed,
			viewport: payload.viewport,
		};
		this._reducedMotion = payload.reducedMotion;
		this._suspension = [...new Set(payload.suspension)].sort();
		this._present();
		this._updateState();
	}

	private _present(): void {
		const mounted = this._mounted as Mounted;
		const started = this._environment.now();
		const columns = mounted.scene.columnsAt();

		// A resolution evolution changes the grid density between frames: resize the buffer and cells.
		if (columns !== mounted.buffer.columns) {
			mounted.buffer = mounted.scene.createCellBuffer(columns);
			mounted.cellSize = cellSizeFor(mounted.viewport, mounted.scene, columns);
		}
		mounted.scene.render(mounted.buffer);
		const overlays = mounted.scene.overlays();

		mounted.presenter.present(mounted.buffer, mounted.cellSize, overlays);
		this._frameHash = overlays.length === 0 ? hashCellBuffer(mounted.buffer) : `${hashCellBuffer(mounted.buffer)}+${overlays.map((overlay) => `${overlay.layerId}@${String(overlay.version)}:${overlay.opacity.toFixed(3)}`).join(',')}`;
		this._presentedFrames += 1;
		this._lastPresentAt = started;
		this._lastFrameMs = this._environment.now() - started;
	}

	private _presentUnlessRunning(): void {
		if (this._state !== 'running') {
			this._present();
		}
	}

	private _reply<Type extends keyof GlyphZRuntimeMessages>(message: GlyphZHostMessage, type: Type, payload: GlyphZRuntimeMessages[Type]): void {
		this._environment.post(envelope(type, payload, message.requestId, message.generation) as GlyphZRuntimeMessage);
	}

	private _setState(state: GlyphZLifecycleState): void {
		if (state !== this._state) {
			this._state = state;
			this._environment.post(envelope('STATE_CHANGED', { state }, 0, this._generation));
		}
	}

	private _stopLoop(): void {
		this._cancelFrame?.();
		this._cancelFrame = undefined;
	}

	private _updateState(): void {
		const mounted = this._mounted as Mounted;
		let next: GlyphZLifecycleState = 'running';

		if (this._reducedMotion) {
			next = 'still';
		} else if (this._suspension.length > 0 || mounted.manual) {
			next = 'paused';
		}
		if (next === 'running' && this._cancelFrame === undefined) {
			this._accumulator.reset();
			this._lastTickAt = this._environment.now();
			this._cancelFrame = this._environment.requestFrame(() => {
				this._frame();
			});
		} else if (next !== 'running') {
			this._stopLoop();
		}
		this._setState(next);
	}
}

/**
 * Get a 2D context from a canvas, or fail with CANVAS_TRANSFER_FAILED.
 *
 * @param canvas - The canvas from INITIALIZE
 * @returns Its 2D context
 */
function contextOf(canvas: DrawableCanvas): GlyphZCanvasContext {
	let context: unknown;

	try {
		context = canvas.getContext('2d');
	} catch (error) {
		throw new GlyphZWorkerError('CANVAS_TRANSFER_FAILED', 'The canvas has no usable 2D context.', { cause: error });
	}
	if (context === null || typeof context !== 'object') {
		throw new GlyphZWorkerError('CANVAS_TRANSFER_FAILED', 'The canvas has no usable 2D context.');
	}

	return context as GlyphZCanvasContext;
}

/**
 * Whether a throwaway canvas can be drawn on.
 *
 * @param canvas - The probe canvas, if the host sent one
 * @returns `true` when drawing on it worked
 */
function probe(canvas: OffscreenCanvas | undefined): boolean {
	if (canvas === undefined) {
		return false;
	}
	try {
		const context = canvas.getContext('2d');

		if (context === null) {
			return false;
		}
		context.fillRect(0, 0, 1, 1);

		return true;
	} catch {
		return false;
	}
}

/**
 * Refuse a viewport whose size is not a finite, non-negative number of CSS pixels.
 *
 * @param viewport - The host's viewport
 * @throws GlyphZInputError for a malformed size
 */
function checkViewport(viewport: GlyphZViewport): void {
	const { height, width } = viewport;

	if (!(Number.isFinite(width) && Number.isFinite(height) && width >= 0 && height >= 0)) {
		throw new GlyphZInputError('INVALID_INPUT', `The viewport must be a finite, non-negative size, got ${String(width)}×${String(height)}.`);
	}
}

/**
 * The cell size that fills a viewport, within the backing-store limit.
 *
 * @remarks
 * The canvas always has the scene's aspect ratio; the host fits it to its box (with CSS `object-fit`
 * matching the manifest's `viewport.fit` and `anchor`). For `cover` the cells are sized for the
 * longer fit, so the cropped picture is not enlarged; for `contain`, the shorter.
 *
 * @param viewport - CSS size and device pixel ratio
 * @param scene - The scene, for its row count and viewport fit
 * @param columns - Grid columns
 * @returns Device pixels per cell side, from 2 to 64
 */
export function cellSizeFor(viewport: GlyphZViewport, scene: GlyphZScene, columns: number): number {
	const ratio = viewport.devicePixelRatio ?? 1;
	const scale = Number.isFinite(ratio) && ratio > 0 ? ratio : 1;
	const rows = scene.rowsFor(columns);
	const across = (viewport.width * scale) / columns;
	const down = (viewport.height * scale) / rows;
	const wanted = Math.floor(scene.manifest.viewport.fit === 'cover' ? Math.max(across, down) : Math.min(across, down));
	const largest = Math.floor(GLYPHZ_MAX_CANVAS_SIDE / Math.max(columns, rows));

	return Math.max(2, Math.min(wanted, largest, 64));
}
