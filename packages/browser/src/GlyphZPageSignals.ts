/**
 * The page conditions that pause or still a mounted scene, and its size.
 *
 * @remarks
 * Suspension reasons are independent: the tab being hidden, the canvas being scrolled out of view,
 * and the user's pause. Clearing one never clears another. Reduced motion follows
 * `prefers-reduced-motion` until the host sets it explicitly. Every watcher is optional, so a
 * browser without `IntersectionObserver` or `ResizeObserver` simply never reports those changes.
 *
 * @packageDocumentation
 */

import type { GlyphZSuspensionReason, GlyphZViewport } from '@glyphz/worker';

/** What the signals report to their owner. */
export interface GlyphZPageSignalHandlers {
	/** The canvas changed size. */
	resize(viewport: GlyphZViewport): void;
	/** Suspension reasons or reduced motion changed. */
	update(): void;
}

/** Watches one canvas and the page around it. */
export class GlyphZPageSignals {
	private _canvas: HTMLCanvasElement;

	private readonly _handlers: GlyphZPageSignalHandlers;

	private readonly _intersection: IntersectionObserver | undefined;

	private _isOffscreen = false;

	private _isUserPaused = false;

	private readonly _media: MediaQueryList | undefined;

	private readonly _onMedia = (): void => {
		if (this._reducedMotionOverride === undefined) {
			this._handlers.update();
		}
	};

	private readonly _onVisibility = (): void => {
		this._handlers.update();
	};

	private _reducedMotionOverride: boolean | undefined;

	private readonly _resize: ResizeObserver | undefined;

	/**
	 * @param canvas - The canvas to watch
	 * @param handlers - Where changes are reported
	 * @param reducedMotion - An explicit reduced-motion setting, or `undefined` to follow the media query
	 */
	constructor(canvas: HTMLCanvasElement, handlers: GlyphZPageSignalHandlers, reducedMotion: boolean | undefined) {
		this._canvas = canvas;
		this._handlers = handlers;
		this._reducedMotionOverride = reducedMotion;
		this._media = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
		this._media?.addEventListener('change', this._onMedia);
		document.addEventListener('visibilitychange', this._onVisibility);
		this._intersection =
			typeof IntersectionObserver === 'function'
				? new IntersectionObserver((entries) => {
					const entry = entries.at(-1);

					if (entry !== undefined && entry.isIntersecting === this._isOffscreen) {
						this._isOffscreen = !entry.isIntersecting;
						this._handlers.update();
					}
				})
				: undefined;
		this._resize =
			typeof ResizeObserver === 'function'
				? new ResizeObserver(() => {
					this._handlers.resize(this.viewport);
				})
				: undefined;
		this._observe();
	}

	/** Whether motion should be reduced. */
	get reducedMotion(): boolean {
		return this._reducedMotionOverride ?? this._media?.matches ?? false;
	}

	/** The active suspension reasons, sorted. */
	get suspension(): GlyphZSuspensionReason[] {
		const reasons: GlyphZSuspensionReason[] = [];

		if (document.visibilityState === 'hidden') {
			reasons.push('hidden');
		}
		if (this._isOffscreen) {
			reasons.push('offscreen');
		}
		if (this._isUserPaused) {
			reasons.push('user');
		}

		return reasons;
	}

	/** The canvas's CSS size and the device pixel ratio. */
	get viewport(): GlyphZViewport {
		const { height, width } = this._canvas.getBoundingClientRect();

		return { devicePixelRatio: devicePixelRatio, height, width };
	}

	/** Stop watching. */
	dispose(): void {
		this._media?.removeEventListener('change', this._onMedia);
		document.removeEventListener('visibilitychange', this._onVisibility);
		this._intersection?.disconnect();
		this._resize?.disconnect();
	}

	/**
	 * Watch a replacement canvas instead.
	 *
	 * @param canvas - The new canvas
	 */
	retarget(canvas: HTMLCanvasElement): void {
		this._intersection?.disconnect();
		this._resize?.disconnect();
		this._canvas = canvas;
		this._isOffscreen = false;
		this._observe();
	}

	/**
	 * Set reduced motion explicitly; it no longer follows the media query.
	 *
	 * @param enabled - Whether to reduce motion
	 */
	setReducedMotion(enabled: boolean): void {
		this._reducedMotionOverride = enabled;
		this._handlers.update();
	}

	/**
	 * Set or clear the user's pause.
	 *
	 * @param paused - Whether the user paused
	 */
	setUserPaused(paused: boolean): void {
		if (paused !== this._isUserPaused) {
			this._isUserPaused = paused;
			this._handlers.update();
		}
	}

	private _observe(): void {
		this._intersection?.observe(this._canvas);
		this._resize?.observe(this._canvas);
	}
}
