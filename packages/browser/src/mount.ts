/**
 * `mount()`: start a scene on a canvas and get a handle to control it.
 *
 * @remarks
 * The fallback ladder, top first:
 *
 * 1. A module worker drawing into the canvas, transferred as an `OffscreenCanvas`. Used when the
 *    host passes `createWorker` and a probe proves the worker can draw on a throwaway canvas.
 * 2. The same runtime on the main thread, when the worker is unavailable before the canvas is
 *    transferred, or when it fails after transfer and the host supplies a fresh canvas through
 *    `replaceCanvas` (a transferred canvas can never be drawn on from the main thread again).
 * 3. The host's own fallback content, which it keeps showing until `ready` resolves and restores
 *    on `error`. GlyphZ never removes or hides host content.
 *
 * `mount()` returns at once; `ready` resolves after the first complete frame is on the canvas.
 *
 * @packageDocumentation
 */

import type { GlyphZInputs } from '@glyphz/core';

import { GlyphZCapabilityError, type GlyphZError, type GlyphZRenderingOverrides, GlyphZRuntimeError, type GlyphZSceneManifest, GlyphZWorkerError } from '@glyphz/schema';
import {
	envelope,
	GLYPHZ_PROTOCOL_VERSION,
	type GlyphZClockMode,
	type GlyphZDiagnostics,
	type GlyphZHostMessages,
	type GlyphZLifecycleState,
	type GlyphZRuntimeMessage,
	type GlyphZViewport,
	type GlyphZWorkerDefinitions,
	reviveError,
	serializeError,
} from '@glyphz/worker';

import { loadBitmaps, loadManifest } from './assets.js';
import { type GlyphZChannel, type GlyphZChannelListener, mainThreadChannel, workerChannel } from './channels.js';
import { GlyphZPageSignals } from './GlyphZPageSignals.js';

/** Where the runtime may run. `auto` tries the worker and falls back to the main thread. */
export type GlyphZExecutionMode = 'auto' | 'main-thread' | 'worker';

/** How long the worker probe may take before `auto` gives up on the worker. */
export const GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS = 3000;

/** What `mount()` needs. */
export interface GlyphZMountOptions {
	readonly accessibility?: {
		/** Force reduced motion on or off; by default it follows `prefers-reduced-motion`. */
		readonly reducedMotion?: boolean;
	};
	/**
	 * Image URLs by manifest asset id, replacing the manifest's `src` (for example, a hashed build
	 * URL). Relative URLs resolve like `src`. Every image must be on the page's origin.
	 */
	readonly assets?: Readonly<Record<string, string>>;
	/**
	 * `mode` defaults to `realtime`. `speed` (default 1, at most 4) is scene seconds per wall second on
	 * the realtime clock: 0.8 makes a 120 s scene-time day last 150 s.
	 */
	readonly clock?: { readonly initialTick?: number; readonly mode?: GlyphZClockMode; readonly speed?: number };
	/** Behaviors and strategies for the main-thread runtime. Required unless `execution.mode` is `worker`. */
	readonly definitions?: GlyphZWorkerDefinitions;
	readonly execution?: {
		/** Start a module worker whose module calls `serveGlyphZWorker`. */
		readonly createWorker?: () => Worker;
		readonly mode?: GlyphZExecutionMode;
		/** Default {@link GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS}. */
		readonly probeTimeoutMs?: number;
		/** Swap in a fresh canvas after a transferred one failed; enables main-thread recovery. */
		readonly replaceCanvas?: (previous: HTMLCanvasElement) => HTMLCanvasElement;
	};
	readonly inputs?: GlyphZInputs;
	/** A manifest object, or a `URL` to a same-origin JSON manifest. */
	readonly manifest: unknown;
	readonly onError?: (error: GlyphZError) => void;
	readonly onStateChange?: (state: GlyphZLifecycleState) => void;
	readonly seed: number;
}

/** Control over a mounted scene. */
export interface GlyphZHandle {
	advance(steps: number): Promise<void>;
	dispose(): void;
	/** Which path the runtime ended up on, once known. */
	readonly executionPath: 'main-thread' | 'worker' | undefined;
	getDiagnostics(): Promise<GlyphZDiagnostics>;
	pause(): void;
	/** Resolves after the first complete frame; rejects if the scene cannot start. */
	readonly ready: Promise<void>;
	renderStill(): Promise<void>;
	replaceInputs(snapshot: GlyphZInputs): Promise<void>;
	resize(viewport: GlyphZViewport): void;
	resume(): void;
	setInputs(patch: GlyphZInputs): Promise<void>;
	setReducedMotion(enabled: boolean): void;
	/** Change grid columns and dithering live, replacing earlier overrides; `{}` restores the manifest's. */
	setRendering(overrides: GlyphZRenderingOverrides): Promise<void>;
	readonly state: GlyphZLifecycleState;
	updateSurface(surfaceId: string, content: unknown): Promise<void>;
}

/** Codes that mean the execution path broke, not the scene; worth one retry on a fresh canvas. */
const RECOVERABLE = new Set(['CANVAS_TRANSFER_FAILED', 'RENDER_FAILED', 'WORKER_INITIALIZATION_FAILED']);

/** A request waiting for its reply. */
interface Pending {
	readonly reject: (error: GlyphZError) => void;
	readonly resolve: (message: GlyphZRuntimeMessage) => void;
}

/** The handle `mount()` returns. */
class GlyphZMount implements GlyphZHandle {
	readonly ready: Promise<void>;

	private _canvas: HTMLCanvasElement;

	private _channel: GlyphZChannel | undefined;

	private readonly _execution: NonNullable<GlyphZMountOptions['execution']>;

	private _generation = 0;

	private _hasRecovered = false;

	private _inputs: GlyphZInputs;

	private _isDisposed = false;

	private _isStarted = false;

	private _manifest: GlyphZSceneManifest | undefined;

	private readonly _options: GlyphZMountOptions;

	private readonly _pending = new Map<number, Pending>();

	private readonly _rejectReady: (error: GlyphZError) => void;

	private _requestId = 0;

	/** What the runtime was last told, to send only changes. */
	private readonly _sent = { reducedMotion: false, suspension: '', viewport: '' };

	private readonly _signals: GlyphZPageSignals;

	private _state: GlyphZLifecycleState = 'loading';

	/** The latest viewport, explicit or observed; `undefined` until either arrives. */
	private _viewport: GlyphZViewport | undefined;

	constructor(canvas: HTMLCanvasElement, options: GlyphZMountOptions) {
		this._canvas = canvas;
		this._options = options;
		this._execution = options.execution ?? {};
		this._inputs = options.inputs ?? {};
		this._signals = new GlyphZPageSignals(
			canvas,
			{
				resize: (viewport) => {
					this.resize(viewport);
				},
				update: () => {
					this._sync();
				},
			},
			options.accessibility?.reducedMotion,
		);
		const { promise, reject, resolve } = Promise.withResolvers<undefined>();

		this.ready = promise;
		this._rejectReady = reject;
		this._start().then(
			() => {
				resolve(undefined);
			},
			(error: unknown) => {
				this._fail(error);
			},
		);
		// Failures reach `onError` and `state`; an unobserved `ready` must not raise an unhandled rejection.
		this.ready.catch(() => undefined);
	}

	async advance(steps: number): Promise<void> {
		await this._command('ADVANCE', { steps });
	}

	dispose(): void {
		if (this._isDisposed) {
			return;
		}
		this._signals.dispose();
		this._channel?.post(envelope('DISPOSE', {}, 0, this._generation));
		this._closeChannel();
		this._setState('disposed');
		this._isDisposed = true;
		this._rejectReady(new GlyphZRuntimeError('RUNTIME_DISPOSED', 'The scene was disposed before it was ready.'));
	}

	get executionPath(): 'main-thread' | 'worker' | undefined {
		return this._channel?.executionPath;
	}

	async getDiagnostics(): Promise<GlyphZDiagnostics> {
		const reply = await this._command('GET_DIAGNOSTICS', {});

		return (reply as Extract<GlyphZRuntimeMessage, { type: 'DIAGNOSTICS' }>).payload;
	}

	pause(): void {
		this._signals.setUserPaused(true);
	}

	async renderStill(): Promise<void> {
		await this._command('RENDER_STILL', {});
	}

	async replaceInputs(snapshot: GlyphZInputs): Promise<void> {
		await this._command('HYDRATE_INPUTS', { snapshot });
		this._inputs = snapshot;
	}

	resize(viewport: GlyphZViewport): void {
		this._viewport = viewport;
		this._sync();
	}

	resume(): void {
		this._signals.setUserPaused(false);
	}

	async setInputs(patch: GlyphZInputs): Promise<void> {
		await this._command('SET_INPUTS', { patch });
		this._inputs = { ...this._inputs, ...patch };
	}

	setReducedMotion(enabled: boolean): void {
		this._signals.setReducedMotion(enabled);
	}

	async setRendering(overrides: GlyphZRenderingOverrides): Promise<void> {
		await this._command('SET_RENDERING', { overrides });
	}

	get state(): GlyphZLifecycleState {
		return this._state;
	}

	async updateSurface(surfaceId: string, content: unknown): Promise<void> {
		await this._command('UPDATE_SURFACE', { content, surfaceId });
	}

	private _closeChannel(): void {
		this._channel?.close();
		const error = new GlyphZRuntimeError('RUNTIME_DISPOSED', 'The runtime connection closed.');

		for (const pending of this._pending.values()) {
			pending.reject(error);
		}
		this._pending.clear();
	}

	private async _command<Type extends keyof GlyphZHostMessages>(type: Type, payload: GlyphZHostMessages[Type]): Promise<GlyphZRuntimeMessage> {
		await this.ready;

		return this._request(type, payload);
	}

	private _fail(error: unknown): void {
		const revived = reviveError(serializeError(error, 'WORKER_INITIALIZATION_FAILED'));

		if (this._isDisposed) {
			return;
		}
		this._setState('error');
		this._options.onError?.(revived);
		this._rejectReady(revived);
	}

	/** Start the runtime on `canvas`: in a worker when allowed and possible, else on the main thread. */
	private async _launch(manifest: GlyphZSceneManifest, canvas: HTMLCanvasElement, allowWorker: boolean): Promise<void> {
		const { manifest: source } = this._options;
		const base = source instanceof URL ? new URL(source, document.baseURI).href : document.baseURI;
		const mode = this._execution.mode ?? 'auto';
		let target: HTMLCanvasElement | OffscreenCanvas = canvas;
		const bitmaps = await this._loadAndOpen(manifest, base, allowWorker && mode !== 'main-thread' ? mode : undefined);

		if (this._channel !== undefined) {
			try {
				target = canvas.transferControlToOffscreen();
			} catch (error) {
				this._closeChannel();
				this._channel = undefined;
				if (mode === 'worker') {
					throw new GlyphZWorkerError('CANVAS_TRANSFER_FAILED', 'The canvas could not be transferred to the worker.', { cause: error });
				}
			}
		}
		this._channel ??= this._openMainThread();
		this._generation += 1;
		const { reducedMotion: isReducedMotion, suspension } = this._signals;
		const viewport = this._viewport ?? this._signals.viewport;

		this._sent.reducedMotion = isReducedMotion;
		this._sent.suspension = suspension.join();
		this._sent.viewport = JSON.stringify(viewport);
		await this._request(
			'INITIALIZE',
			{
				canvas: target,
				clock: { initialTick: this._options.clock?.initialTick ?? 0, mode: this._options.clock?.mode ?? 'realtime', speed: this._options.clock?.speed ?? 1 },
				images: bitmaps,
				inputs: this._inputs,
				manifest,
				reducedMotion: isReducedMotion,
				seed: this._options.seed,
				suspension,
				viewport,
			},
			target === canvas ? Object.values(bitmaps) : [target as OffscreenCanvas, ...Object.values(bitmaps)],
		);
	}

	/**
	 * Decode the scene's images and, when `workerMode` is set, open the worker at the same time: its script and startup
	 * overlap the downloads. On any failure both are released before the error is thrown.
	 */
	private _listener(): GlyphZChannelListener {
		return {
			failure: (error) => {
				this._onFailure(error);
			},
			message: (message) => {
				this._onMessage(message);
			},
		};
	}

	private async _loadAndOpen(manifest: GlyphZSceneManifest, base: string, workerMode: 'auto' | 'worker' | undefined): Promise<Record<string, ImageBitmap>> {
		const [images, worker] = await Promise.allSettled([
			loadBitmaps(manifest, this._options.assets ?? {}, base, document.baseURI),
			workerMode === undefined ? Promise.resolve(undefined) : this._openWorker(workerMode),
		]);

		if (images.status === 'rejected' || worker.status === 'rejected') {
			if (images.status === 'fulfilled') {
				for (const bitmap of Object.values(images.value)) {
					bitmap.close();
				}
			}
			this._closeChannel();
			this._channel = undefined;
			throw images.status === 'rejected' ? images.reason : (worker as PromiseRejectedResult).reason;
		}
		this._channel = worker.value;

		return images.value;
	}

	/** Report a change that needs no reply; failures go to `onError`. */
	private _notify<Type extends keyof GlyphZHostMessages>(type: Type, payload: GlyphZHostMessages[Type]): void {
		this._request(type, payload).catch((error: unknown) => {
			if (!this._isDisposed) {
				this._options.onError?.(error as GlyphZError);
			}
		});
	}

	private _onFailure(error: GlyphZError): void {
		const pending = [...this._pending.values()];

		this._pending.clear();
		for (const entry of pending) {
			entry.reject(error);
		}
		if (pending.length === 0 && this._isStarted) {
			void this._recover(error);
		}
	}

	private _onMessage(message: GlyphZRuntimeMessage): void {
		if (message.requestId !== 0) {
			const pending = this._pending.get(message.requestId);

			this._pending.delete(message.requestId);
			if (message.type === 'ERROR') {
				pending?.reject(reviveError(message.payload));
			} else {
				pending?.resolve(message);
			}

			return;
		}
		if (message.generation !== this._generation || this._state === 'error') {
			return;
		}
		if (message.type === 'ERROR') {
			void this._recover(reviveError(message.payload));
		} else if (message.type === 'STATE_CHANGED') {
			this._setState(message.payload.state);
		}
	}

	private _openMainThread(): GlyphZChannel {
		const { definitions } = this._options;

		if (definitions === undefined) {
			throw new GlyphZCapabilityError('UNSUPPORTED_CAPABILITY', 'The main-thread runtime needs `definitions` (behaviors and strategies).');
		}

		return mainThreadChannel(definitions, this._listener());
	}

	/** Start and probe a worker; `undefined` means "use the main thread" (auto mode only). */
	private async _openWorker(mode: 'auto' | 'worker'): Promise<GlyphZChannel | undefined> {
		const { createWorker, probeTimeoutMs = GLYPHZ_DEFAULT_PROBE_TIMEOUT_MS } = this._execution;

		try {
			if (createWorker === undefined || typeof OffscreenCanvas !== 'function' || !('transferControlToOffscreen' in HTMLCanvasElement.prototype)) {
				throw new GlyphZWorkerError('WORKER_INITIALIZATION_FAILED', 'Workers with OffscreenCanvas are unavailable, or no createWorker was given.');
			}
			this._channel = workerChannel(createWorker(), this._listener());
			const probe = document.createElement('canvas').transferControlToOffscreen();
			let timer: ReturnType<typeof setTimeout> | undefined;
			const timeout = new Promise<never>((_resolve, reject) => {
				timer = setTimeout(() => {
					reject(new GlyphZWorkerError('WORKER_INITIALIZATION_FAILED', `The worker did not answer within ${String(probeTimeoutMs)} ms.`));
				}, probeTimeoutMs);
			});
			const ack = (await Promise.race([this._request('HELLO', { probe }, [probe]), timeout]).finally(() => {
				clearTimeout(timer);
			})) as Extract<GlyphZRuntimeMessage, { type: 'HELLO_ACK' }>;

			if (ack.payload.protocolVersion !== GLYPHZ_PROTOCOL_VERSION) {
				throw new GlyphZWorkerError('WORKER_PROTOCOL_MISMATCH', `The worker speaks protocol ${String(ack.payload.protocolVersion)}, not ${String(GLYPHZ_PROTOCOL_VERSION)}.`);
			}
			if (!ack.payload.canDraw) {
				throw new GlyphZWorkerError('WORKER_INITIALIZATION_FAILED', 'The worker cannot draw on a transferred canvas.');
			}

			return this._channel;
		} catch (error) {
			this._closeChannel();
			this._channel = undefined;
			if (mode === 'worker') {
				throw error;
			}

			return undefined;
		}
	}

	/** After the worker broke while running: one retry on the main thread with a fresh canvas. */
	private async _recover(error: GlyphZError): Promise<void> {
		const { replaceCanvas } = this._execution;

		if (this._hasRecovered || replaceCanvas === undefined || this._channel?.executionPath !== 'worker' || !RECOVERABLE.has(error.code)) {
			this._fail(error);

			return;
		}
		this._hasRecovered = true;
		this._closeChannel();
		this._canvas = replaceCanvas(this._canvas);
		this._signals.retarget(this._canvas);
		this._setState('loading');
		try {
			await this._launch(this._manifest as GlyphZSceneManifest, this._canvas, false);
		} catch (failure) {
			this._fail(failure);
		}
	}

	private async _request<Type extends keyof GlyphZHostMessages>(type: Type, payload: GlyphZHostMessages[Type], transfer?: readonly Transferable[]): Promise<GlyphZRuntimeMessage> {
		const channel = this._channel;

		if (this._isDisposed || channel === undefined) {
			throw new GlyphZRuntimeError('RUNTIME_DISPOSED', `Cannot send ${type}: the scene is disposed.`);
		}
		this._requestId += 1;
		const requestId = this._requestId;

		return new Promise<GlyphZRuntimeMessage>((resolve, reject) => {
			this._pending.set(requestId, { reject, resolve });
			channel.post(envelope(type, payload, requestId, this._generation) as never, transfer);
		});
	}

	/**
	 * Tell a started runtime about any suspension, reduced-motion or size change since it was last
	 * told, including changes made while it was starting.
	 */
	private _setState(state: GlyphZLifecycleState): void {
		if (state !== this._state && !this._isDisposed) {
			this._state = state;
			this._options.onStateChange?.(state);
		}
	}

	private async _start(): Promise<void> {
		this._manifest = await loadManifest(this._options.manifest, document.baseURI);
		try {
			await this._launch(this._manifest, this._canvas, true);
		} catch (error) {
			const { replaceCanvas } = this._execution;
			const code = String((error as Partial<GlyphZError>).code);

			if (this._channel?.executionPath !== 'worker' || replaceCanvas === undefined || !RECOVERABLE.has(code) || this._isDisposed) {
				throw error;
			}
			this._hasRecovered = true;
			this._closeChannel();
			this._canvas = replaceCanvas(this._canvas);
			this._signals.retarget(this._canvas);
			await this._launch(this._manifest, this._canvas, false);
		}
		this._isStarted = true;
		this._sync();
	}

	private _sync(): void {
		if (!this._isStarted) {
			return;
		}
		const { reducedMotion: isReducedMotion, suspension } = this._signals;
		const viewport = this._viewport ?? this._signals.viewport;

		if (suspension.join() !== this._sent.suspension) {
			this._sent.suspension = suspension.join();
			this._notify('SET_SUSPENSION', { reasons: suspension });
		}
		if (isReducedMotion !== this._sent.reducedMotion) {
			this._sent.reducedMotion = isReducedMotion;
			this._notify('SET_REDUCED_MOTION', { enabled: isReducedMotion });
		}
		if (JSON.stringify(viewport) !== this._sent.viewport) {
			this._sent.viewport = JSON.stringify(viewport);
			this._notify('RESIZE', { viewport });
		}
	}
}

/**
 * Start a scene on a canvas.
 *
 * @param canvas - The canvas to draw on; in worker mode it is transferred and cannot be drawn on otherwise
 * @param options - The scene, seed, inputs, execution path and callbacks
 * @returns A handle; await `handle.ready` for the first frame
 */
export function mount(canvas: HTMLCanvasElement, options: GlyphZMountOptions): GlyphZHandle {
	return new GlyphZMount(canvas, options);
}
